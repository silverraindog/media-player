import fs from 'fs';
import path from 'path';
import {
  decodeDataImageUrl,
  fetchValidatedExternalImage,
  MAX_IMAGE_PROXY_BYTES,
} from './routes/mediaArtRoutes';

// Designated root directory for the local/mounted Samba share
export const SAMBA_SHARE_ROOT =
  (process.env.SAMBA_SHARE_PATH || process.env.SAMBA_SHARE_ROOT || '').trim() ||
  path.join(process.cwd(), 'samba_share');

export const DEFAULT_ALLOWED_MOUNT_ROOTS = ['/Volumes', '/mnt', '/media'] as const;

export const MEDIA_PLAYBACK_EXTENSIONS = new Set([
  '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
  '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
]);

export class SambaPathAccessError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number = 403) {
    super(message);
    this.name = 'SambaPathAccessError';
    this.statusCode = statusCode;
  }
}

export function isSampleLibraryGeneratorEnabled(): boolean {
  return String(process.env.ENABLE_SAMPLE_LIBRARY_GENERATOR || '').trim().toLowerCase() === 'true';
}

export interface AllowedPathOptions {
  rejectDotfiles?: boolean;
  extraRoots?: string[];
}

/**
 * Resolve a filesystem path to its canonical form, walking up to the nearest
 * existing ancestor when the leaf does not yet exist so symlink escapes are
 * caught for both reads and writes/renames.
 */
export function canonicalizePathForAccessCheck(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    const tail: string[] = [];
    let current = resolved;
    while (true) {
      const parent = path.dirname(current);
      if (parent === current) {
        return resolved;
      }
      tail.unshift(path.basename(current));
      current = parent;
      try {
        const realAncestor = fs.realpathSync(current);
        return path.join(realAncestor, ...tail);
      } catch {
        // Keep walking upward until an existing ancestor is found.
      }
    }
  }
}

/**
 * Return the canonical list of allowed filesystem roots for Samba/media access:
 * SAMBA_SHARE_ROOT, /Volumes, /mnt, /media, plus SAMBA_ALLOWED_ROOTS (comma- or
 * path.delimiter-separated).
 */
export function getAllowedSambaRoots(extraRoots: string[] = []): string[] {
  const configuredEnv = String(process.env.SAMBA_ALLOWED_ROOTS || '').trim();
  const envRoots = configuredEnv
    ? configuredEnv
        .split(new RegExp(`[,${path.delimiter === ';' ? ';' : ':'}]`))
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];

  const rawRoots = [
    SAMBA_SHARE_ROOT,
    ...DEFAULT_ALLOWED_MOUNT_ROOTS,
    ...envRoots,
    ...extraRoots.map((entry) => String(entry || '').trim()).filter(Boolean),
  ];

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const root of rawRoots) {
    if (!root || root.includes('\0')) continue;
    const abs = path.resolve(root);
    // Never allow '/' or a drive root directly as an open allowlist root.
    if (abs === path.parse(abs).root) continue;
    const canonical = canonicalizePathForAccessCheck(abs);
    if (canonical === path.parse(canonical).root) continue;
    const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical;
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(canonical);
    }
  }
  return normalized;
}

export function isPathWithinRoot(canonicalCandidate: string, canonicalRoot: string): boolean {
  const cmpCandidate = process.platform === 'win32' ? canonicalCandidate.toLowerCase() : canonicalCandidate;
  const cmpRoot = process.platform === 'win32' ? canonicalRoot.toLowerCase() : canonicalRoot;
  if (cmpCandidate === cmpRoot) return true;
  const prefix = cmpRoot.endsWith(path.sep) ? cmpRoot : `${cmpRoot}${path.sep}`;
  return cmpCandidate.startsWith(prefix);
}

export function hasHiddenSegmentBelowRoot(canonicalPath: string, canonicalRoot: string): boolean {
  const rel = path.relative(canonicalRoot, canonicalPath);
  if (!rel || rel === '.') return false;
  return rel.split(/[\\/]+/).some((seg) => seg.length > 0 && seg.startsWith('.'));
}

export function containsUnsafeTraversal(rawInput: string): boolean {
  if (!rawInput) return false;
  if (rawInput.includes('\0')) return true;
  return /(?:^|[/\\])\.\.(?:$|[/\\])/.test(rawInput);
}

