import fs from 'fs';
import path from 'path';
import { getErrorCode, getErrorMessage } from './errorUtils';
import { canonicalizePathForAccessCheck, isPathWithinRoot } from './sambaPaths';

export interface WalkDirectoryOptions {
  maxItems?: number;
  concurrency?: number;
  includeHidden?: boolean;
  allowedExtensions?: string[];
  followSymlinks?: boolean;
}

export const MAX_SCAN_ITEMS = 500_000;

export interface WalkDirectoryItem {
  name: string;
  path: string;
  rel_path: string;
  is_dir: boolean;
  size_str: string;
}

interface ResolvedWalkEntry {
  name: string;
  fullPath: string;
  relPath: string;
  isDirectory: boolean;
  isFile: boolean;
  sizeStr: string;
}

export interface WalkDirectoryStats {
  dirsVisited: number;
  filesFound: number;
  dirsFound: number;
  maxDepthReached: number;
  skippedSystemEntries: number;
  skippedCycles: number;
  truncatedByLimit: boolean;
  durationMs: number;
}

export function isIgnoredSystemOrNasEntry(name: string, includeHidden: boolean): boolean {
  if (!name) return true;
  if (name.startsWith('._')) return true;
  if (!includeHidden && name.startsWith('.')) return true;
  const lower = name.toLowerCase();
  return (
    lower === '.ds_store' ||
    lower === 'thumbs.db' ||
    lower === 'desktop.ini' ||
    lower === '.appledouble' ||
    lower === '@eadir' ||
    lower === '#recycle' ||
    lower === '$recycle.bin' ||
    lower === 'system volume information' ||
    lower.startsWith('.spotlight-') ||
    lower.startsWith('.trashes') ||
    lower.startsWith('.fseventsd') ||
    lower.startsWith('.documentrevisions-') ||
    lower.startsWith('.temporaryitems')
  );
}

