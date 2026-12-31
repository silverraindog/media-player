import { generateId } from './idGenerator';
import {
  MediaCollection,
  MediaMetadata,
  MediaType,
  SambaConfig,
  SambaShareNode,
  SyncProgressState,
  TranscodeConfig,
} from '../types';
import { extractCollectionFromPath } from './collections';
import { parsedFileToMediaMetadata } from './mediaExtractor';
import { mediaScannerWorkerPool } from '../workers/mediaScannerWorkerPool';

export const DEFAULT_SAMBA_CONFIG: SambaConfig = {
  enabled: false,
  hostPath: '/Volumes/media',
  server: '192.168.1.150',
  share: 'media',
  port: 445,
  workgroup: 'WORKGROUP',
  username: 'guest',
  password: '',
  isGuest: true,
  targetPlatform: 'all',
  baseMountPath: '/Volumes/media',
  mountPath: '/Volumes/media',
  customMountPaths: [],
  depthLimit: 30,
};

export const DEFAULT_TRANSCODE_CONFIG: TranscodeConfig = {
  codec: 'h264',
  resolution: '1080p',
  maxCacheSizeGb: 20,
  hwAccel: {
    enabled: true,
    nvenc: false,
    videotoolbox: true,
    vaapi: false,
    h264: true,
    hevc: true,
    av1: false,
  },
  presets: [
    {
      id: 'preset-balanced-1080p',
      name: 'Balanced 1080p Stream',
      resolution: '1080p',
      bitrate: '8 Mbps',
      hwAccelType: 'videotoolbox',
    },
    {
      id: 'preset-direct-4k',
      name: 'Direct / High Bitrate 4K',
      resolution: '4k',
      bitrate: '25 Mbps',
      hwAccelType: 'none',
    },
  ],
  activePresetId: 'preset-balanced-1080p',
};

export const INITIAL_SYNC_PROGRESS: SyncProgressState = {
  isActive: false,
  phase: 'idle',
  currentStep: 0,
  totalSteps: 0,
  currentPath: '',
  processedCount: 0,
  totalCount: 0,
};

