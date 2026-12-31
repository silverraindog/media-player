import type { EpisodeMetadata, MediaMetadata } from '../../types';

export interface EpisodeProgressRecord {
  playback_position_seconds: number;
  total_duration_seconds: number;
  progress_percentage: number;
  is_completed: number;
  last_watched_at: string;
}

export interface OmdbCastData {
  success?: boolean;
  error?: string;
  director?: string;
  writer?: string;
  imdbRating?: string;
  imdbVotes?: string;
  awards?: string;
  castMembers?: Array<{ name?: string; role?: string }>;
}

export function getErrMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

export function buildEpisodeNfoXml(media: MediaMetadata, seasonNumber: number, ep: EpisodeMetadata): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<episodedetails>
  <title>${ep.title}</title>
  <showtitle>${media.title}</showtitle>
  <season>${seasonNumber}</season>
  <episode>${ep.episodeNumber}</episode>
  <plot>${ep.plot || ''}</plot>
  <rating>${ep.rating || media.rating || 8.0}</rating>
  <aired>${ep.airDate || `${media.year}-01-01`}</aired>
</episodedetails>`;
}

export function persistMediaUpdateToLocalStorage(updated: MediaMetadata): void {
  try {
    const stored: MediaMetadata[] = JSON.parse(localStorage.getItem('sambavault_media_library_v2') || '[]');
    const idx = stored.findIndex(
      (m) => m.id === updated.id || m.title?.toLowerCase() === updated.title?.toLowerCase()
    );
    if (idx >= 0) stored[idx] = updated;
    else stored.unshift(updated);
    localStorage.setItem('sambavault_media_library_v2', JSON.stringify(stored));
  } catch (e) {
    console.warn('[MediaDetailModal] Failed persisting media update to localStorage:', e);
  }
}