// Bounded-Concurrency Iterative Async OSWalk (prevents EMFILE/SMB saturation, handles DT_UNKNOWN on CIFS/NFS/FUSE)
export async function walkDirectoryRecursiveAsync(
  dir: string,
  baseDir: string,
  currentDepth: number = 0,
  maxDepth: number = 30,
  visited: Set<string> = new Set(),
  options: WalkDirectoryOptions = {}
): Promise<{ items: WalkDirectoryItem[]; errors: string[]; stats: WalkDirectoryStats }> {
  const startedAt = Date.now();
  const debugWalk = process.env.DEBUG_WALK === '1' || process.env.DEBUG_WALK === 'true';
  const requestedMaxItems = options.maxItems ?? MAX_SCAN_ITEMS;
  const maxItems = Math.min(
    MAX_SCAN_ITEMS,
    Math.max(1, Number.isFinite(requestedMaxItems) ? Math.floor(requestedMaxItems) : MAX_SCAN_ITEMS)
  );
  const workerCount = Math.max(1, Math.min(32, options.concurrency ?? 12));
  const includeHidden = Boolean(options.includeHidden);
  const followSymlinks = options.followSymlinks !== false;
  const canonicalRoot = canonicalizePathForAccessCheck(dir);
  const allowedExtSet =
    Array.isArray(options.allowedExtensions) && options.allowedExtensions.length > 0
      ? new Set(options.allowedExtensions.map((e) => String(e).trim().toLowerCase().replace(/^\./, '')).filter(Boolean))
      : null;

  const results: WalkDirectoryItem[] = [];
  const errors: string[] = [];
  const stats: WalkDirectoryStats = {
    dirsVisited: 0,
    filesFound: 0,
    dirsFound: 0,
    maxDepthReached: currentDepth,
    skippedSystemEntries: 0,
    skippedCycles: 0,
    truncatedByLimit: false,
    durationMs: 0,
  };

  if (currentDepth > maxDepth) {
    const errMsg = `Depth limit of ${maxDepth} exceeded at: "${dir}"`;
    return { items: [], errors: [errMsg], stats };
  }

  const queue: Array<{ targetDir: string; depth: number } | undefined> = [{ targetDir: dir, depth: currentDepth }];
  let queueIdx = 0;
  let activeWorkers = 0;
  let stopRequested = false;

  const statBounded = async <T, R>(
    entries: T[],
    mapper: (entry: T) => Promise<R>,
    limit: number = 16
  ): Promise<Array<R | undefined>> => {
    const out: Array<R | undefined> = new Array<R | undefined>(entries.length);
    let next = 0;
    const runners = Array.from({ length: Math.min(limit, entries.length) }, async () => {
      while (next < entries.length && !stopRequested) {
        const idx = next++;
        out[idx] = await mapper(entries[idx]);
      }
    });
    await Promise.all(runners);
    return out;
  };

  const processDirectory = async (targetDir: string, depth: number) => {
    if (stopRequested || results.length >= maxItems) {
      stats.truncatedByLimit = true;
      stopRequested = true;
      return;
    }

    if (depth > stats.maxDepthReached) {
      stats.maxDepthReached = depth;
    }

    let identityKey: string;
    try {
      const dirStat = await fs.promises.stat(targetDir);
      if (typeof dirStat.dev === 'number' && typeof dirStat.ino === 'number' && dirStat.ino > 0) {
        identityKey = `ino:${dirStat.dev}:${dirStat.ino}`;
      } else {
        identityKey = await fs.promises.realpath(targetDir);
      }
    } catch {
      identityKey = path.resolve(targetDir);
    }

    if (visited.has(identityKey)) {
      stats.skippedCycles++;
      if (debugWalk) {
        console.warn(`[SambaOSWalk][CycleDetected] Skipping circular/duplicate directory: "${targetDir}" (${identityKey})`);
      }
      return;
    }
    visited.add(identityKey);

    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
    } catch (readErr: unknown) {
      const code = getErrorCode(readErr) || 'ERR';
      const errDetail = getErrorMessage(readErr);
      const errMsg =
        code === 'EACCES' || code === 'EPERM'
          ? `Permission Denied (${code}): Cannot read directory "${targetDir}". ${errDetail}`
          : `Failed to list directory "${targetDir}" (${code}): ${errDetail}`;
      errors.push(errMsg);
      if (debugWalk || code === 'EACCES' || code === 'EPERM') {
        console.warn(`[SambaOSWalk][ReadError] ${errMsg}`);
      }
      return;
    }

    stats.dirsVisited++;

    const filteredEntries = entries.filter((entry) => {
      if (isIgnoredSystemOrNasEntry(entry.name, includeHidden)) {
        stats.skippedSystemEntries++;
        return false;
      }
      return true;
    });

    const resolvedEntries = await statBounded<fs.Dirent, ResolvedWalkEntry | null>(
      filteredEntries,
      async (entry) => {
        const fullPath = path.join(targetDir, entry.name);
        const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');

        let isDirectory = entry.isDirectory();
        let isFile = entry.isFile();
        const isSymlink = entry.isSymbolicLink();
        let sizeBytes = 0;

        const needsStat = isFile || isSymlink || (!isDirectory && !isFile);
        if (needsStat) {
          let effectiveSymlink = isSymlink;
          if (!effectiveSymlink && !isDirectory && !isFile) {
            try {
              const lst = await fs.promises.lstat(fullPath);
              effectiveSymlink = lst.isSymbolicLink();
            } catch (lstatErr: unknown) {
              if (debugWalk) console.warn(`[SambaOSWalk][LstatWarning] "${fullPath}":`, lstatErr);
              return null;
            }
          }
          if (effectiveSymlink && !followSymlinks) {
            return null;
          }
          if (effectiveSymlink) {
            try {
              const realTarget = await fs.promises.realpath(fullPath);
              if (!isPathWithinRoot(realTarget, canonicalRoot)) {
                stats.skippedSystemEntries++;
                if (debugWalk) {
                  console.warn(`[SambaOSWalk][SymlinkEscape] Skipping symlink outside root: "${fullPath}" -> "${realTarget}"`);
                }
                return null;
              }
            } catch (symErr: unknown) {
              if (debugWalk) console.warn(`[SambaOSWalk][SymlinkWarning] "${fullPath}":`, symErr);
              return null;
            }
          }
          try {
            const st = await fs.promises.stat(fullPath);
            isDirectory = st.isDirectory();
            isFile = st.isFile();
            if (isFile) sizeBytes = st.size;
          } catch (statErr: unknown) {
            if (debugWalk) {
              console.warn(`[SambaOSWalk][StatWarning] "${fullPath}": ${getErrorMessage(statErr)}`);
            }
            if (!isDirectory && !isFile) {
              return null;
            }
          }
        }

        if (!isDirectory && !isFile) return null;

        if (isFile && allowedExtSet) {
          const ext = path.extname(entry.name).toLowerCase().replace(/^\./, '');
          if (!ext || !allowedExtSet.has(ext)) {
            return null;
          }
        }

        return {
          name: entry.name,
          fullPath,
          relPath,
          isDirectory,
          isFile,
          sizeStr: isFile ? `${Math.round(sizeBytes / (1024 * 1024))} MB` : '0 MB',
        };
      },
      16
    );

    for (const item of resolvedEntries) {
      if (!item) continue;
      if (results.length >= maxItems) {
        stats.truncatedByLimit = true;
        stopRequested = true;
        break;
      }

      if (item.isDirectory) {
        stats.dirsFound++;
        results.push({
          name: item.name,
          path: item.fullPath,
          rel_path: item.relPath,
          is_dir: true,
          size_str: '0 MB',
        });
        if (debugWalk) {
          console.log(`[SambaOSWalk][Directory] "${item.relPath}"`);
        }
        if (depth < maxDepth) {
          queue.push({ targetDir: item.fullPath, depth: depth + 1 });
        }
      } else if (item.isFile) {
        stats.filesFound++;
        results.push({
          name: item.name,
          path: item.fullPath,
          rel_path: item.relPath,
          is_dir: false,
          size_str: item.sizeStr,
        });
        if (debugWalk) {
          console.log(`[SambaOSWalk][FoundFile] "${item.relPath}" (${item.sizeStr})`);
        }
      }
    }
  };

  await new Promise<void>((resolve) => {
    const pump = () => {
      if (stopRequested || (queueIdx >= queue.length && activeWorkers === 0)) {
        if (activeWorkers === 0) resolve();
        return;
      }
      while (activeWorkers < workerCount && queueIdx < queue.length && !stopRequested) {
        const nextTask = queue[queueIdx++];
        queue[queueIdx - 1] = undefined;
        if (!nextTask) continue;
        activeWorkers++;
        processDirectory(nextTask.targetDir, nextTask.depth)
          .catch((err: unknown) => {
            errors.push(`Unhandled worker error at "${nextTask.targetDir}": ${getErrorMessage(err)}`);
          })
          .finally(() => {
            activeWorkers--;
            pump();
          });
      }
    };
    pump();
  });

  stats.durationMs = Date.now() - startedAt;
  return { items: results, errors, stats };
}