export function findMatchingAllowedRoot(
  candidate: string,
  options: AllowedPathOptions = {}
): { canonicalPath: string; matchedRoot: string } | null {
  if (!candidate || typeof candidate !== 'string' || candidate.includes('\0')) return null;
  const canonicalPath = canonicalizePathForAccessCheck(candidate);
  const roots = getAllowedSambaRoots(options.extraRoots);
  // Prefer the most specific matching root so dotfiles are evaluated relative to it.
  const sortedRoots = [...roots].sort((a, b) => b.length - a.length);
  for (const root of sortedRoots) {
    if (isPathWithinRoot(canonicalPath, root)) {
      if (options.rejectDotfiles && hasHiddenSegmentBelowRoot(canonicalPath, root)) {
        return null;
      }
      return { canonicalPath, matchedRoot: root };
    }
  }
  return null;
}

export function isAllowedSambaPath(candidate: string, options: AllowedPathOptions = {}): boolean {
  return findMatchingAllowedRoot(candidate, options) !== null;
}

export function assertAllowedSambaPath(candidate: string, options: AllowedPathOptions = {}): string {
  if (!candidate || typeof candidate !== 'string' || candidate.includes('\0')) {
    throw new SambaPathAccessError('Invalid media path.', 400);
  }
  const canonicalPath = canonicalizePathForAccessCheck(candidate);
  const roots = getAllowedSambaRoots(options.extraRoots);
  const sortedRoots = [...roots].sort((a, b) => b.length - a.length);
  for (const root of sortedRoots) {
    if (isPathWithinRoot(canonicalPath, root)) {
      if (options.rejectDotfiles && hasHiddenSegmentBelowRoot(canonicalPath, root)) {
        throw new SambaPathAccessError('Access to hidden dotfiles is not allowed.', 403);
      }
      return canonicalPath;
    }
  }
  throw new SambaPathAccessError(
    'Access denied: path is outside allowed media roots (configured Samba share, /Volumes, /mnt, /media, or SAMBA_ALLOWED_ROOTS).',
    403
  );
}

const BLOCKED_HOST_SYSTEM_PREFIXES = [
  '/etc', '/proc', '/sys', '/dev', '/root', '/var', '/usr', '/bin', '/sbin',
  '/lib', '/lib64', '/boot', '/tmp', '/private', '/System', '/Library',
  '/Applications', '/Users', '/home', '/opt', '/srv', '/run',
];

function isExplicitDisallowedHostPath(cleanRaw: string): boolean {
  if (!path.isAbsolute(cleanRaw) || cleanRaw.startsWith('//')) return false;
  const normalized = path.posix.normalize(cleanRaw.replace(/\\/g, '/'));
  // If the path explicitly sits inside an allowed root (e.g. /Volumes/..., SAMBA_SHARE_ROOT,
  // or a custom SAMBA_ALLOWED_ROOTS entry under /home), allow it.
  if (findMatchingAllowedRoot(normalized, { rejectDotfiles: false })) {
    return false;
  }
  const cwd = path.resolve(process.cwd()).replace(/\\/g, '/');
  if (cwd !== '/' && (normalized === cwd || normalized.startsWith(`${cwd}/`))) {
    return true;
  }
  for (const prefix of BLOCKED_HOST_SYSTEM_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return true;
    }
  }
  return false;
}

export function ensureSambaShareRootFolders(): void {
  try {
    if (!fs.existsSync(SAMBA_SHARE_ROOT)) {
      fs.mkdirSync(SAMBA_SHARE_ROOT, { recursive: true });
    }
    ['Movies', 'Series', 'TV Shows', 'Music', 'Audio books', 'Books', 'Documentaries', 'Anime', 'Franchises'].forEach(
      (folder) => {
        const p = path.join(SAMBA_SHARE_ROOT, folder);
        if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
      }
    );
  } catch (e) {
    console.warn('Failed to initialize SAMBA_SHARE_ROOT:', e);
  }
}

export const stripVirtualFranchiseSuffix = (p: string): string => {
  return p
    .replace(/\/([^/]+)\/\1(?:\s*\([^)]*\))?$/i, '/$1')
    .replace(/\/([^/]+)\s*\((?:Main Series|Original Series|\d{4})\)$/i, '/$1');
};