export function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[Storage] Failed reading JSON key "${key}":`, err);
    return fallback;
  }
}

export function stripDeadBlobUrls(item: MediaMetadata): MediaMetadata {
  const cleaned: MediaMetadata = { ...item };
  if (cleaned.localBlobUrl && cleaned.localBlobUrl.startsWith('blob:')) {
    delete cleaned.localBlobUrl;
  }
  if (cleaned.playbackUrl && cleaned.playbackUrl.startsWith('blob:')) {
    cleaned.playbackUrl = cleaned.path || undefined;
  }
  return cleaned;
}

export interface SqliteMediaRowInput {
  id?: string;
  media_type?: MediaType | string;
  title?: string;
  original_title?: string;
  synopsis?: string;
  year?: number;
  rating?: number;
  poster_url?: string;
  fanart_url?: string;
  genres?: string | string[];
  recommended_folder?: string;
  file_path?: string;
  raw_data?: string | Partial<MediaMetadata>;
}

export function hydrateMediaRecord(row: SqliteMediaRowInput | null | undefined): MediaMetadata | null {
  if (!row) return null;
  let parsedRaw: (Partial<MediaMetadata> & { id?: string; title?: string }) | null = null;
  if (row.raw_data) {
    try {
      parsedRaw =
        typeof row.raw_data === 'string'
          ? (JSON.parse(row.raw_data) as Partial<MediaMetadata>)
          : row.raw_data;
    } catch (err) {
      console.warn('[AppSync] Failed to parse raw_data JSON for media row:', row.id, err);
    }
  }

  if (parsedRaw && typeof parsedRaw === 'object' && parsedRaw.title) {
    return stripDeadBlobUrls({
      ...parsedRaw,
      id: parsedRaw.id || row.id,
      type: parsedRaw.type || row.media_type || 'movie',
      title: parsedRaw.title || row.title,
      posterUrl: parsedRaw.posterUrl || row.poster_url || '',
      fanartUrl: parsedRaw.fanartUrl || row.fanart_url || parsedRaw.posterUrl || row.poster_url || '',
      path: parsedRaw.path || row.file_path || undefined,
      folderPath:
        parsedRaw.folderPath || parsedRaw.recommendedFolderStructure || row.recommended_folder || undefined,
      recommendedFolderStructure: parsedRaw.recommendedFolderStructure || row.recommended_folder || '',
    } as MediaMetadata);
  }

  if (!row.title && !row.id) return null;

  let genres: string[] = ['Media'];
  try {
    if (Array.isArray(row.genres)) {
      genres = row.genres;
    } else if (typeof row.genres === 'string' && row.genres.trim()) {
      const parsedGenres = JSON.parse(row.genres);
      if (Array.isArray(parsedGenres)) genres = parsedGenres;
    }
  } catch (err) {
    console.warn('[AppSync] Failed parsing media genres JSON:', err);
    if (typeof row.genres === 'string' && row.genres.trim()) genres = [row.genres];
  }

  const normalizedType: MediaType =
    row.media_type === 'series' || row.media_type === 'album' || row.media_type === 'movie'
      ? row.media_type
      : 'movie';

  return stripDeadBlobUrls({
    id: row.id || '',
    type: normalizedType,
    title: row.title || 'Untitled',
    originalTitle: row.original_title || row.title || 'Untitled',
    overview: row.synopsis || '',
    year: row.year || new Date().getFullYear(),
    rating: typeof row.rating === 'number' ? row.rating : 0,
    posterUrl: row.poster_url || '',
    fanartUrl: row.fanart_url || row.poster_url || '',
    genres,
    recommendedFolderStructure: row.recommended_folder || '',
    recommendedFilenames: [],
    folderPath: row.recommended_folder || undefined,
    path: row.file_path || undefined,
    source: 'sqlite-vault',
  } as MediaMetadata);
}

export async function buildImportedMediaItemsFromInputs(
  filesOrPaths: File[] | string[],
  onTrackBlobUrl: (url: string) => void
): Promise<MediaMetadata[]> {
  const rawInputs = filesOrPaths.map((entry) => {
    if (typeof entry === 'string') {
      const cleanName = entry.split('/').pop() || entry;
      return { path: entry, rel_path: entry, name: cleanName, is_dir: false };
    }
    const fileWithPaths = entry as File & { webkitRelativePath?: string; path?: string };
    const relPath = fileWithPaths.webkitRelativePath || fileWithPaths.path || entry.name;
    return { path: relPath, rel_path: relPath, name: entry.name, is_dir: false };
  });

  const parsedBatch = await mediaScannerWorkerPool.parseRawFilesWithPool(rawInputs, '');
  const importedItems: MediaMetadata[] = [];

  for (let i = 0; i < filesOrPaths.length; i++) {
    const entry = filesOrPaths[i];
    const parsedEntry = parsedBatch[i];
    const fullPath = parsedEntry?.path || rawInputs[i].path || rawInputs[i].name;
    const cleanName = parsedEntry?.name || rawInputs[i].name;
    const colMatch = extractCollectionFromPath(fullPath);
    const parentFolder = fullPath.includes('/')
      ? fullPath.slice(0, fullPath.lastIndexOf('/'))
      : undefined;

    if (typeof entry === 'string') {
      const blobMedia = parsedFileToMediaMetadata({
        id: generateId('imported'),
        originalFilename: cleanName,
        detectedType: parsedEntry.mediaType,
        detectedTitle: parsedEntry.title,
        detectedYear: parsedEntry.year,
        detectedSeason: parsedEntry.season,
        detectedEpisode: parsedEntry.episode,
        cleanFormattedFilename: cleanName,
        cleanFolderPath: parentFolder || `Media/${parsedEntry.title}`,
        status: 'matched',
      });
      importedItems.push({
        ...blobMedia,
        folderPath: parentFolder || blobMedia.recommendedFolderStructure,
        path: entry,
        playbackUrl: entry,
        collectionNames: colMatch ? [colMatch.name] : undefined,
      });
    } else {
      const objectUrl = URL.createObjectURL(entry);
      onTrackBlobUrl(objectUrl);

      const meta = parsedFileToMediaMetadata({
        id: generateId('imported'),
        originalFilename: entry.name,
        detectedType: parsedEntry.mediaType,
        detectedTitle: parsedEntry.title,
        detectedYear: parsedEntry.year,
        detectedSeason: parsedEntry.season,
        detectedEpisode: parsedEntry.episode,
        cleanFormattedFilename: entry.name,
        cleanFolderPath: parentFolder || `Media/${parsedEntry.title}`,
        status: 'matched',
      });

      importedItems.push({
        ...meta,
        folderPath: parentFolder || meta.recommendedFolderStructure,
        path: fullPath,
        localBlobUrl: objectUrl,
        playbackUrl: objectUrl,
        collectionNames: colMatch ? [colMatch.name] : undefined,
      });
    }
  }

  return importedItems;
}

export function mergeCollectionsFromSources(
  apiCols: MediaCollection[],
  diskCols: MediaCollection[]
): MediaCollection[] {
  const colMap = new Map<string, MediaCollection>();
  apiCols.forEach((c) => {
    if (c?.id) colMap.set(c.id, c);
  });
  diskCols.forEach((c) => {
    if (c?.id && !colMap.has(c.id)) colMap.set(c.id, c);
  });
  return Array.from(colMap.values());
}

export function countSambaTreeNodesCapped(tree: SambaShareNode[], cap = 2500): number {
  let nodeCount = 0;
  const stack: SambaShareNode[] = [...tree];
  while (stack.length > 0 && nodeCount <= cap) {
    const n = stack.pop()!;
    nodeCount++;
    if (Array.isArray(n.children)) {
      for (let i = 0; i < n.children.length; i++) stack.push(n.children[i]);
    }
  }
  return nodeCount;
}
