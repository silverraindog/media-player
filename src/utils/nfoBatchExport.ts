import JSZip from 'jszip';
import type { MediaMetadata } from '../types';
import { generateMetadataFile } from './nfoGenerator';

export function sanitizeArchiveEntryName(name: string): string {
  const cleaned = (name || 'media')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'media';
}

export function buildNfoEntryPath(media: MediaMetadata): string {
  const typeFolder = media.type === 'series' ? 'TV Shows' : media.type === 'album' ? 'Music' : 'Movies';
  const yearSuffix = media.year ? ` (${media.year})` : '';
  const folderName = sanitizeArchiveEntryName(`${media.title}${yearSuffix}`);
  const filename =
    media.type === 'series' ? 'tvshow.nfo' : media.type === 'album' ? 'album.nfo' : 'movie.nfo';
  return `${typeFolder}/${folderName}/${filename}`;
}

export async function buildNfoBatchZipBlob(
  items: MediaMetadata[],
  customOverrides?: Record<string, string>
): Promise<{ blob: Blob; fileCount: number }> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  let fileCount = 0;

  for (const item of items) {
    if (!item || !item.title) continue;
    let entryPath = buildNfoEntryPath(item);
    if (usedPaths.has(entryPath)) {
      const extIdx = entryPath.lastIndexOf('.');
      const suffix = `-${sanitizeArchiveEntryName(item.id).slice(0, 10)}`;
      entryPath = extIdx > 0 ? `${entryPath.slice(0, extIdx)}${suffix}${entryPath.slice(extIdx)}` : `${entryPath}${suffix}`;
    }
    usedPaths.add(entryPath);

    const xml = customOverrides?.[item.id] ?? generateMetadataFile(item);
    zip.file(entryPath, xml);
    fileCount++;
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  return { blob, fileCount };
}
