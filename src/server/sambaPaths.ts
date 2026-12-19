import fs from 'fs';
import path from 'path';
import {
  decodeDataImageUrl,
  fetchValidatedExternalImage,
  MAX_IMAGE_PROXY_BYTES,
} from './routes/mediaArtRoutes';

// Designated root directory for the local/mounted Samba share
export const SAMBA_SHARE_ROOT = process.env.SAMBA_SHARE_PATH || path.join(process.cwd(), 'samba_share');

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
  } catch {}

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
    const shareName = parts.length >= 2 ? parts[1] : parts[0] || 'media';
    const subFromMount = parts.length > 2 ? parts.slice(2).join('/') : '';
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
      const mountStripped = sanitizeSambaPath(targetMount);
      const rawStripped = sanitizeSambaPath(cleanRawInput);
      if (rawStripped === mountStripped) {
        return targetMount;
      }
      if (mountStripped && rawStripped.startsWith(`${mountStripped}/`)) {
        const subOnly = rawStripped.slice(mountStripped.length + 1);
        return subOnly ? path.join(targetMount, subOnly) : targetMount;
      }
      if (fs.existsSync(cleanRawInput)) {
        return cleanRawInput;
      }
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
      return cleanRawInput;
    }
    const absVolumesPath = cleanRawInput.startsWith('/') ? cleanRawInput : `/${cleanRawInput}`;
    if (absVolumesPath.startsWith('/Volumes/') && fs.existsSync(absVolumesPath)) {
      return absVolumesPath;
    }
    return path.join(SAMBA_SHARE_ROOT, sanitizeSambaPath(cleanRawInput));
  }

  return SAMBA_SHARE_ROOT;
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
      response.body?.cancel().catch(() => {});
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