export const stripVirtualStreamFranchiseSegment = (p: string): string => {
  return p
    .replace(/\/([^/]+)\/\1\s+\((?:Main Series|\d{4})\)(?=\/|$)/gi, '/$1')
    .replace(/\/([^/]+)\s+\(Main Series\)(?=\/|$)/gi, '/$1');
};

export function getShareRelativePath(p: string): string {
  let rel = String(p || '');
  rel = rel.replace(/^(?:smb:)?\/{2,}[^/]+\/[^/]+(?:\/|$)/i, '');
  rel = rel.replace(/^\/?(?:Volumes|mnt|media)\/[^/]+(?:\/|$)/i, '');
  rel = rel.replace(/^[a-zA-Z]:\/?/, '');
  return rel.replace(/^[/\\]+/, '');
}

/**
 * Path and filename sanitization helper for Samba (SMB/CIFS) operations.
 * Removes or transforms illegal characters like colons, quotes, asterisks, pipes, and control characters.
 */
export function sanitizeSambaSegment(name: string): string {
  if (!name) return '';
  let cleaned = name
    .trim()
    .replace(/:/g, ' - ')
    .replace(/[\\/|]/g, '-')
    .replace(/[<>"?*]/g, '')
    .replace(/[\x00-\x1F\x7F]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/-{2,}/g, '-')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim();

  // Balance unclosed parenthesis e.g. "Stranger Things (2016" -> "Stranger Things (2016)"
  const openParen = (cleaned.match(/\(/g) || []).length;
  const closeParen = (cleaned.match(/\)/g) || []).length;
  if (openParen > closeParen) {
    cleaned = cleaned + ')'.repeat(openParen - closeParen);
  }

  const openBracket = (cleaned.match(/\[/g) || []).length;
  const closeBracket = (cleaned.match(/\]/g) || []).length;
  if (openBracket > closeBracket) {
    cleaned = cleaned + ']'.repeat(openBracket - closeBracket);
  }

  return cleaned;
}

export function sanitizeTauriPath(rawPath: string): string {
  if (!rawPath) return '';
  let str = String(rawPath).trim();

  // 1. Strip protocol prefixes (tauri://, asset://, file://, http(s)://asset.localhost, http(s)://tauri.localhost)
  str = str.replace(
    /^(?:https?:\/\/(?:asset|tauri)\.localhost(?:\/|$)|\b(?:asset|tauri):\/\/(?:localhost\/?)?|\bfile:\/\/{1,3})/i,
    ''
  );

  // 2. Decode URL percent-encoding (e.g. %2F -> /)
  try {
    if (str.includes('%')) {
      str = decodeURIComponent(str);
    }
  } catch (err) {
    console.warn('[sambaPaths] URI decode failed while normalizing path:', err instanceof Error ? err.message : err);
  }

  // 3. Normalize backslashes to forward slashes
  str = str.replace(/\\/g, '/');

  // 4. Handle Windows drive letter prefixed with leading slash e.g. /C:/Users -> C:/Users
  if (/^\/[a-zA-Z]:\//.test(str)) {
    str = str.slice(1);
  }

  // 5. Safely preserve absolute filesystem paths missing a leading slash
  if (/^(?:Volumes|mnt|Users|home|private|tmp|var|media|opt|usr|App|app)\//i.test(str)) {
    str = '/' + str;
  }

  return str;
}

export function sanitizeSambaPath(rawPath: string): string {
  if (!rawPath) return '';
  let normalized = rawPath.replace(/\\/g, '/').trim();

  // Only strip true UNC / smb:// host & share prefixes
  const uncMatch = normalized.match(/^(?:smb:\/\/|\/\/)([^\/]+)\/([^\/]+)(?:\/(.*))?$/i);
  if (uncMatch) {
    normalized = uncMatch[3] || '';
  }

  // Strip leading /Volumes/<share>/ or /mnt/<share>/ or /media/<share>/
  normalized = normalized.replace(/^\/?(?:Volumes|mnt|media)\/[^\/]+\/?/i, '');
  normalized = normalized.replace(/^[a-zA-Z]:\/?/, '');

  const segments = normalized.split('/').filter(Boolean);
  return segments.map(sanitizeSambaSegment).filter(Boolean).join('/');
}

export function resolveSambaFullPath(rawPath: string, customMountPath?: string): string {
  let targetMount = customMountPath ? customMountPath.trim().replace(/\\/g, '/').replace(/\/+$/, '') : '';
  const cleanRawInput = rawPath ? rawPath.trim().replace(/\\/g, '/').replace(/\/+$/, '') : '';

  // If customMountPath is a network URI like //192.168.1.25/media or smb://...
  if (targetMount.startsWith('//') || targetMount.toLowerCase().startsWith('smb://')) {
    const parts = targetMount
      .replace(/^smb:\/\//i, '')
      .replace(/^[\\\/]+/, '')
      .split(/[\/\\]+/)
      .filter(Boolean);
    const shareName = sanitizeSambaSegment(parts.length >= 2 ? parts[1] : parts[0] || 'media') || 'media';
    const subFromMount = parts.length > 2 ? sanitizeSambaPath(parts.slice(2).join('/')) : '';
    const volCandidate = path.join('/Volumes', shareName);
    const mntCandidate = path.join('/mnt', shareName);
    const mediaCandidate = path.join('/media', shareName);

    if (fs.existsSync(volCandidate)) {
      targetMount = subFromMount ? path.join(volCandidate, subFromMount) : volCandidate;
    } else if (fs.existsSync(mntCandidate)) {
      targetMount = subFromMount ? path.join(mntCandidate, subFromMount) : mntCandidate;
    } else if (fs.existsSync(mediaCandidate)) {
      targetMount = subFromMount ? path.join(mediaCandidate, subFromMount) : mediaCandidate;
    } else {
      targetMount = subFromMount ? path.join(SAMBA_SHARE_ROOT, subFromMount) : SAMBA_SHARE_ROOT;
    }
  } else if (targetMount) {
    targetMount = path.resolve(targetMount);
  }

  if (targetMount) {
    if (!cleanRawInput) return targetMount;

    if (cleanRawInput === targetMount || cleanRawInput.toLowerCase() === targetMount.toLowerCase()) {
      return targetMount;
    }
    if (cleanRawInput.startsWith(`${targetMount}/`)) {
      const remainder = cleanRawInput.slice(targetMount.length + 1);
      const cleanRem = sanitizeSambaPath(remainder);
      return cleanRem ? path.join(targetMount, cleanRem) : targetMount;
    }
    if (path.isAbsolute(cleanRawInput) && !cleanRawInput.startsWith('//')) {
      const normalizedRaw = path.resolve(cleanRawInput);
      const mountStripped = sanitizeSambaPath(targetMount);
      const rawStripped = sanitizeSambaPath(normalizedRaw);
      if (rawStripped === mountStripped) {
        return targetMount;
      }
      if (mountStripped && rawStripped.startsWith(`${mountStripped}/`)) {
        const subOnly = rawStripped.slice(mountStripped.length + 1);
        return subOnly ? path.join(targetMount, subOnly) : targetMount;
      }
      return normalizedRaw;
    }

    const cleanSub = sanitizeSambaPath(cleanRawInput);
    if (!cleanSub) return targetMount;
    return path.join(targetMount, cleanSub);
  }

  if (cleanRawInput) {
    if (cleanRawInput.startsWith('//') || cleanRawInput.toLowerCase().startsWith('smb://')) {
      const sanitized = sanitizeSambaPath(cleanRawInput);
      return sanitized ? path.join(SAMBA_SHARE_ROOT, sanitized) : SAMBA_SHARE_ROOT;
    }
    if (path.isAbsolute(cleanRawInput) && !cleanRawInput.startsWith('//')) {
      return path.resolve(cleanRawInput);
    }
    const absVolumesPath = cleanRawInput.startsWith('/') ? cleanRawInput : `/${cleanRawInput}`;
    if (absVolumesPath.startsWith('/Volumes/') && fs.existsSync(path.resolve(absVolumesPath))) {
      return path.resolve(absVolumesPath);
    }
    return path.join(SAMBA_SHARE_ROOT, sanitizeSambaPath(cleanRawInput));
  }

  return SAMBA_SHARE_ROOT;
}

export interface ResolveMediaCandidatesResult {
  cleanRaw: string;
  candidates: string[];
  hadDisallowedInput: boolean;
}

/**
 * Build candidate filesystem paths for a user-supplied media path, strictly
 * restricted to allowed roots and excluding dotfiles and symlink escapes.
 */
export function buildAllowedMediaCandidates(
  rawPath: string,
  options: { rejectDotfiles?: boolean } = {}
): ResolveMediaCandidatesResult {
  const rejectDotfiles = options.rejectDotfiles !== false;
  const cleanRaw = sanitizeTauriPath(rawPath);
  if (!cleanRaw || containsUnsafeTraversal(rawPath) || containsUnsafeTraversal(cleanRaw)) {
    return { cleanRaw, candidates: [], hadDisallowedInput: Boolean(rawPath) };
  }

  // Reject explicit references to dotfiles (other than macOS AppleDouble ._ sibling lookup handled below).
  const rawSegments = cleanRaw.replace(/^\/+/, '').split('/').filter(Boolean);
  const directMatchWithoutDotCheck = path.isAbsolute(cleanRaw)
    ? findMatchingAllowedRoot(cleanRaw, { rejectDotfiles: false })
    : null;
  if (directMatchWithoutDotCheck) {
    if (
      rejectDotfiles &&
      hasHiddenSegmentBelowRoot(directMatchWithoutDotCheck.canonicalPath, directMatchWithoutDotCheck.matchedRoot)
    ) {
      return { cleanRaw, candidates: [], hadDisallowedInput: true };
    }
  } else if (isExplicitDisallowedHostPath(cleanRaw)) {
    return { cleanRaw, candidates: [], hadDisallowedInput: true };
  } else if (
    rejectDotfiles &&
    rawSegments.some((seg) => seg.startsWith('.') && !seg.startsWith('._'))
  ) {
    return { cleanRaw, candidates: [], hadDisallowedInput: true };
  }

  const cleanRawStripped = stripVirtualStreamFranchiseSegment(cleanRaw);
  const relPath = getShareRelativePath(cleanRaw);
  const relPathStripped = getShareRelativePath(cleanRawStripped);
  const trimLeading = (p: string) => p.replace(/^[/\\]+/, '');

  const rawCandidates = new Set<string>();
  const addIfNonEmpty = (p: string) => {
    if (p && !p.includes('\0')) rawCandidates.add(p);
  };

  if (path.isAbsolute(cleanRaw) && !cleanRaw.startsWith('//')) {
    addIfNonEmpty(path.resolve(cleanRaw));
    addIfNonEmpty(path.resolve(cleanRawStripped));
  }
  addIfNonEmpty(resolveSambaFullPath(cleanRaw));
  addIfNonEmpty(resolveSambaFullPath(cleanRawStripped));
  if (relPath) addIfNonEmpty(path.join(SAMBA_SHARE_ROOT, relPath));
  if (relPathStripped) addIfNonEmpty(path.join(SAMBA_SHARE_ROOT, relPathStripped));
  addIfNonEmpty(path.join(SAMBA_SHARE_ROOT, trimLeading(cleanRaw)));
  addIfNonEmpty(path.join('/Volumes', trimLeading(cleanRaw)));
  addIfNonEmpty(path.join('/mnt', trimLeading(cleanRaw)));
  addIfNonEmpty(path.join('/media', trimLeading(cleanRaw)));

  for (const baseMount of ['/Volumes', '/mnt', '/media']) {
    try {
      if (fs.existsSync(baseMount)) {
        const mounted = fs.readdirSync(baseMount);
        for (const m of mounted) {
          if (!m.startsWith('.')) {
            addIfNonEmpty(path.join(baseMount, m, trimLeading(cleanRaw)));
            if (relPathStripped) addIfNonEmpty(path.join(baseMount, m, relPathStripped));
          }
        }
      }
    } catch (err) {
      console.warn('[sambaPaths] Failed inspecting candidate mount directory:', err instanceof Error ? err.message : err);
    }
  }

  const allowedCandidates: string[] = [];
  const seen = new Set<string>();
  let symlinkEscapedOrDotfile = false;

  for (const cand of rawCandidates) {
    const allowed = findMatchingAllowedRoot(cand, { rejectDotfiles });
    if (allowed) {
      if (!seen.has(allowed.canonicalPath)) {
        seen.add(allowed.canonicalPath);
        allowedCandidates.push(allowed.canonicalPath);
      }
    } else if (fs.existsSync(cand) || isSymlink(cand)) {
      symlinkEscapedOrDotfile = true;
    }
  }

  return {
    cleanRaw,
    candidates: allowedCandidates,
    hadDisallowedInput: symlinkEscapedOrDotfile && allowedCandidates.length === 0,
  };
}

function isSymlink(p: string): boolean {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

export interface ResolveAllowedMediaFileOptions {
  fileQuery?: string;
  season?: number;
  episode?: number;
  minFileBytes?: number;
  allowDirectorySearch?: boolean;
  maxDepth?: number;
}

export interface ResolveAllowedMediaFileResult {
  filePath: string | null;
  candidates: string[];
  hadDisallowedInput: boolean;
}

/**
 * Resolve a playable media file inside allowed roots. Handles direct files,
 * AppleDouble ._ sibling resolution, and bounded directory lookup by filename
 * or season/episode while blocking dotfiles, symlink escapes, and loops.
 */
export function resolveAllowedMediaFile(
  rawPath: string,
  options: ResolveAllowedMediaFileOptions = {}
): ResolveAllowedMediaFileResult {
  const { candidates, hadDisallowedInput } = buildAllowedMediaCandidates(rawPath, { rejectDotfiles: true });
  if (hadDisallowedInput) {
    return { filePath: null, candidates: [], hadDisallowedInput: true };
  }

  const minFileBytes = options.minFileBytes ?? 0;
  const allowDirectorySearch = options.allowDirectorySearch !== false;
  const maxDepth = options.maxDepth ?? 10;
  const fileQuery = (options.fileQuery || '').trim();
  const season = Number.isFinite(options.season) ? options.season : undefined;
  const episode = Number.isFinite(options.episode) ? options.episode : undefined;
  let sawDisallowedMatch = false;

  const acceptFile = (fileCandidate: string): string | null => {
    const allowed = findMatchingAllowedRoot(fileCandidate, { rejectDotfiles: true });
    if (!allowed) {
      sawDisallowedMatch = true;
      return null;
    }
    try {
      const stat = fs.statSync(allowed.canonicalPath);
      if (stat.isFile() && stat.size > minFileBytes) {
        return allowed.canonicalPath;
      }
    } catch (err) {
      console.warn('[sambaPaths] Failed resolving allowed canonical path:', err instanceof Error ? err.message : err);
    }
    return null;
  };

  // 1. Direct file check across allowed candidate roots
  for (const root of candidates) {
    if (!fs.existsSync(root)) continue;
    try {
      const stat = fs.statSync(root);
      if (stat.isFile()) {
        const rootName = path.basename(root);
        if (rootName.startsWith('._')) {
          const sibling = path.join(path.dirname(root), rootName.slice(2));
          const accepted = acceptFile(sibling);
          if (accepted) return { filePath: accepted, candidates, hadDisallowedInput: false };
        } else {
          const accepted = acceptFile(root);
          if (accepted) return { filePath: accepted, candidates, hadDisallowedInput: false };
        }
      }
    } catch (err) {
      console.warn('[sambaPaths] Failed checking candidate path entry:', err instanceof Error ? err.message : err);
    }
  }

  // 2. Bounded directory lookup if requested
  if (allowDirectorySearch) {
    const visitedDirs = new Set<string>();
    const findInDir = (dirPath: string, depth: number): string | null => {
      if (depth > maxDepth) return null;
      const allowedDir = findMatchingAllowedRoot(dirPath, { rejectDotfiles: true });
      if (!allowedDir || visitedDirs.has(allowedDir.canonicalPath)) return null;
      visitedDirs.add(allowedDir.canonicalPath);

      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(allowedDir.canonicalPath, { withFileTypes: true });
      } catch {
        return null;
      }

      if (fileQuery) {
        const reqName = path.basename(fileQuery).replace(/^\._/, '').toLowerCase();
        for (const entry of entries) {
          if (!entry.name.startsWith('.') && entry.isFile() && entry.name.toLowerCase() === reqName) {
            const accepted = acceptFile(path.join(allowedDir.canonicalPath, entry.name));
            if (accepted) return accepted;
          }
        }
      }

      if (season !== undefined && episode !== undefined) {
        const sPad = String(season).padStart(2, '0');
        const epPatterns = [
          new RegExp(`[sS]0?${season}[eE]0?${episode}\\b`, 'i'),
          new RegExp(`\\b${season}x0?${episode}\\b`, 'i'),
          new RegExp(`[eE]0?${episode}\\b`, 'i'),
          new RegExp(`episode[ ._-]*0?${episode}\\b`, 'i'),
          new RegExp(`ep[ ._-]*0?${episode}\\b`, 'i'),
        ];
        for (const entry of entries) {
          if (!entry.name.startsWith('.') && entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase();
            if (MEDIA_PLAYBACK_EXTENSIONS.has(ext) && epPatterns.some((pat) => pat.test(entry.name))) {
              const accepted = acceptFile(path.join(allowedDir.canonicalPath, entry.name));
              if (accepted) return accepted;
            }
          }
        }
        for (const entry of entries) {
          if (!entry.name.startsWith('.') && entry.isDirectory()) {
            const lower = entry.name.toLowerCase();
            if (
              lower.includes(`season ${season}`) ||
              lower.includes(`season ${sPad}`) ||
              lower.includes(`season${season}`) ||
              lower.includes(`season${sPad}`) ||
              lower === `s${season}` ||
              lower === `s${sPad}`
            ) {
              const found = findInDir(path.join(allowedDir.canonicalPath, entry.name), depth + 1);
              if (found) return found;
            }
          }
        }
      }

      for (const entry of entries) {
        if (!entry.name.startsWith('.') && entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (MEDIA_PLAYBACK_EXTENSIONS.has(ext)) {
            const accepted = acceptFile(path.join(allowedDir.canonicalPath, entry.name));
            if (accepted) return accepted;
          }
        }
      }

      for (const entry of entries) {
        if (!entry.name.startsWith('.') && entry.isDirectory()) {
          const found = findInDir(path.join(allowedDir.canonicalPath, entry.name), depth + 1);
          if (found) return found;
        }
      }
      return null;
    };

    for (const root of candidates) {
      if (!fs.existsSync(root)) continue;
      try {
        if (fs.statSync(root).isDirectory()) {
          const found = findInDir(root, 0);
          if (found) return { filePath: found, candidates, hadDisallowedInput: false };
        }
      } catch (err) {
        console.warn('[sambaPaths] Failed resolving fallback media path:', err instanceof Error ? err.message : err);
      }
    }
  }

  return { filePath: null, candidates, hadDisallowedInput: sawDisallowedMatch };
}

/**
 * Helper to download an image from a validated external URL or decode a Base64 Data URI into a Buffer.
 * Enforces the same URL, DNS, redirect, timeout, and 20 MB size limits as the image proxy endpoint.
 */
export async function getImageBufferFromUrl(imageUrl: string): Promise<Buffer | null> {
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  if (!trimmed) return null;

  if (trimmed.startsWith('data:image/')) {
    const decoded = decodeDataImageUrl(trimmed);
    return 'error' in decoded ? null : decoded.buffer;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  timer.unref();

  try {
    const response = await fetchValidatedExternalImage(
      trimmed,
      {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'image/*,*/*;q=0.8',
        Referer: '',
      },
      controller.signal
    );
    if (!response.ok) {
      response.body?.cancel().catch((cancelErr) => {
        console.warn('[sambaPaths] Failed cancelling error response body:', cancelErr);
      });
      console.warn(`Failed fetching image from ${trimmed}: ${response.statusText}`);
      return null;
    }
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > MAX_IMAGE_PROXY_BYTES) {
      controller.abort();
      console.warn(`Image exceeds maximum allowed size (20 MB): ${trimmed}`);
      return null;
    }
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_IMAGE_PROXY_BYTES) {
      console.warn(`Image exceeds maximum allowed size (20 MB): ${trimmed}`);
      return null;
    }
    return Buffer.from(arrayBuffer);
  } catch (err: any) {
    console.warn(`Blocked or failed image download for ${trimmed}:`, err?.message || err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
