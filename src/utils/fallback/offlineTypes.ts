export type JsonValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonRecord = Record<string, unknown>;

export interface CachedWatchHistoryRecord {
  id: string;
  media_id: string;
  series_id: string;
  media_type: string;
  title: string;
  season_number: number | null;
  episode_number: number | null;
  episode_title: string | null;
  poster_url: string;
  duration_seconds: number;
  playback_position_seconds: number;
  progress_percentage: number;
  is_completed: number;
  watched_at: string;
}

export interface CachedWatchHistoryInput {
  id?: string;
  media_id?: string;
  series_id?: string;
  media_type?: string;
  title?: string;
  season_number?: number | null;
  episode_number?: number | null;
  episode_title?: string | null;
  poster_url?: string;
  duration_seconds?: number;
  playback_position_seconds?: number;
  progress_percentage?: number;
  is_completed?: boolean | number;
  watched_at?: string;
}

export interface WatchHistoryQueryOptions {
  limit?: number;
  offset?: number;
  mediaType?: string;
  status?: string;
  sort?: string;
  search?: string;
}

export interface CachedWatchlistRecord {
  id: string;
  media_id: string;
  title: string;
  media_type: string;
  year: number | null;
  rating: number | null;
  poster_url: string;
  genres: string;
  synopsis: string;
  added_at: string;
}

export interface WatchlistToggleInput {
  id?: string;
  media_id?: string;
  mediaId?: string;
  title?: string;
  media_type?: string;
  type?: string;
  year?: number | null;
  rating?: number | null;
  poster_url?: string;
  posterUrl?: string;
  genres?: string[] | string;
  synopsis?: string;
  overview?: string;
}

export interface CachedCollectionRecord {
  id: string;
  name: string;
  description: string;
  posterUrl?: string;
  fanartUrl?: string;
  source: 'folder' | 'custom';
  folderPath?: string;
  itemIds: string[];
  excludedItemIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CollectionSaveInput {
  id?: string;
  name?: string;
  description?: string;
  posterUrl?: string;
  fanartUrl?: string;
  source?: string;
  folderPath?: string;
  itemIds?: string[];
  excludedItemIds?: string[];
  createdAt?: string;
}

export interface CachedChapterBookmark {
  id: string;
  media_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

export interface CachedSmartPlaylistRecord {
  id: string;
  name: string;
  description?: string;
  rules: Record<string, unknown>;
  createdAt: string;
}

export interface CachedPlaybackSettings {
  subtitle_offset_ms: number;
  last_watched_seconds: number;
  playback_speed: number;
  last_watched_at: string | null;
}

export interface CachedMediaRecord {
  id?: string;
  media_type?: string;
  type?: string;
  title?: string;
  original_title?: string;
  originalTitle?: string;
  year?: number | string | null;
  rating?: number | string | null;
}

export type CacheResponder = (body: Record<string, unknown>, status?: number) => Response;
