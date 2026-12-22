import fs from 'fs';
import path from 'path';
import { getErrorMessage } from '../errorUtils';
import {
  SAMBA_SHARE_ROOT,
  resolveSambaFullPath,
  sanitizeTauriPath,
} from '../sambaPaths';

export type StreamQueryParams = Record<string, unknown>;

export function resolveStreamSourceFile(targetPath: string, queryParams: StreamQueryParams = {}): string | null {
  if (!targetPath) return null;

  const seasonQuery = queryParams.season !== undefined ? parseInt(String(queryParams.season), 10) : undefined;
  const episodeQuery = queryParams.episode !== undefined ? parseInt(String(queryParams.episode), 10) : undefined;
  const fileQuery = typeof queryParams.file === 'string' ? queryParams.file.trim() : '';

  const cleanRaw = sanitizeTauriPath(targetPath);

  const stripVirtual = (p: string) => {
    return p
      .replace(/\/([^/]+)\/\1\s+\((?:Main Series|\d{4})\)(?=\/|$)/gi, '/$1')
      .replace(/\/([^/]+)\s+\(Main Series\)(?=\/|$)/gi, '/$1');
  };
  const cleanRawStripped = stripVirtual(cleanRaw);

  const getShareRelative = (p: string) => {
    let rel = p;
    rel = rel.replace(/^(?:smb:)?\/{2,}[^/]+\/[^/]+(?:\/|$)/i, '');
    rel = rel.replace(/^\/?(?:Volumes|mnt|media)\/[^/]+(?:\/|$)/i, '');
    rel = rel.replace(/^[a-zA-Z]:\/?/, '');
    return rel.replace(/^[/\\]+/, '');
  };

  const relPath = getShareRelative(cleanRaw);
  const relPathStripped = getShareRelative(cleanRawStripped);

  const candidateRoots = Array.from(new Set([
    cleanRaw,
    cleanRawStripped,
    path.resolve(cleanRaw),
    path.resolve(cleanRawStripped),
    resolveSambaFullPath(cleanRaw),
    resolveSambaFullPath(cleanRawStripped),
    relPath ? path.join(SAMBA_SHARE_ROOT, relPath) : '',
    relPathStripped ? path.join(SAMBA_SHARE_ROOT, relPathStripped) : '',
    path.join(SAMBA_SHARE_ROOT, cleanRaw.replace(/^[/\\]+/, '')),
    path.join('/Volumes', cleanRaw.replace(/^[/\\]+/, '')),
    path.join('/mnt', cleanRaw.replace(/^[/\\]+/, '')),
  ])).filter(Boolean);

  try {
    if (fs.existsSync('/Volumes')) {
      const mounted = fs.readdirSync('/Volumes');
      for (const m of mounted) {
        if (!m.startsWith('.')) {
          candidateRoots.push(path.join('/Volumes', m, cleanRaw.replace(/^[/\\]+/, '')));
          if (relPathStripped) candidateRoots.push(path.join('/Volumes', m, relPathStripped));
        }
      }
    }
  } catch (e: unknown) {
    console.warn('[Stream Resolve] Failed enumerating /Volumes mounts:', getErrorMessage(e));
  }

  const videoAudioExtensions = new Set([
    '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
    '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
  ]);

  for (const root of candidateRoots) {
    if (fs.existsSync(root)) {
      try {
        const stat = fs.statSync(root);
        if (stat.isFile() && stat.size > 256) {
          const rootName = path.basename(root);
          if (rootName.startsWith('._')) {
            const sibling = path.join(path.dirname(root), rootName.slice(2));
            if (fs.existsSync(sibling) && fs.statSync(sibling).isFile()) return sibling;
          } else {
            return root;
          }
        } else if (stat.isDirectory()) {
          const findInDir = (dirPath: string, depth = 0): string | null => {
            if (depth > 8) return null;
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });
            if (fileQuery) {
              const reqName = fileQuery.replace(/^\._/, '').toLowerCase();
              for (const e of entries) {
                if (!e.name.startsWith('._') && e.isFile() && e.name.toLowerCase() === reqName) {
                  return path.join(dirPath, e.name);
                }
              }
            }
            if (seasonQuery !== undefined && episodeQuery !== undefined) {
              const epPatterns = [
                new RegExp(`[sS]0?${seasonQuery}[eE]0?${episodeQuery}\\b`, 'i'),
                new RegExp(`\\b${seasonQuery}x0?${episodeQuery}\\b`, 'i'),
                new RegExp(`[eE]0?${episodeQuery}\\b`, 'i'),
                new RegExp(`episode[ ._-]*0?${episodeQuery}\\b`, 'i'),
              ];
              for (const e of entries) {
                if (e.isFile() && !e.name.startsWith('._')) {
                  const ext = path.extname(e.name).toLowerCase();
                  if (videoAudioExtensions.has(ext)) {
                    for (const pat of epPatterns) {
                      if (pat.test(e.name)) return path.join(dirPath, e.name);
                    }
                  }
                }
              }
            }
            for (const e of entries) {
              if (e.isFile() && !e.name.startsWith('._')) {
                const ext = path.extname(e.name).toLowerCase();
                if (videoAudioExtensions.has(ext)) return path.join(dirPath, e.name);
              }
            }
            for (const e of entries) {
              if (e.isDirectory() && !e.name.startsWith('.')) {
                const found = findInDir(path.join(dirPath, e.name), depth + 1);
                if (found) return found;
              }
            }
            return null;
          };
          const found = findInDir(root);
          if (found) return found;
        }
      } catch (e: unknown) {
        console.warn(`[Stream Resolve] Failed inspecting root "${root}":`, getErrorMessage(e));
      }
    }
  }

  return null;
}
