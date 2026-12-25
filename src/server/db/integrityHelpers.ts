import type { Database } from 'sql.js';

export type BrokenPathReason =
  | 'missing_on_disk'
  | 'unmounted_volume'
  | 'missing_in_samba_tree'
  | 'missing_file_path'
  | 'stale_blob_url'
  | 'malformed_path'
  | 'corrupted_metadata';

export interface BrokenPathRecord {
  id: string;
  title: string;
  mediaType: string;
  path: string;
  reason: BrokenPathReason;
  details: string;
  sourceTable: 'media_items' | 'thumbnail_metadata_cache';
  recoverable?: boolean;
}

export interface OrphanedMetadataRecord {
  id: string;
  table:
    | 'series_watch_progress'
    | 'watch_history_log'
    | 'user_watchlist'
    | 'media_playback_settings'
    | 'media_chapter_bookmarks'
    | 'thumbnail_metadata_cache'
    | 'media_collections';
  referencedId: string;
  label: string;
  details: string;
}

export interface VaultIntegrityReport {
  checkedAt: string;
  dbFilePath: string;
  summary: {
    totalMediaItems: number;
    brokenPathCount: number;
    missingOnDiskCount: number;
    unmountedVolumeCount: number;
    staleBlobCount: number;
    malformedPathCount: number;
    missingFilePathCount: number;
    corruptedMetadataCount: number;
    orphanedMetadataCount: number;
    danglingCollectionRefsCount: number;
  };
  tableCounts: {
    media_items: number;
    series_watch_progress: number;
    watch_history_log: number;
    user_watchlist: number;
    media_playback_settings: number;
    media_chapter_bookmarks: number;
    thumbnail_metadata_cache: number;
    media_collections: number;
  };
  brokenPathItems: BrokenPathRecord[];
  orphanedRecords: OrphanedMetadataRecord[];
}

export interface SambaTreeNodeLike {
  path?: string;
  children?: SambaTreeNodeLike[];
}

export interface IntegrityServiceDeps {
  getDatabase: () => Promise<Database>;
  persistDbToDiskSync: () => void;
  getVaultStateFromDisk: () => { sambaTree?: SambaTreeNodeLike[] } | null;
  dbPath: string;
}

export interface RawEpisodeJson {
  filePath?: string;
  playbackUrl?: string;
  [key: string]: unknown;
}

export interface RawSeasonJson {
  episodes?: RawEpisodeJson[];
  [key: string]: unknown;
}

export interface RawTrackJson {
  filePath?: string;
  playbackUrl?: string;
  [key: string]: unknown;
}

export interface RawMediaDataJson {
  path?: string;
  folderPath?: string;
  localBlobUrl?: string;
  playbackUrl?: string;
  source?: string;
  seasons?: RawSeasonJson[];
  tracks?: RawTrackJson[];
  [key: string]: unknown;
}

export interface MediaIntegrityRow {
  id: string;
  media_type?: string | null;
  title?: string | null;
  recommended_folder?: string | null;
  file_path?: string | null;
  raw_data?: string | null;
}

export interface WatchProgressIntegrityRow {
  id: string;
  series_id?: string | null;
  series_title?: string | null;
  season_number?: number | null;
  episode_number?: number | null;
}

export interface WatchHistoryIntegrityRow {
  id: string;
  media_id?: string | null;
  series_id?: string | null;
  title?: string | null;
}

export interface WatchlistIntegrityRow {
  id: string;
  media_id?: string | null;
  title?: string | null;
}

export interface PlaybackSettingsIntegrityRow {
  media_id: string;
  subtitle_offset_ms?: number | null;
  last_watched_seconds?: number | null;
}

export interface BookmarkIntegrityRow {
  id: string;
  media_id?: string | null;
  title?: string | null;
}

export interface CollectionIntegrityRow {
  id: string;
  name?: string | null;
  item_ids_json?: string | null;
  excluded_item_ids_json?: string | null;
}

export interface ThumbIntegrityRow {
  id: string;
  media_path?: string | null;
  title?: string | null;
  media_type?: string | null;
}

export interface MediaIdRow {
  id: string;
}

export function isAbsoluteLocalFsPath(p: string): boolean {
  if (!p) return false;
  const trimmed = p.trim();
  if (/^(https?:|smb:|blob:|data:)/i.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  return trimmed.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(trimmed);
}

export function getMountRootIfVolumePath(p: string): string | null {
  const macMatch = p.match(/^(\/Volumes\/[^/]+)/i);
  if (macMatch) return macMatch[1];
  const mntMatch = p.match(/^(\/(?:mnt|media)\/[^/]+)/i);
  if (mntMatch) return mntMatch[1];
  return null;
}

export function hasMalformedPathIssues(p: string): string | null {
  if (!p) return null;
  if (/[\x00-\x1f]/.test(p)) return 'Contains control characters';
  if (/%20/i.test(p) && !/^https?:/i.test(p)) return 'Contains URL-encoded %20 spaces';
  const strippedProtocol = p.replace(/^(https?:\/\/|smb:\/\/|\/\/)/i, '');
  if (/\/\//.test(strippedProtocol)) return 'Contains duplicate consecutive slashes (//)';
  return null;
}

export function normalizeIntegrityPath(s: string): string {
  return s
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '')
    .toLowerCase()
    .trim();
}

export function collectSambaTreePathSet(sambaTree: SambaTreeNodeLike[]): Set<string> {
  const paths = new Set<string>();
  const walk = (nodes: SambaTreeNodeLike[]) => {
    for (const n of nodes) {
      if (!n) continue;
      if (typeof n.path === 'string' && n.path.trim()) {
        paths.add(normalizeIntegrityPath(n.path));
      }
      if (Array.isArray(n.children)) {
        walk(n.children);
      }
    }
  };
  walk(sambaTree);
  return paths;
}
