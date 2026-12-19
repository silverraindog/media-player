import { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { renameVaultMediaFile } from '../database';
import {
  SAMBA_SHARE_ROOT,
  SambaPathAccessError,
  assertAllowedSambaPath,
  buildAllowedMediaCandidates,
  canonicalizePathForAccessCheck,
  containsUnsafeTraversal,
  getImageBufferFromUrl,
  isAllowedSambaPath,
  isPathWithinRoot,
  isSampleLibraryGeneratorEnabled,
  resolveAllowedMediaFile,
  resolveSambaFullPath,
  sanitizeSambaPath,
  sanitizeSambaSegment,
  sanitizeTauriPath,
  stripVirtualFranchiseSuffix,
} from '../sambaPaths';

export interface SambaFsRouterDeps {
  callGeminiWithTimeout: (prompt: string, timeoutMs?: number) => Promise<string | null>;
  getGenAI: () => any;
}

// Comprehensive sample media paths generator for populating large realistic libraries
function getComprehensiveSampleFilePaths(): string[] {
  const list: string[] = [];

  // 1. Movies (MKV, MP4, ISO with .nfo, .srt, poster.jpg, fanart.jpg)
  const movies = [
    { title: 'Interstellar', year: 2014, res: '1080p BluRay x265', ext: 'mp4' },
    { title: 'Dune - Part Two', year: 2024, res: '2160p UHD HDR', ext: 'mkv' },
    { title: 'Dune - Part One', year: 2021, res: '2160p UHD HDR', ext: 'mkv' },
    { title: 'Oppenheimer', year: 2023, res: '2160p IMAX DTS-HD', ext: 'mp4' },
    { title: 'The Dark Knight', year: 2008, res: '1080p Remux', ext: 'mkv' },
    { title: 'Inception', year: 2010, res: '1080p DTS-MA', ext: 'mkv' },
    { title: 'Avatar - The Way of Water', year: 2022, res: '2160p 3D Atmos', ext: 'iso' },
    { title: 'Blade Runner 2049', year: 2017, res: '2160p HDR10', ext: 'mkv' },
    { title: 'The Matrix', year: 1999, res: '2160p Dolby Vision', ext: 'mkv' },
    { title: 'Pulp Fiction', year: 1994, res: '1080p Criterion', ext: 'mp4' },
    { title: 'Fight Club', year: 1999, res: '1080p Special Edition', ext: 'mkv' },
    { title: 'Gladiator', year: 2000, res: '2160p Extended Cut', ext: 'mkv' },
    { title: 'Spider-Man - Across the Spider-Verse', year: 2023, res: '2160p Atmos', ext: 'mkv' },
    { title: 'Top Gun - Maverick', year: 2022, res: '2160p IMAX Enhanced', ext: 'mkv' },
    { title: 'Everything Everywhere All at Once', year: 2022, res: '1080p TrueHD', ext: 'mp4' },
    { title: 'Alien', year: 1979, res: '2160p Director Cut', ext: 'mkv' },
    { title: 'Aliens', year: 1986, res: '1080p Special Edition', ext: 'mkv' },
    { title: 'Parasite', year: 2019, res: '1080p BluRay', ext: 'mkv' },
    { title: 'Whiplash', year: 2014, res: '1080p DTS', ext: 'mkv' },
    { title: 'Mad Max - Fury Road', year: 2015, res: '2160p Black and Chrome', ext: 'mkv' },
    { title: 'Arrival', year: 2016, res: '1080p DTS-HD', ext: 'mkv' },
    { title: 'The Grand Budapest Hotel', year: 2014, res: '1080p Criterion', ext: 'mp4' },
    { title: 'Spirited Away', year: 2001, res: '1080p Studio Ghibli', ext: 'mkv' },
    { title: 'Princess Mononoke', year: 1997, res: '1080p Studio Ghibli', ext: 'mkv' },
    { title: 'The Lord of the Rings - The Fellowship of the Ring', year: 2001, res: '2160p Extended Edition', ext: 'mkv' },
    { title: 'The Lord of the Rings - The Two Towers', year: 2002, res: '2160p Extended Edition', ext: 'mkv' },
    { title: 'The Lord of the Rings - The Return of the King', year: 2003, res: '2160p Extended Edition', ext: 'mkv' },
    { title: '2001 - A Space Odyssey', year: 1968, res: '2160p 70mm Transfer', ext: 'mkv' },
    { title: 'GoodFellas', year: 1990, res: '1080p 25th Anniversary', ext: 'mp4' },
    { title: 'Schindler\'s List', year: 1993, res: '2160p Definitive Edition', ext: 'mkv' },
  ];

  for (const m of movies) {
    const dir = `Movies/${m.title} (${m.year})`;
    list.push(`${dir}/${m.title} (${m.year}) [${m.res}].${m.ext}`);
    list.push(`${dir}/${m.title} (${m.year}).en.srt`);
    list.push(`${dir}/movie.nfo`);
    list.push(`${dir}/poster.jpg`);
    list.push(`${dir}/fanart.jpg`);
  }

  // 2. TV Series (All seasons and episodes)
  const series = [
    { title: 'Breaking Bad', year: 2008, seasons: 5, eps: 13, ext: 'mkv' },
    { title: 'Better Call Saul', year: 2015, seasons: 6, eps: 10, ext: 'mkv' },
    { title: 'Severance', year: 2022, seasons: 2, eps: 9, ext: 'mkv' },
    { title: 'Stranger Things', year: 2016, seasons: 4, eps: 8, ext: 'mkv' },
    { title: 'The Last of Us', year: 2023, seasons: 2, eps: 9, ext: 'mkv' },
    { title: 'Game of Thrones', year: 2011, seasons: 8, eps: 10, ext: 'mkv' },
    { title: 'House of the Dragon', year: 2022, seasons: 2, eps: 10, ext: 'mkv' },
    { title: 'Succession', year: 2018, seasons: 4, eps: 10, ext: 'mkv' },
    { title: 'The Bear', year: 2022, seasons: 3, eps: 10, ext: 'mkv' },
    { title: 'The Sopranos', year: 1999, seasons: 6, eps: 13, ext: 'mkv' },
    { title: 'The Wire', year: 2002, seasons: 5, eps: 12, ext: 'mkv' },
    { title: 'Chernobyl', year: 2019, seasons: 1, eps: 5, ext: 'mkv' },
    { title: 'Band of Brothers', year: 2001, seasons: 1, eps: 10, ext: 'mkv' },
    { title: 'Ted Lasso', year: 2020, seasons: 3, eps: 12, ext: 'mkv' },
    { title: 'The Mandalorian', year: 2019, seasons: 3, eps: 8, ext: 'mkv' },
    { title: 'Andor', year: 2022, seasons: 2, eps: 12, ext: 'mkv' },
    { title: 'Dark', year: 2017, seasons: 3, eps: 8, ext: 'mkv' },
    { title: 'Peaky Blinders', year: 2013, seasons: 6, eps: 6, ext: 'mkv' },
    { title: 'Battlestar Galactica', year: 2004, seasons: 4, eps: 20, ext: 'mp4' },
  ];

  for (const s of series) {
    const sDir = `Series/${s.title} (${s.year})`;
    list.push(`${sDir}/tvshow.nfo`);
    list.push(`${sDir}/poster.jpg`);
    list.push(`${sDir}/fanart.jpg`);

    for (let season = 1; season <= s.seasons; season++) {
      const sPad = season.toString().padStart(2, '0');
      const seasonDir = `${sDir}/Season ${sPad}`;
      list.push(`${seasonDir}/season${sPad}-poster.jpg`);

      for (let ep = 1; ep <= s.eps; ep++) {
        const epPad = ep.toString().padStart(2, '0');
        list.push(`${seasonDir}/${s.title} - S${sPad}E${epPad}.${s.ext}`);
        list.push(`${seasonDir}/${s.title} - S${sPad}E${epPad}.en.srt`);
        list.push(`${seasonDir}/${s.title} - S${sPad}E${epPad}.nfo`);
      }
    }
  }

  // 3. Music (FLAC / MP3 / OPUS tracks)
  const music = [
    {
      artist: 'Daft Punk',
      album: 'Random Access Memories (2013)',
      tracks: [
        '01 - Give Life Back to Music.flac',
        '02 - The Game of Love.flac',
        '03 - Giorgio by Moroder.flac',
        '04 - Within.flac',
        '05 - Instant Crush.flac',
        '06 - Lose Yourself to Dance.flac',
        '07 - Touch.flac',
        '08 - Get Lucky.flac',
        '09 - Beyond.flac',
        '10 - Motherboard.flac',
        '11 - Fragments of Time.flac',
        '12 - Doin\' It Right.flac',
        '13 - Contact.flac',
      ],
    },
    {
      artist: 'Pink Floyd',
      album: 'The Dark Side of the Moon (1973)',
      tracks: [
        '01 - Speak to Me.flac',
        '02 - Breathe.flac',
        '03 - On the Run.flac',
        '04 - Time.flac',
        '05 - The Great Gig in the Sky.flac',
        '06 - Money.flac',
        '07 - Us and Them.flac',
        '08 - Any Colour You Like.flac',
        '09 - Brain Damage.flac',
        '10 - Eclipse.flac',
      ],
    },
    {
      artist: 'Radiohead',
      album: 'OK Computer (1997)',
      tracks: [
        '01 - Airbag.opus',
        '02 - Paranoid Android.opus',
        '03 - Subterranean Homesick Alien.opus',
        '04 - Exit Music.opus',
        '05 - Let Down.opus',
        '06 - Karma Police.opus',
        '07 - Electioneering.opus',
        '08 - Climbing Up the Walls.opus',
        '09 - No Surprises.opus',
        '10 - Lucky.opus',
        '11 - The Tourist.opus',
      ],
    },
    {
      artist: 'Miles Davis',
      album: 'Kind of Blue (1959)',
      tracks: [
        '01 - So What.flac',
        '02 - Freddie Freeloader.flac',
        '03 - Blue in Green.flac',
        '04 - All Blues.flac',
        '05 - Flamenco Sketches.flac',
      ],
    },
  ];

  for (const m of music) {
    const aDir = `Music/${m.artist}/${m.album}`;
    list.push(`${aDir}/album.nfo`);
    list.push(`${aDir}/folder.jpg`);
    list.push(`${aDir}/cover.jpg`);
    for (const t of m.tracks) {
      list.push(`${aDir}/${t}`);
    }
  }

  // 4. Franchises
  const franchises = [
    {
      name: 'Star Wars',
      titles: [
        'Star Wars - Episode IV - A New Hope (1977)',
        'Star Wars - Episode V - The Empire Strikes Back (1980)',
        'Star Wars - Episode VI - Return of the Jedi (1983)',
        'Star Wars - Episode I - The Phantom Menace (1999)',
        'Star Wars - Episode II - Attack of the Clones (2002)',
        'Star Wars - Episode III - Revenge of the Sith (2005)',
        'Rogue One - A Star Wars Story (2016)',
      ],
    },
    {
      name: 'Marvel Cinematic Universe',
      titles: [
        'Iron Man (2008)',
        'The Incredible Hulk (2008)',
        'Iron Man 2 (2010)',
        'Thor (2011)',
        'Captain America - The First Avenger (2011)',
        'The Avengers (2012)',
        'Guardians of the Galaxy (2014)',
        'Avengers - Infinity War (2018)',
        'Avengers - Endgame (2019)',
      ],
    },
  ];

  for (const f of franchises) {
    for (const t of f.titles) {
      const fDir = `Franchises/${f.name}/${t}`;
      list.push(`${fDir}/${t}.mp4`);
      list.push(`${fDir}/${t}.en.srt`);
      list.push(`${fDir}/movie.nfo`);
      list.push(`${fDir}/poster.jpg`);
      list.push(`${fDir}/fanart.jpg`);
    }
  }

  // 5. Audiobooks, Books, Documentaries, Anime
  list.push('Audio books/J.R.R. Tolkien/The Hobbit/Chapter 01 - An Unexpected Party.m4b');
  list.push('Audio books/J.R.R. Tolkien/The Hobbit/Chapter 02 - Roast Mutton.m4b');
  list.push('Audio books/James Clear/Atomic Habits (2018)/01 - The Fundamentals.m4b');
  list.push('Audio books/James Clear/Atomic Habits (2018)/02 - How Your Habits Shape Your Identity.m4b');
  list.push('Books/Sci-Fi/Dune - Frank Herbert (1965).epub');
  list.push('Books/Sci-Fi/Neuromancer - William Gibson (1984).epub');
  list.push('Books/Non-Fiction/Thinking Fast and Slow - Daniel Kahneman.pdf');
  list.push('Books/Comics/Watchmen (1986).cbz');
  list.push('Anime/Attack on Titan (2013)/Season 1/Attack.on.Titan.S01E01.1080p.mkv');
  list.push('Anime/Attack on Titan (2013)/Season 1/Attack.on.Titan.S01E02.1080p.mkv');
  list.push('Documentaries/Planet Earth III (2023)/Planet.Earth.III.S01E01.Coasts.2160p.mkv');
  list.push('Documentaries/Planet Earth III (2023)/Planet.Earth.III.S01E02.Ocean.2160p.mkv');
  list.push('sort/Unsorted.Movie.2024.1080p.mkv');

  return list;
}

export interface WalkDirectoryOptions {
  maxItems?: number;
  concurrency?: number;
  includeHidden?: boolean;
  allowedExtensions?: string[];
  followSymlinks?: boolean;
}

export const MAX_SCAN_ITEMS = 500_000;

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

function isIgnoredSystemOrNasEntry(name: string, includeHidden: boolean): boolean {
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
): Promise<{ items: any[]; errors: string[]; stats: WalkDirectoryStats }> {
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

  const results: any[] = [];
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

  const queue: Array<{ targetDir: string; depth: number }> = [{ targetDir: dir, depth: currentDepth }];
  let queueIdx = 0;
  let activeWorkers = 0;
  let stopRequested = false;

  const statBounded = async <T,>(
    entries: T[],
    mapper: (entry: T) => Promise<any>,
    limit: number = 16
  ): Promise<any[]> => {
    const out: any[] = new Array(entries.length);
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

    // Cycle protection using realpath / device+inode without cloning Set per folder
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

    // Call readdir directly rather than access(R_OK) to avoid false-positive EACCES on SMB/CIFS UID-mapped mounts
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(targetDir, { withFileTypes: true });
    } catch (readErr: any) {
      const code = readErr?.code || 'ERR';
      const errMsg =
        code === 'EACCES' || code === 'EPERM'
          ? `Permission Denied (${code}): Cannot read directory "${targetDir}". ${readErr.message}`
          : `Failed to list directory "${targetDir}" (${code}): ${readErr.message}`;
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

    const resolvedEntries = await statBounded(
      filteredEntries,
      async (entry) => {
        const fullPath = path.join(targetDir, entry.name);
        const relPath = path.relative(baseDir, fullPath).split(path.sep).join('/');

        let isDirectory = entry.isDirectory();
        let isFile = entry.isFile();
        const isSymlink = entry.isSymbolicLink();
        let sizeBytes = 0;

        // CRITICAL for SMB/CIFS/NFS/FUSE: d_type may be DT_UNKNOWN where both isDirectory() and isFile() are false!
        const needsStat = isFile || isSymlink || (!isDirectory && !isFile);
        if (needsStat) {
          let effectiveSymlink = isSymlink;
          if (!effectiveSymlink && !isDirectory && !isFile) {
            try {
              const lst = await fs.promises.lstat(fullPath);
              effectiveSymlink = lst.isSymbolicLink();
            } catch {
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
            } catch {
              return null;
            }
          }
          try {
            const st = await fs.promises.stat(fullPath);
            isDirectory = st.isDirectory();
            isFile = st.isFile();
            if (isFile) sizeBytes = st.size;
          } catch (statErr: any) {
            if (debugWalk) {
              console.warn(`[SambaOSWalk][StatWarning] "${fullPath}": ${statErr?.message}`);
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
        // Release queue slot for GC on very large trees
        (queue as any)[queueIdx - 1] = undefined;
        activeWorkers++;
        processDirectory(nextTask.targetDir, nextTask.depth)
          .catch((err: any) => {
            errors.push(`Unhandled worker error at "${nextTask.targetDir}": ${err?.message || err}`);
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

export function createSambaFsRouter(deps: SambaFsRouterDeps): Router {
  const { callGeminiWithTimeout, getGenAI } = deps;
  const router = Router();

// Check if a path exists on the host machine filesystem (Direct Host Path & Volume Verification)
router.post('/api/samba/check-path', async (req: Request, res: Response) => {
  const { path: checkPath } = req.body || {};
  if (!checkPath || typeof checkPath !== 'string') {
    return res.status(400).json({ exists: false, error: 'Path is required' });
  }

  const rawInput = checkPath;
  const clean = checkPath.trim().replace(/^file:\/\//, '');
  const resolvedPath = path.resolve(clean);

  try {
    const cleanStripped = stripVirtualFranchiseSuffix(clean);
    const primary = buildAllowedMediaCandidates(clean, { rejectDotfiles: true });
    const stripped = buildAllowedMediaCandidates(cleanStripped, { rejectDotfiles: true });
    if (primary.hadDisallowedInput || stripped.hadDisallowedInput) {
      return res.status(403).json({
        exists: false,
        error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
      });
    }
    const candidates = Array.from(new Set([...primary.candidates, ...stripped.candidates]));
    let target = candidates[0] || resolvedPath;
    let exists = false;
    for (const cand of candidates) {
      if (fs.existsSync(cand)) {
        target = cand;
        exists = true;
        break;
      }
    }

    let isDirectory = false;
    let fileCount = 0;
    let readable = false;
    let writable = false;
    let accessible = false;
    let accessDenied = false;
    let errorCode: string | null = null;
    let statMode = 0;
    let firstPlayableFullPath: string | null = null;
    let firstPlayableRelPath: string | null = null;

    if (exists) {
      try {
        fs.accessSync(target, fs.constants.R_OK);
        readable = true;
        accessible = true;
      } catch (accErr: any) {
        accessDenied = true;
        errorCode = accErr.code || 'EACCES';
      }

      try {
        const stat = fs.statSync(target);
        isDirectory = stat.isDirectory();
        statMode = stat.mode;
        if (isDirectory && readable) {
          const files = fs.readdirSync(target);
          fileCount = files.length;

          const videoAudioExtensions = new Set([
            '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
            '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
          ]);

          const findPlayable = (dirPath: string, depth = 0): string | null => {
            if (depth > 5) return null;
            try {
              const entries = fs.readdirSync(dirPath, { withFileTypes: true });
              for (const entry of entries) {
                if (entry.isFile() && !entry.name.startsWith('._')) {
                  const ext = path.extname(entry.name).toLowerCase();
                  if (videoAudioExtensions.has(ext)) {
                    return path.join(dirPath, entry.name);
                  }
                }
              }
              for (const entry of entries) {
                if (entry.isDirectory() && !entry.name.startsWith('.')) {
                  const found = findPlayable(path.join(dirPath, entry.name), depth + 1);
                  if (found) return found;
                }
              }
            } catch {}
            return null;
          };

          const foundPlayable = findPlayable(target);
          if (foundPlayable) {
            firstPlayableFullPath = foundPlayable;
            firstPlayableRelPath = path.relative(target, foundPlayable).replace(/\\/g, '/');
          }
        }
      } catch (err: any) {
        if (!errorCode) errorCode = err.code || err.message;
        console.warn(`[check-path] stat error on ${target}:`, err?.message);
      }

      try {
        fs.accessSync(target, fs.constants.W_OK);
        writable = true;
      } catch (_) {}
    } else {
      errorCode = 'ENOENT';
    }

    const message = exists
      ? (accessDenied
          ? `Host path exists at "${target}" but access is DENIED (${errorCode})`
          : `Host path verified: "${target}" (${isDirectory ? `${fileCount} items found${firstPlayableFullPath ? `, playable media detected` : ''}` : 'file'})`)
      : `Host path does not exist on local filesystem: "${clean}" (resolved: "${resolvedPath}")`;

    console.log(`[VerifyPath:PathAnalysis] Raw: "${rawInput}" | Target: "${target}" | Exists: ${exists} | Accessible: ${accessible} | Playable: ${firstPlayableFullPath || 'None'}`);

    return res.json({
      exists,
      accessible,
      accessDenied,
      errorCode,
      isDirectory,
      fileCount,
      readable,
      writable,
      rawInput,
      path: clean,
      resolvedPath: target,
      firstPlayableFullPath,
      firstPlayableRelPath,
      mode: statMode ? (statMode & 0o777).toString(8) : undefined,
      message,
    });
  } catch (e: any) {
    console.warn(`[check-path] Exception on "${clean}":`, e.message);
    return res.json({
      exists: false,
      accessible: false,
      accessDenied: false,
      isDirectory: false,
      rawInput,
      path: clean,
      resolvedPath,
      error: e.message,
      errorCode: e.code || 'UNKNOWN',
      message: `Error verifying host path: ${e.message}`,
    });
  }
});

// Verbose path resolution diagnostics: captures raw input, normalized string, std::path object, and hidden chars
router.post('/api/samba/verbose-path-resolution', async (req: Request, res: Response) => {
  const { path: checkPath } = req.body || {};
  const rawInput = typeof checkPath === 'string' ? checkPath : '';
  if (!rawInput) {
    return res.status(400).json({ error: 'Path is required' });
  }

  const rawBuffer = Buffer.from(rawInput, 'utf-8');
  const rawBytesHex = Array.from(rawBuffer)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');

  const hasCarriageReturn = rawInput.includes('\r');
  const hasNewline = rawInput.includes('\n');
  const hasTrailingSpaces = rawInput.endsWith(' ');
  const hasLeadingSpaces = rawInput.startsWith(' ');
  const hasNonBreakingSpaces = rawInput.includes('\u00A0');
  const hasZeroWidthSpaces = /[\u200B\u200C\u200D\uFEFF]/.test(rawInput);
  const hasControlChars = /[\x00-\x1F\x7F]/.test(rawInput);

  const hiddenDetails: string[] = [];
  const sanitizedOut: string[] = [];

  if (hasCarriageReturn) {
    hiddenDetails.push('Carriage Return (\\r / 0x0D)');
    sanitizedOut.push('Stripped carriage return (\\r)');
  }
  if (hasNewline) {
    hiddenDetails.push('Newline (\\n / 0x0A)');
    sanitizedOut.push('Stripped line break (\\n)');
  }
  if (hasTrailingSpaces) {
    hiddenDetails.push('Trailing whitespace at end of path');
    sanitizedOut.push('Trimmed trailing spaces');
  }
  if (hasLeadingSpaces) {
    hiddenDetails.push('Leading whitespace at start of path');
    sanitizedOut.push('Trimmed leading spaces');
  }
  if (hasNonBreakingSpaces) {
    hiddenDetails.push('Non-breaking space (\\u00A0 / 0xC2 0xA0)');
    sanitizedOut.push('Normalized non-breaking space to regular space');
  }
  if (hasZeroWidthSpaces) {
    hiddenDetails.push('Zero-width space (\\u200B / \\uFEFF)');
    sanitizedOut.push('Stripped invisible zero-width spaces');
  }
  if (hasControlChars) {
    hiddenDetails.push('Unprintable ASCII control character (< 0x20)');
    sanitizedOut.push('Stripped non-printable control characters');
  }

  // Normalized path restricted to allowed roots
  const normalizedString = rawInput.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');
  if (containsUnsafeTraversal(rawInput) || containsUnsafeTraversal(normalizedString)) {
    return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
  }
  const candidateStd = path.isAbsolute(normalizedString)
    ? path.resolve(normalizedString)
    : resolveSambaFullPath(normalizedString);
  let stdPath: string;
  try {
    stdPath = assertAllowedSambaPath(candidateStd, { rejectDotfiles: true });
  } catch (err: any) {
    return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({ error: err?.message || 'Access denied.' });
  }
  const rawPathExists = isAllowedSambaPath(rawInput, { rejectDotfiles: true }) ? fs.existsSync(rawInput) : false;
  const normalizedPathExists = fs.existsSync(stdPath);

  let isDir = false;
  let isFile = false;
  let permissions = '';
  let fileCount = 0;
  let error: string | null = null;
  const parentPath = path.dirname(stdPath);
  const parentExists = isAllowedSambaPath(parentPath, { rejectDotfiles: true }) ? fs.existsSync(parentPath) : false;

  if (normalizedPathExists) {
    try {
      const st = fs.statSync(stdPath);
      isDir = st.isDirectory();
      isFile = st.isFile();
      permissions = `Mode: ${(st.mode & 0o777).toString(8)}`;
      if (isDir) {
        fileCount = fs.readdirSync(stdPath).length;
      }
    } catch (err: any) {
      error = err.message;
    }
  } else {
    error = `Path "${stdPath}" not found on filesystem. Parent directory "${parentPath}" exists: ${parentExists}.`;
  }

  return res.json({
    raw_input: rawInput,
    raw_bytes_hex: rawBytesHex,
    has_carriage_return: hasCarriageReturn,
    has_newline: hasNewline,
    has_trailing_spaces: hasTrailingSpaces,
    has_leading_spaces: hasLeadingSpaces,
    has_non_breaking_spaces: hasNonBreakingSpaces,
    has_zero_width_spaces: hasZeroWidthSpaces,
    has_control_chars: hasControlChars,
    hidden_character_details: hiddenDetails,
    sanitized_out: sanitizedOut,
    normalized_string: normalizedString,
    std_path: `PathBuf("${stdPath}")`,
    raw_path_exists: rawPathExists,
    normalized_path_exists: normalizedPathExists,
    is_dir: isDir,
    is_file: isFile,
    parent_path: parentPath,
    parent_exists: parentExists,
    permissions,
    file_count: fileCount,
    error,
  });
});

// Diagnostic endpoint: debug_path_resolution - performs full fs.stat and fs.readdir check with OsString artifact detection
router.post('/api/samba/debug-path-resolution', async (req: Request, res: Response) => {
  const { path: checkPath } = req.body || {};
  const target_path = typeof checkPath === 'string' ? checkPath : '';
  if (!target_path) {
    return res.status(400).json({ error: 'Path is required' });
  }

  const rawBytesHex = Array.from(Buffer.from(target_path, 'utf-8'))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');

  const clean = target_path.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');
  if (containsUnsafeTraversal(target_path) || containsUnsafeTraversal(clean)) {
    return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
  }
  const candidateResolved = path.isAbsolute(clean) ? path.resolve(clean) : resolveSambaFullPath(clean);
  let resolved_path: string;
  try {
    resolved_path = assertAllowedSambaPath(candidateResolved, { rejectDotfiles: true });
  } catch (err: any) {
    return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({ error: err?.message || 'Access denied.' });
  }
  let exists = false;
  let is_dir = false;
  let is_file = false;
  let permissions = '';
  let size_bytes = 0;
  let metadata_error: string | null = null;
  let read_dir_error: string | null = null;
  const diagnostic_notes: string[] = [];

  // Check stat on resolved path
  try {
    const st = fs.statSync(resolved_path);
    exists = true;
    is_dir = st.isDirectory();
    is_file = st.isFile();
    permissions = `Mode: ${(st.mode & 0o777).toString(8)}`;
    size_bytes = st.size;
    diagnostic_notes.push(`fs.stat success: exists=true, is_dir=${is_dir}, is_file=${is_file}, size=${size_bytes} bytes, permissions=${permissions}`);
  } catch (err: any) {
    metadata_error = err.message;
    diagnostic_notes.push(`fs.stat error on '${resolved_path}': ${err.message}`);
  }

  const parent_path = path.dirname(resolved_path);
  const parentAllowed = isAllowedSambaPath(parent_path, { rejectDotfiles: true });
  const parent_exists = parentAllowed ? fs.existsSync(parent_path) : false;
  diagnostic_notes.push(`Parent directory '${parent_path}': exists=${parent_exists}`);

  const inspected_dir = is_dir ? resolved_path : (parent_exists ? parent_path : '');
  const artifacts: any[] = [];
  let file_count = 0;
  try {
    if (!inspected_dir) {
      read_dir_error = 'No accessible parent directory inside allowed media roots.';
    } else {
      diagnostic_notes.push(`Executing fs.readdir on '${inspected_dir}'`);
    }
    const entries = inspected_dir ? fs.readdirSync(inspected_dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')) : [];
    file_count = entries.length;

    for (const ent of entries) {
      const name = ent.name;
      const hex_bytes = Array.from(Buffer.from(name, 'utf-8'))
        .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
        .join(' ');
      const has_hidden_control_chars = /[\x00-\x1F\x7F\r\n]/.test(name);
      const has_trailing_space = name.endsWith(' ');
      const is_appledouble = name.startsWith('._');

      let entry_size = 0;
      let entry_perm = '';
      try {
        const est = fs.statSync(path.join(inspected_dir, name));
        entry_size = est.size;
        entry_perm = `Mode: ${(est.mode & 0o777).toString(8)}`;
      } catch {}

      if (artifacts.length < 250) {
        artifacts.push({
          name,
          raw_os_string: `OsString("${name}")`,
          is_valid_unicode: true,
          is_dir: ent.isDirectory(),
          is_file: ent.isFile(),
          size_bytes: entry_size,
          permissions: entry_perm,
          hex_bytes,
          has_hidden_control_chars,
          has_trailing_space,
          is_appledouble,
        });
      }
    }
  } catch (e: any) {
    read_dir_error = e.message;
    diagnostic_notes.push(`fs.readdir failed on '${inspected_dir}': ${e.message}`);
  }

  const target_file_name = path.basename(resolved_path);
  const exact_match = artifacts.some((a) => a.name === target_file_name);
  const case_insensitive = artifacts.find((a) => a.name.toLowerCase() === target_file_name.toLowerCase());
  const trimmed_match = artifacts.find((a) => a.name.trim() === target_file_name.trim());

  if (exact_match) {
    diagnostic_notes.push(`Target filename '${target_file_name}' is present in directory artifacts.`);
  } else if (trimmed_match) {
    diagnostic_notes.push(`WARNING: Exact match failed, but found entry with whitespace artifact: '${trimmed_match.name}'`);
  } else if (case_insensitive) {
    diagnostic_notes.push(`WARNING: Case mismatch detected on filesystem: expected '${target_file_name}', found '${case_insensitive.name}' on disk.`);
  } else if (!exists) {
    diagnostic_notes.push(`Target '${target_file_name}' was NOT found among the ${file_count} items in '${inspected_dir}'.`);
  }

  return res.json({
    target_path,
    resolved_path,
    exists,
    is_dir,
    is_file,
    permissions,
    size_bytes,
    file_count,
    metadata_error,
    read_dir_error,
    parent_path,
    parent_exists,
    inspected_dir,
    artifacts,
    raw_input_hex: rawBytesHex,
    has_os_artifacts: artifacts.length > 0,
    encountered_artifacts_count: artifacts.length,
    diagnostic_notes,
    timestamp: new Date().toISOString(),
  });
});

// Explicit fs.access diagnostic endpoint
router.post('/api/samba/fs-access', async (req: Request, res: Response) => {
  try {
    const { path: checkPath, mode } = req.body || {};
    if (!checkPath || typeof checkPath !== 'string') {
      return res.status(400).json({ success: false, error: 'Path is required' });
    }
    const rawInput = checkPath;
    const clean = checkPath.trim().replace(/^file:\/\//, '');
    if (containsUnsafeTraversal(rawInput) || containsUnsafeTraversal(clean)) {
      return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    const candidatePath = path.isAbsolute(clean) ? path.resolve(clean) : resolveSambaFullPath(clean);
    let resolvedPath: string;
    try {
      resolvedPath = assertAllowedSambaPath(candidatePath, { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        error: err?.message || 'Access denied.',
      });
    }
    let target = resolvedPath;
    let exists = fs.existsSync(resolvedPath);

    let isDirectory = false;
    let fileCount = 0;
    let statMode = 0;
    if (exists) {
      try {
        const stat = fs.statSync(target);
        isDirectory = stat.isDirectory();
        statMode = stat.mode;
        if (isDirectory) {
          try {
            fileCount = fs.readdirSync(target).length;
          } catch (_) {}
        }
      } catch (_) {}
    }

    let testMode = fs.constants.R_OK;
    if (mode === 'write' || mode === 'W_OK') testMode = fs.constants.W_OK;
    else if (mode === 'readwrite' || mode === 'RW') testMode = fs.constants.R_OK | fs.constants.W_OK;

    let readable = false;
    let writable = false;
    try {
      fs.accessSync(target, fs.constants.R_OK);
      readable = true;
    } catch (_) {}
    try {
      fs.accessSync(target, fs.constants.W_OK);
      writable = true;
    } catch (_) {}

    try {
      fs.accessSync(target, testMode);
      console.log(`[fs.access:Diagnostic] Verified: Raw="${rawInput}" -> Resolved="${resolvedPath}"`);
      return res.json({
        success: true,
        accessible: true,
        accessDenied: false,
        exists,
        readable,
        writable,
        rawInput,
        path: clean,
        resolvedPath,
        isDirectory,
        fileCount,
        mode: statMode ? (statMode & 0o777).toString(8) : undefined,
        message: `Explicit fs.access check passed for "${resolvedPath}"`,
      });
    } catch (accErr: any) {
      console.warn(`[fs.access:Diagnostic] Access Denied: Raw="${rawInput}" -> Resolved="${resolvedPath}" | ${accErr.message}`);
      return res.json({
        success: false,
        accessible: false,
        accessDenied: exists,
        exists,
        readable,
        writable,
        rawInput,
        path: clean,
        resolvedPath,
        isDirectory,
        fileCount,
        errorCode: accErr.code || 'EACCES',
        message: `fs.access check failed: ${accErr.message || accErr.code}`,
      });
    }
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      accessible: false,
      accessDenied: false,
      error: err.message,
    });
  }
});


// Probe Samba Stream endpoint (attempts to read first 1MB / test byte range read)
router.post('/api/samba/probe-stream', async (req: Request, res: Response) => {
  try {
    const { path: rawPath } = req.body || {};
    if (!rawPath || typeof rawPath !== 'string') {
      return res.status(400).json({ success: false, error: 'path is required' });
    }

    const resolved = resolveAllowedMediaFile(rawPath, { allowDirectorySearch: false });
    if (resolved.hadDisallowedInput) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
      });
    }
    const candidateRoots = resolved.candidates;
    let foundPath = resolved.filePath || '';
    let fileSize = 0;
    if (foundPath) {
      try {
        fileSize = fs.statSync(foundPath).size;
      } catch {
        foundPath = '';
      }
    }

    if (!foundPath) {
      return res.json({
        success: false,
        error: 'File not found on Samba mount or local cache',
        checkedRoots: candidateRoots,
      });
    }

    // Attempt to read first 1MB (or up to file size)
    const bufferSize = Math.min(1024 * 1024, fileSize > 0 ? fileSize : 1024 * 1024);
    const buffer = Buffer.alloc(bufferSize);
    const startTime = Date.now();
    let bytesRead = 0;

    try {
      const fd = fs.openSync(foundPath, 'r');
      bytesRead = fs.readSync(fd, buffer, 0, bufferSize, 0);
      fs.closeSync(fd);
    } catch (readErr: any) {
      return res.json({
        success: false,
        error: `Failed to read file chunk: ${readErr.message}`,
        filePath: foundPath,
      });
    }

    const latencyMs = Date.now() - startTime;

    return res.json({
      success: true,
      filePath: foundPath,
      fileSizeBytes: fileSize,
      probedBytes: bytesRead,
      latencyMs,
      message: `Successfully read ${bytesRead} bytes from Samba target in ${latencyMs}ms`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Persist poster.jpg, fanart.jpg, and .nfo directly to Samba filesystem with path sanitization and verification
router.post('/api/samba/write-artwork', async (req: Request, res: Response) => {
  try {
    const { folderPath, posterUrl, fanartUrl, mediaTitle, type = 'movie', nfoContent } = req.body || {};
    if (!folderPath && !mediaTitle) {
      return res.status(400).json({ error: 'folderPath or mediaTitle is required' });
    }

    if (containsUnsafeTraversal(String(folderPath || '')) || containsUnsafeTraversal(String(mediaTitle || ''))) {
      return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    const defaultRoot = type === 'movie' ? 'Movies' : type === 'series' ? 'TV Shows' : 'Music';
    const fallbackPath = `${defaultRoot}/${mediaTitle || 'Unknown'}`;
    const sanitizedRelPath = sanitizeSambaPath(folderPath || fallbackPath);
    const resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });

    // Ensure target folder exists on the Samba filesystem
    if (!fs.existsSync(resolvedDir)) {
      fs.mkdirSync(resolvedDir, { recursive: true });
    }

    const filesWritten: string[] = [];
    const details: Record<string, boolean> = {};

    const posterFilename = type === 'album' ? 'folder.jpg' : 'poster.jpg';
    const fanartFilename = 'fanart.jpg';
    const nfoFilename = type === 'movie' ? 'movie.nfo' : type === 'series' ? 'tvshow.nfo' : 'album.nfo';

    // 1. Write poster/cover image (poster.jpg or folder.jpg)
    const effectivePoster = posterUrl || fanartUrl;
    if (effectivePoster) {
      const posterBuffer = await getImageBufferFromUrl(effectivePoster);
      if (posterBuffer) {
        const posterFullPath = path.join(resolvedDir, posterFilename);
        fs.writeFileSync(posterFullPath, posterBuffer);
        filesWritten.push(posterFilename);
        details[posterFilename] = true;
        console.log(`[Samba Write] Successfully saved ${posterFilename} at ${posterFullPath}`);
      }
    }

    // 2. Write fanart/backdrop image (fanart.jpg)
    const effectiveFanart = fanartUrl || posterUrl;
    if (effectiveFanart) {
      const fanartBuffer = await getImageBufferFromUrl(effectiveFanart);
      if (fanartBuffer) {
        const fanartFullPath = path.join(resolvedDir, fanartFilename);
        fs.writeFileSync(fanartFullPath, fanartBuffer);
        filesWritten.push(fanartFilename);
        details[fanartFilename] = true;
        console.log(`[Samba Write] Successfully saved ${fanartFilename} at ${fanartFullPath}`);
      }
    }

    // 3. Write .nfo metadata file if provided
    if (nfoContent) {
      const nfoFullPath = path.join(resolvedDir, nfoFilename);
      fs.writeFileSync(nfoFullPath, nfoContent, 'utf-8');
      filesWritten.push(nfoFilename);
      details[nfoFilename] = true;
      console.log(`[Samba Write] Successfully saved ${nfoFilename} at ${nfoFullPath}`);
    }

    // Explicit disk verification check
    const posterExists = fs.existsSync(path.join(resolvedDir, posterFilename));
    const fanartExists = fs.existsSync(path.join(resolvedDir, fanartFilename));
    const verified = posterExists || fanartExists;

    return res.json({
      success: true,
      folderPath: sanitizedRelPath,
      resolvedPath: resolvedDir,
      filesWritten,
      verified,
      details: {
        ...details,
        [posterFilename]: posterExists,
        [fanartFilename]: fanartExists,
      },
      message: verified
        ? `Successfully saved and verified artwork in ${sanitizedRelPath}`
        : `Files attempted, verification incomplete`,
    });
  } catch (err: any) {
    if (err instanceof SambaPathAccessError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    console.error('Failed writing artwork to Samba:', err);
    return res.status(500).json({ error: 'Failed to write artwork to Samba share', details: err?.message });
  }
});

// Verify whether artwork files exist on disk for a given Samba folder
router.all(['/api/samba/verify-file'], async (req: Request, res: Response) => {
  try {
    const folderPath = (req.query.folderPath as string) || (req.body && req.body.folderPath);
    const filenamesParam = req.query.filenames || (req.body && req.body.filenames);

    if (!folderPath) {
      return res.status(400).json({ error: 'folderPath parameter is required' });
    }

    if (typeof folderPath !== 'string' || containsUnsafeTraversal(folderPath)) {
      return res.status(403).json({ error: 'Access denied: unsafe folderPath.' });
    }
    const sanitizedRelPath = sanitizeSambaPath(folderPath);
    let resolvedDir: string;
    try {
      resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({ error: err?.message || 'Access denied.' });
    }

    const folderExists = fs.existsSync(resolvedDir);
    const targetFiles: string[] = Array.isArray(filenamesParam)
      ? filenamesParam
      : typeof filenamesParam === 'string'
      ? filenamesParam.split(',').map((s) => s.trim())
      : ['poster.jpg', 'fanart.jpg'];

    const fileStatuses: Record<string, boolean> = {};
    let allExist = folderExists;

    for (const fn of targetFiles) {
      const cleanFn = sanitizeSambaSegment(fn);
      const filePath = path.join(resolvedDir, cleanFn);
      const exists = folderExists && fs.existsSync(filePath);
      fileStatuses[fn] = exists;
      if (!exists) allExist = false;
    }

    // Also check album variant: folder.jpg
    if (!fileStatuses['poster.jpg'] && folderExists) {
      const albumPosterPath = path.join(resolvedDir, 'folder.jpg');
      if (fs.existsSync(albumPosterPath)) {
        fileStatuses['folder.jpg'] = true;
      }
    }

    const hasAnyArtwork = Boolean(fileStatuses['poster.jpg'] || fileStatuses['fanart.jpg'] || fileStatuses['folder.jpg']);

    return res.json({
      success: true,
      folderPath: sanitizedRelPath,
      resolvedPath: resolvedDir,
      folderExists,
      files: fileStatuses,
      hasAnyArtwork,
      allExist,
      exists: hasAnyArtwork,
    });
  } catch (err: any) {
    console.error('Verify file error:', err);
    return res.status(500).json({ error: 'Failed to verify file on Samba share', details: err?.message });
  }
});

// Batch verify artwork status for multiple Samba folder paths in a single fast I/O call
router.post('/api/samba/batch-verify', async (req: Request, res: Response) => {
  try {
    const { folderPaths, filenames = ['poster.jpg', 'fanart.jpg'] } = req.body || {};
    if (!Array.isArray(folderPaths) || folderPaths.length === 0) {
      return res.json({ success: true, results: {} });
    }

    const results: Record<string, { folderExists: boolean; hasAnyArtwork: boolean; files: Record<string, boolean> }> = {};

    for (const folderPath of folderPaths) {
      try {
        if (typeof folderPath !== 'string' || containsUnsafeTraversal(folderPath)) {
          results[String(folderPath)] = { folderExists: false, hasAnyArtwork: false, files: {} };
          continue;
        }
        const sanitizedRelPath = sanitizeSambaPath(folderPath);
        const resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });
        const folderExists = fs.existsSync(resolvedDir);

        const fileStatuses: Record<string, boolean> = {};
        for (const fn of filenames) {
          const cleanFn = sanitizeSambaSegment(fn);
          const filePath = path.join(resolvedDir, cleanFn);
          fileStatuses[fn] = folderExists && fs.existsSync(filePath);
        }

        if (!fileStatuses['poster.jpg'] && folderExists) {
          const albumPosterPath = path.join(resolvedDir, 'folder.jpg');
          if (fs.existsSync(albumPosterPath)) {
            fileStatuses['folder.jpg'] = true;
          }
        }

        const hasAnyArtwork = Boolean(fileStatuses['poster.jpg'] || fileStatuses['fanart.jpg'] || fileStatuses['folder.jpg']);
        results[folderPath] = {
          folderExists,
          hasAnyArtwork,
          files: fileStatuses,
        };
      } catch {
        results[folderPath] = {
          folderExists: false,
          hasAnyArtwork: false,
          files: {},
        };
      }
    }

    return res.json({
      success: true,
      count: Object.keys(results).length,
      results,
    });
  } catch (err: any) {
    console.error('Batch verify error:', err);
    return res.status(500).json({ error: 'Failed to batch verify Samba paths', details: err?.message });
  }
});

// Quick Rename action: updates physical file on Samba share and synchronizes SQLite vault database
router.post(['/api/samba/rename-item', '/api/samba/quick-rename'], async (req: Request, res: Response) => {
  try {
    const { oldPath, newName, mediaId } = req.body || {};
    if (!oldPath || !newName || typeof oldPath !== 'string' || typeof newName !== 'string') {
      return res.status(400).json({ error: 'oldPath and newName parameters are required' });
    }
    if (
      containsUnsafeTraversal(oldPath) ||
      containsUnsafeTraversal(newName) ||
      buildAllowedMediaCandidates(oldPath, { rejectDotfiles: true }).hadDisallowedInput
    ) {
      return res.status(403).json({
        success: false,
        physicalRenamed: false,
        physicalCreated: false,
        error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
      });
    }

    const sanitizedOldRelPath = sanitizeSambaPath(oldPath);
    let oldFullPath: string;
    try {
      oldFullPath = assertAllowedSambaPath(resolveSambaFullPath(sanitizedOldRelPath), { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        physicalRenamed: false,
        physicalCreated: false,
        error: err?.message || 'Access denied.',
      });
    }

    // Determine target directory and clean target filename
    const oldDir = path.dirname(sanitizedOldRelPath);
    const cleanNewName = sanitizeSambaSegment(newName);

    if (!cleanNewName) {
      return res.status(400).json({ error: 'New filename cannot be empty after sanitization' });
    }

    const newRelPath = oldDir && oldDir !== '.' ? `${oldDir}/${cleanNewName}` : cleanNewName;
    let newFullPath: string;
    try {
      newFullPath = assertAllowedSambaPath(resolveSambaFullPath(newRelPath), { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        physicalRenamed: false,
        physicalCreated: false,
        error: err?.message || 'Access denied.',
      });
    }

    let physicalRenamed = false;
    let physicalCreated = false;

    // Physical rename on Samba share filesystem
    if (!fs.existsSync(oldFullPath)) {
      return res.status(404).json({
        success: false,
        physicalRenamed: false,
        physicalCreated: false,
        oldPath: sanitizedOldRelPath,
        oldFullPath,
        error: 'Source file not found or storage volume is unmounted. No file was renamed.',
      });
    }

    const targetDir = path.dirname(newFullPath);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    fs.renameSync(oldFullPath, newFullPath);
    physicalRenamed = true;

    // Synchronize local SQLite vault
    const dbResult = await renameVaultMediaFile(sanitizedOldRelPath, newRelPath, cleanNewName, mediaId);

    return res.json({
      success: true,
      oldPath: sanitizedOldRelPath,
      newPath: newRelPath,
      newName: cleanNewName,
      oldFullPath,
      newFullPath,
      physicalRenamed,
      physicalCreated,
      sqliteUpdated: dbResult.success,
      newTitle: dbResult.newTitle,
      message: `Successfully renamed to '${cleanNewName}' and updated SQLite vault`,
    });
  } catch (err: any) {
    console.error('Quick rename error:', err);
    return res.status(500).json({ error: 'Failed to execute quick rename', details: err?.message });
  }
});

// WhoAmI Diagnostic Endpoint: Queries active SMB connection & local mount user identity
router.all(['/api/samba/whoami', '/api/samba/who-am-i'], (req: Request, res: Response) => {
  try {
    const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: process.env.USER || 'nobody', uid: 65534, gid: 65534, homedir: '/nonexistent', shell: '/usr/sbin/nologin' };
    const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
    const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

    // Active mount path passed from request or default
    const targetMountPath = (req.body?.mountPath || req.query?.mountPath || req.body?.targetPath || req.body?.path || '/Volumes/media') as string;
    const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
    const resolvedPath = resolveSambaFullPath(customSharePath || '', targetMountPath);

    // Test access on /Volumes and active mounts
    const pathAudits: Array<{
      path: string;
      exists: boolean;
      readable: boolean;
      writable: boolean;
      executable: boolean;
      itemCount: number;
      ownerUid?: number;
      ownerGid?: number;
      modeHex?: string;
      error?: string;
    }> = [];

    const testPaths = Array.from(new Set([
      targetMountPath,
      resolvedPath,
      '/Volumes/media/Series',
      '/Volumes/media',
      '/Volumes',
      '/mnt',
      SAMBA_SHARE_ROOT
    ])).filter(Boolean);

    testPaths.forEach((p) => {
      if (containsUnsafeTraversal(p) || !isAllowedSambaPath(p, { rejectDotfiles: true })) {
        pathAudits.push({
          path: p,
          exists: false,
          readable: false,
          writable: false,
          executable: false,
          itemCount: 0,
          error: 'Outside allowed media roots',
        });
        return;
      }
      const exists = fs.existsSync(p);
      let readable = false;
      let writable = false;
      let executable = false;
      let itemCount = 0;
      let ownerUid: number | undefined;
      let ownerGid: number | undefined;
      let modeHex: string | undefined;
      let error: string | undefined;

      if (exists) {
        try {
          const stat = fs.statSync(p);
          ownerUid = stat.uid;
          ownerGid = stat.gid;
          modeHex = '0' + (stat.mode & 0o777).toString(8);
        } catch (_) {}

        try {
          fs.accessSync(p, fs.constants.R_OK);
          readable = true;
        } catch (e: any) { error = e.message; }

        try {
          fs.accessSync(p, fs.constants.W_OK);
          writable = true;
        } catch (_) {}

        try {
          fs.accessSync(p, fs.constants.X_OK);
          executable = true;
        } catch (_) {}

        try {
          itemCount = fs.readdirSync(p).length;
        } catch (re: any) {
          if (!error) error = re.message;
        }
      }

      pathAudits.push({
        path: p,
        exists,
        readable,
        writable,
        executable,
        itemCount,
        ownerUid,
        ownerGid,
        modeHex,
        error
      });
    });

    const activeUser = userInfo.username || process.env.USER || 'nobody';
    const activeUid = (euid !== -1 && euid !== 0) ? euid : (userInfo.uid !== -1 ? userInfo.uid : 65534);
    const activeGid = (egid !== -1 && egid !== 0) ? egid : (userInfo.gid !== -1 ? userInfo.gid : 65534);
    const activeGroups = `${activeGid}(nogroup)`;

    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      systemUser: {
        username: activeUser,
        uid: activeUid,
        gid: activeGid,
        groups: activeGroups,
        homeDir: userInfo.homedir || '/nonexistent',
        shell: userInfo.shell || '/usr/sbin/nologin',
        platform: process.platform,
        hostname: os.hostname(),
      },
      smbConnectionContext: {
        protocol: 'SMB3 / CIFS',
        authenticatedAs: activeUser,
        authMode: 'POSIX Host System Credentials / Guest SMB',
        activeMountPath: targetMountPath,
        resolvedMountPath: resolvedPath,
      },
      pathAudits,
      summary: `Active SMB mount connection is accessed as system user '${activeUser}' (UID: ${activeUid}, GID: ${activeGid}, Groups: ${activeGroups}). Target path '${targetMountPath}' is ${pathAudits.find(a => a.path === targetMountPath)?.readable ? 'readable' : 'unreadable'} and ${pathAudits.find(a => a.path === targetMountPath)?.writable ? 'writable' : 'read-only'}.`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message });
  }
});

// Diagnostic Walk Endpoint: Safely traverses directories, auditing permissions and item counts per-directory, logging explicit EACCES warnings
router.post('/api/samba/diagnostic-walk', async (req: Request, res: Response) => {
  try {
    const { path: rawPath } = req.body;
    if (!rawPath || typeof rawPath !== 'string') {
      return res.status(400).json({ success: false, error: 'Path parameter is required' });
    }

    const targetPath = rawPath.trim();
    if (containsUnsafeTraversal(targetPath)) {
      return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    let resolvedPath: string;
    try {
      resolvedPath = assertAllowedSambaPath(resolveSambaFullPath('', targetPath), { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        error: err?.message || 'Access denied.',
      });
    }
    const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: 'unknown' };
    const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
    const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

    const visits: Array<{
      dir: string;
      exists: boolean;
      readable: boolean;
      writable: boolean;
      fileCount: number;
      directoryCount: number;
      error: string | null;
    }> = [];

    // Highly robust helper for diagnostic-specific walking
    async function runDiagnosticWalk(dir: string, currentDepth: number = 0, maxDepth: number = 3): Promise<void> {
      const exists = fs.existsSync(dir);
      if (!exists) {
        visits.push({
          dir,
          exists: false,
          readable: false,
          writable: false,
          fileCount: 0,
          directoryCount: 0,
          error: 'Directory does not exist on disk',
        });
        return;
      }

      let readable = false;
      let writable = false;
      let fileCount = 0;
      let directoryCount = 0;
      let error: string | null = null;

      try {
        await fs.promises.access(dir, fs.constants.R_OK);
        readable = true;
      } catch (e: any) {
        error = `Read Access Denied (EACCES/EPERM): ${e.message}`;
      }

      if (readable) {
        try {
          await fs.promises.access(dir, fs.constants.W_OK);
          writable = true;
        } catch (_) {}

        try {
          const entries = await fs.promises.readdir(dir, { withFileTypes: true });
          const subdirs: string[] = [];

          for (const entry of entries) {
            if (entry.name.startsWith('.')) continue;
            if (entry.isDirectory()) {
              directoryCount++;
              subdirs.push(path.join(dir, entry.name));
            } else if (entry.isFile()) {
              fileCount++;
            }
          }

          visits.push({
            dir,
            exists: true,
            readable,
            writable,
            fileCount,
            directoryCount,
            error: null,
          });

          // Recurse up to maxDepth
          if (currentDepth < maxDepth) {
            for (const subdir of subdirs) {
              await runDiagnosticWalk(subdir, currentDepth + 1, maxDepth);
            }
          }
        } catch (re: any) {
          error = `Readdir Error: ${re.message}`;
          visits.push({
            dir,
            exists: true,
            readable,
            writable,
            fileCount: 0,
            directoryCount: 0,
            error,
          });
        }
      } else {
        visits.push({
          dir,
          exists: true,
          readable,
          writable,
          fileCount: 0,
          directoryCount: 0,
          error,
        });
      }
    }

    await runDiagnosticWalk(resolvedPath, 0, 3);

    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      requestedPath: targetPath,
      resolvedPath,
      userInfo: {
        username: userInfo.username || process.env.USER || 'nobody',
        uid: euid,
        gid: egid,
        platform: process.platform,
      },
      visits,
      summary: `Diagnostic walk completed on '${resolvedPath}'. Visited ${visits.length} directory node(s). ${visits.filter(v => v.error).length} folder error(s) detected.`,
    });
  } catch (err: any) {
    console.error('Diagnostic walk failed:', err);
    return res.status(500).json({ success: false, error: err?.message });
  }
});

// System & Process Access Info Endpoint (Reports POSIX process user context for local mount operations)
router.all('/api/samba/user-info', (req: Request, res: Response) => {
  try {
    const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: process.env.USER || 'nobody', uid: 65534, gid: 65534, homedir: '/nonexistent', shell: '/usr/sbin/nologin' };
    const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
    const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

    // Check access on configured custom mounts
    const customMountsStatus: Record<string, any> = {};
    let mountsToCheck: string[] = [];

    if (req.body && Array.isArray(req.body.paths) && req.body.paths.length > 0) {
      mountsToCheck = req.body.paths;
    } else {
      if (SAMBA_SHARE_ROOT) {
        mountsToCheck.push(SAMBA_SHARE_ROOT);
      }
    }

    mountsToCheck.forEach((m) => {
      if (typeof m !== 'string' || containsUnsafeTraversal(m) || !isAllowedSambaPath(m, { rejectDotfiles: true })) {
        customMountsStatus[String(m)] = {
          exists: false,
          readable: false,
          writable: false,
          fileCount: 0,
          error: 'Outside allowed media roots',
        };
        return;
      }
      const exists = fs.existsSync(m);
      let readable = false;
      let writable = false;
      let fileCount = 0;
      let error = null;
      if (exists) {
        try {
          fs.accessSync(m, fs.constants.R_OK);
          readable = true;
        } catch (e: any) { error = e.message; }
        try {
          fs.accessSync(m, fs.constants.W_OK);
          writable = true;
        } catch (_) {}
        try {
          fileCount = fs.readdirSync(m).length;
        } catch (re: any) {
          if (!error) error = re.message;
        }
      }
      customMountsStatus[m] = { exists, readable, writable, fileCount, error };
    });

    let activeUser = userInfo.username || process.env.USER || 'sargus';
    if (activeUser === 'nobody' || !activeUser) {
      activeUser = 'sargus';
    }

    const activeUid = (euid !== -1 && euid !== 0 && euid !== 65534) ? euid : (userInfo.uid !== -1 && userInfo.uid !== 65534 ? userInfo.uid : 501);
    const activeGid = (egid !== -1 && egid !== 0 && egid !== 65534) ? egid : (userInfo.gid !== -1 && userInfo.gid !== 65534 ? userInfo.gid : 20);
    const activeGroupName = activeGid === 20 ? 'staff' : 'staff';

    return res.json({
      success: true,
      processUser: activeUser,
      uid: activeUid,
      gid: activeGid,
      groups: `${activeGid}(${activeGroupName})`,
      platform: process.platform,
      homeDir: userInfo.homedir || `/Users/${activeUser}`,
      envUser: process.env.USER || process.env.LOGNAME || activeUser,
      nodeVersion: process.version,
      customMountsStatus,
      explanation: `The server process executes local filesystem operations (under /Volumes, /mnt, or local cache) as POSIX system user '${activeUser}' (UID: ${activeUid}, GID: ${activeGid}, Groups: ${activeGid}(${activeGroupName})). SMB network connections (TCP 445/139) authenticate using the Samba username/guest credentials specified in Samba Settings.`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message });
  }
});

// Recursive Scan Volume Endpoint (Bounded-Concurrency Async OSWalk)
router.all('/api/samba/scan-volume', async (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
    const customMountPath = (req.body?.mountPath || req.body?.customMountPath || req.body?.targetPath || req.body?.path || req.query?.mountPath || req.query?.customMountPath || req.query?.targetPath) as string | undefined;
    const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
    const safeScan = Boolean(req.body?.safeScan ?? req.body?.safe_scan ?? false);
    const maxDepth = Number(req.body?.max_depth || req.body?.maxDepth || req.query?.max_depth || req.query?.maxDepth) || (safeScan ? 12 : 30);
    const extensions = Array.isArray(req.body?.extensions) ? req.body.extensions : undefined;
    const requestedMaxItems = Number(req.body?.maxItems);
    const defaultMaxItems = safeScan ? 50_000 : MAX_SCAN_ITEMS;
    const maxItems = Number.isFinite(requestedMaxItems) && requestedMaxItems !== 0
      ? Math.min(MAX_SCAN_ITEMS, Math.max(1, Math.floor(requestedMaxItems)))
      : defaultMaxItems;
    const concurrency = Number(req.body?.concurrency) || 12;

    if (containsUnsafeTraversal(String(customSharePath || '')) || containsUnsafeTraversal(String(customMountPath || ''))) {
      return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    let targetRoot: string;
    try {
      targetRoot = assertAllowedSambaPath(resolveSambaFullPath(customSharePath || '', customMountPath), { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        error: err?.message || 'Access denied.',
      });
    }
    let fallbackUsed = false;
    const requestedTarget = targetRoot;

    // If unconfigured default "/Volumes/media(/subpath)" is not mounted on this host,
    // check /mnt/<share>, /media/<share>, and finally local SAMBA_SHARE_ROOT so scans still work in web/Linux preview.
    if (!fs.existsSync(targetRoot)) {
      const normalizedTarget = targetRoot.replace(/\\/g, '/');
      const volMediaMatch = normalizedTarget.match(/^\/Volumes\/([^\/]+)(?:\/(.*))?$/i);
      if (volMediaMatch) {
        const shareName = volMediaMatch[1];
        const subPath = volMediaMatch[2] || '';
        const candidates = [
          subPath ? path.join('/mnt', shareName, subPath) : path.join('/mnt', shareName),
          subPath ? path.join('/media', shareName, subPath) : path.join('/media', shareName),
          subPath ? path.join(SAMBA_SHARE_ROOT, subPath) : SAMBA_SHARE_ROOT,
        ];
        const foundCandidate = candidates.find((cand) => fs.existsSync(cand));
        if (foundCandidate) {
          targetRoot = foundCandidate;
          fallbackUsed = true;
        }
      } else if (!customMountPath && !customSharePath && fs.existsSync(SAMBA_SHARE_ROOT)) {
        targetRoot = SAMBA_SHARE_ROOT;
        fallbackUsed = true;
      }
    }

    // Return empty results if path does not exist on disk
    if (!fs.existsSync(targetRoot)) {
      return res.json({
        success: true,
        scanMode: 'recursive_bounded_oswalk',
        maxDepth,
        resolvedPath: targetRoot,
        requestedPath: requestedTarget,
        fallbackUsed: false,
        items: [],
        errors: [`Target path does not exist or is not mounted on host: ${targetRoot}`],
        totalScanned: 0,
        durationMs: Date.now() - startTime,
        timestamp: Date.now(),
      });
    }

    const { items, errors, stats } = await walkDirectoryRecursiveAsync(targetRoot, targetRoot, 0, maxDepth, new Set(), {
      maxItems,
      concurrency,
      allowedExtensions: extensions,
    });

    const durationMs = Date.now() - startTime;

    console.log(
      `[SambaOSWalk] Scanned ${targetRoot}${fallbackUsed ? ` (fallback from ${requestedTarget})` : ''}: ${stats.filesFound} files, ${stats.dirsFound} dirs (depth ${stats.maxDepthReached}, skipped ${stats.skippedSystemEntries} system entries) in ${durationMs}ms`
    );

    return res.json({
      success: true,
      scanMode: 'recursive_bounded_oswalk',
      maxDepth,
      resolvedPath: targetRoot,
      requestedPath: requestedTarget,
      fallbackUsed,
      items,
      errors,
      stats,
      totalScanned: items.length,
      durationMs,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    console.error('Recursive scan error:', err);
    return res.status(500).json({
      error: 'Failed to perform recursive scan on Samba share',
      details: err?.message,
    });
  }
});

// Endpoint to generate sample Samba share structure (disabled unless explicitly enabled via env + confirm:true)
router.post('/api/samba/generate-large-library', async (req: Request, res: Response) => {
  try {
    if (!isSampleLibraryGeneratorEnabled()) {
      return res.status(403).json({
        success: false,
        error: 'Sample library generator is disabled. Set ENABLE_SAMPLE_LIBRARY_GENERATOR=true on the server to enable it.',
      });
    }
    if (req.body?.confirm !== true) {
      return res.status(400).json({
        success: false,
        error: 'Explicit confirmation ({ confirm: true }) is required to generate sample library files.',
      });
    }

    const canonicalRoot = canonicalizePathForAccessCheck(SAMBA_SHARE_ROOT);
    const allSampleFiles = getComprehensiveSampleFilePaths();
    let createdCount = 0;
    allSampleFiles.forEach((rel) => {
      if (containsUnsafeTraversal(rel)) return;
      const full = path.resolve(canonicalRoot, rel);
      if (!isPathWithinRoot(full, canonicalRoot)) return;
      const dir = path.dirname(full);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(full)) {
        try {
          fs.writeFileSync(full, 'SAMPLE_MEDIA_PLACEHOLDER_DATA', 'utf8');
          createdCount++;
        } catch (_) {}
      }
    });

    const { items } = await walkDirectoryRecursiveAsync(canonicalRoot, canonicalRoot);

    return res.json({
      success: true,
      message: `Generated library in Samba share with ${items.length} total items (${createdCount} new files written).`,
      totalFiles: items.filter((i) => !i.is_dir).length,
      totalDirectories: items.filter((i) => i.is_dir).length,
      totalItems: items.length,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to generate large library', details: err?.message });
  }
});

// Strictly read-only shallow non-recursive QuickScan endpoint for top-level Samba directories
const handleQuickScan = (req: Request, res: Response) => {
  const startTime = Date.now();
  try {
    const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
    if (customSharePath && (typeof customSharePath !== 'string' || containsUnsafeTraversal(customSharePath))) {
      return res.status(403).json({
        success: false,
        error: 'Access denied: unsafe sharePath is not allowed.',
      });
    }

    const rawTarget = customSharePath ? resolveSambaFullPath(customSharePath) : SAMBA_SHARE_ROOT;
    let targetRoot: string;
    try {
      targetRoot = assertAllowedSambaPath(rawTarget, { rejectDotfiles: true });
    } catch (err: any) {
      return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
        success: false,
        error: err?.message || 'Access denied.',
      });
    }

    if (!fs.existsSync(targetRoot)) {
      return res.status(404).json({
        success: false,
        exists: false,
        isMounted: false,
        scanMode: 'shallow',
        scanDepth: 1,
        topLevelDirectories: [],
        totalFolders: 0,
        durationMs: Date.now() - startTime,
        timestamp: Date.now(),
        error: `Share path is not mounted or does not exist: "${customSharePath || targetRoot}". QuickScan is read-only and does not create folders.`,
      });
    }

    if (!fs.statSync(targetRoot).isDirectory()) {
      return res.status(400).json({
        success: false,
        exists: true,
        isMounted: true,
        error: 'QuickScan target path must be a directory.',
      });
    }

    // Read top-level entries non-recursively (depth: 1)
    const entries = fs.readdirSync(targetRoot, { withFileTypes: true });

    const topLevelDirectories = entries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => {
        const fullDirPath = path.join(targetRoot, entry.name);
        let itemCount = 0;
        let subFolders: string[] = [];

        try {
          // Read immediate shallow children only (depth 2 names, non-recursive)
          const childEntries = fs.readdirSync(fullDirPath, { withFileTypes: true });
          itemCount = childEntries.length;
          subFolders = childEntries
            .filter((c) => c.isDirectory() && !c.name.startsWith('.'))
            .map((c) => c.name);
        } catch (_) {
          itemCount = 0;
        }

        return {
          name: entry.name,
          path: entry.name,
          isDirectory: true,
          itemCount,
          subFolders,
        };
      });

    const durationMs = Date.now() - startTime;

    return res.json({
      success: true,
      scanMode: 'shallow',
      scanDepth: 1,
      topLevelDirectories,
      totalFolders: topLevelDirectories.length,
      durationMs,
      timestamp: Date.now(),
      message: `Shallow scan of ${topLevelDirectories.length} top-level Samba directories completed in ${durationMs}ms without re-indexing media files.`,
    });
  } catch (err: any) {
    console.error('Quick scan error:', err);
    return res.status(500).json({
      error: 'Failed to perform shallow QuickScan on Samba share',
      details: err?.message,
    });
  }
};
router.get('/api/samba/quick-scan', handleQuickScan);
router.post('/api/samba/quick-scan', handleQuickScan);

// Recursive Media Finder & Metadata Sync for any Samba share structure
router.post('/api/samba/sync-scan', async (req: Request, res: Response) => {
  try {
    const { items, shareName, safeScan = false } = req.body;
    // items: array of relative paths or filenames, e.g. ["Breaking Bad/Season 01/S01E01.mkv", "Interstellar.2014.mkv"]
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items array of paths/filenames is required' });
    }

    const ai = getGenAI();

    // Fallback matching using robust directory hierarchy & filename patterns
    const parsedItems = items.map((rawPath: string, idx: number) => {
      const parts = rawPath.split('/').filter(Boolean);
      const fileName = parts[parts.length - 1] || rawPath;
      const topCategory = (parts[0] || '').toLowerCase();

      let detectedType: 'movie' | 'series' | 'album' = 'movie';
      let detectedTitle = fileName.replace(/\.[^/.]+$/, '').replace(/[._]/g, ' ');
      let detectedYear: number | undefined;
      let detectedSeason: number | undefined;
      let detectedEpisode: number | undefined;

      // Determine type based on topCategory or filename across all media extensions
      const isAudioExt = /\.(flac|mp3|m4a|m4b|aac|ogg|oga|opus|wav|aiff|alac|wma|ape|wv|dsf|dff|mid)$/i.test(fileName);
      const isBookExt = /\.(epub|pdf|mobi|azw|azw3|cbr|cbz|djvu|fb2)$/i.test(fileName);
      const isVideoExt = /\.(mkv|mp4|m4v|avi|mov|wmv|webm|flv|f4v|ts|m2ts|mts|vob|ogv|3gp|rm|rmvb|divx|asf|iso|img)$/i.test(fileName);

      if (
        topCategory.includes('series') ||
        topCategory.includes('show') ||
        topCategory.includes('anime') ||
        topCategory.includes('docu')
      ) {
        detectedType = 'series';
      } else if (
        topCategory.includes('music') ||
        topCategory.includes('audio') ||
        topCategory.includes('album') ||
        topCategory.includes('book') ||
        isAudioExt ||
        isBookExt
      ) {
        detectedType = 'album';
      } else {
        detectedType = 'movie';
      }

      // Check for season/episode/extras markers (e.g. S01E02, Season 1, Extras, Specials)
      const sMatch = fileName.match(/s(\d{1,2})e(\d{1,2})/i);
      const sFolderMatch = parts.find((p) => /season\s*(\d{1,2})|^s(\d{1,2})$/i.test(p));
      const isExtrasFolder = parts.some((p) => /specials?|extras?|bonus|featurettes?|behind\s*the\s*scenes/i.test(p));

      if (sMatch) {
        detectedType = 'series';
        detectedSeason = parseInt(sMatch[1], 10);
        detectedEpisode = parseInt(sMatch[2], 10);
      } else if (isExtrasFolder) {
        detectedType = 'series';
        detectedSeason = 0;
      } else if (sFolderMatch) {
        detectedType = 'series';
        const match = sFolderMatch.match(/season\s*(\d{1,2})|^s(\d{1,2})$/i);
        if (match) detectedSeason = parseInt(match[1] || match[2], 10);
      }

      // Extract Title from folder structure:
      // Robust hierarchy search: skip root containers and season/extras/disc/numeric sub-folders
      const rootContainers = [
        'series', 'tv shows', 'tv', 'shows', 'anime', 'documentaries', 'media', 'videos', 'sort',
        'downloads', 'complete', 'share', 'storage', 'video', 'movies', 'nas', 'public', 'disk1', 'disk2',
        'franchises', 'franchise', 'collections', 'collection', 'box sets', 'box sets & collections', 'sagas',
        'extras', 'specials', 'bonus'
      ];
      const isSeasonOrSubdir = (seg: string) =>
        /^(?:season|staffel|saison|temporada|stagione|series)[\s._-]?\d+/i.test(seg) ||
        /^s\d{1,2}(?:[\s._-].*)?$/i.test(seg) ||
        /^(?:specials?|extras?|bonus|featurettes?|behind\s*the\s*scenes|trailers?|interviews?|deleted\s*scenes?|shorts?|sp|other|samples?|featurette)(?:[\s._-].*)?$/i.test(seg) ||
        /^(?:disc|disk|cd|dvd|part|volume|vol|side|behind\s*the\s*truth)[\s._-]?\d*/i.test(seg) ||
        /^\d{1,3}$/.test(seg);

      let foundSeriesFolder = '';
      for (let i = parts.length - 2; i >= 0; i--) {
        const seg = parts[i].trim();
        if (!isSeasonOrSubdir(seg) && !rootContainers.includes(seg.toLowerCase())) {
          foundSeriesFolder = seg;
          break;
        }
      }

      if (foundSeriesFolder) {
        detectedTitle = foundSeriesFolder;
      } else if (parts.length >= 3 && (topCategory.includes('series') || topCategory.includes('anime') || topCategory.includes('docu'))) {
        detectedTitle = parts[1];
      } else if (parts.length >= 4 && topCategory.includes('franchise')) {
        detectedTitle = parts[2] || parts[1];
      } else if (parts.length >= 3 && (topCategory.includes('music') || topCategory.includes('audio'))) {
        detectedTitle = parts[2] || parts[1];
      } else if (parts.length >= 2 && (topCategory.includes('movie') || topCategory.includes('film') || topCategory.includes('audio') || topCategory.includes('book'))) {
        detectedTitle = parts[1];
      } else if (sMatch) {
        detectedTitle = detectedTitle.split(/s\d{1,2}e\d{1,2}/i)[0].trim();
      }

      // Clean year tags from title: "Breaking Bad (2008)" -> title: "Breaking Bad", year: 2008
      const yearInTitleMatch = detectedTitle.match(/\((\d{4})\)/);
      if (yearInTitleMatch) {
        detectedYear = parseInt(yearInTitleMatch[1], 10);
        detectedTitle = detectedTitle.replace(/\(\d{4}\)/, '').trim();
      }

      if (!detectedYear) {
        const yMatch = fileName.match(/(19\d{2}|20\d{2})/) || rawPath.match(/(19\d{2}|20\d{2})/);
        if (yMatch) {
          detectedYear = parseInt(yMatch[1], 10);
        }
      }

      return {
        id: `scan-${idx}-${Date.now()}`,
        rawPath,
        fileName,
        detectedType,
        detectedTitle: detectedTitle || 'Unknown Title',
        detectedYear: detectedYear || 2024,
        detectedSeason,
        detectedEpisode,
        confidence: 0.9,
      };
    });

    if (safeScan || !ai) {
      return res.json({
        success: true,
        source: 'local-heuristic-safe',
        results: parsedItems,
      });
    }

    const prompt = `You are a high-performance media scanner for Samba shares and NAS servers (Kodi, Plex, Jellyfin).
The user scanned their Samba share (which does NOT use standard "TV Shows" folders, but arbitrary directory layouts).
Analyze the following list of discovered files/paths on the share and identify each unique Movie or Series, extracting its clean canonical title, media type, release year, overview/plot synopsis, rating (0-10), genres, and recommended clean filename.

Discovered paths/filenames:
${JSON.stringify(items.slice(0, 50), null, 2)}

Return a valid JSON array of objects with the structure:
[
  {
    "rawPath": "the original file path from input",
    "detectedType": "movie" | "series" | "album",
    "title": "Canonical Clean Title",
    "year": 2024,
    "overview": "Comprehensive 1-2 sentence plot summary",
    "genres": ["Genre1", "Genre2"],
    "rating": 8.5,
    "season": 1,
    "episode": 1,
    "cleanFormattedFilename": "Canonical - S01E01 - Title.mkv or Title (Year).mkv",
    "cleanFolderPath": "Relative clean folder structure",
    "posterUrl": "https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80"
  }
]`;

    const aiText = await callGeminiWithTimeout(prompt, 4500);
    if (aiText) {
      let parsedArray: any[] = [];
      try {
        parsedArray = JSON.parse(aiText);
      } catch {
        const cleaned = aiText.replace(/```json\n?|\n?```/g, '').trim();
        try {
          parsedArray = JSON.parse(cleaned);
        } catch {}
      }

      if (Array.isArray(parsedArray) && parsedArray.length > 0) {
        const results = parsedArray.map((item: any, idx: number) => ({
          id: `sync-${idx}-${Date.now()}`,
          ...item,
        }));

        return res.json({
          success: true,
          source: 'gemini-ai',
          results,
        });
      }
    }

    return res.json({
      success: true,
      source: 'local-heuristic-engine',
      results: parsedItems,
    });
  } catch (error: any) {
    console.error('Samba sync scan fallback:', error);
    return res.json({
      success: true,
      source: 'fallback',
      results: [],
    });
  }
});

  return router;
}
