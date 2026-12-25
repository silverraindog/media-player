import type { EpisodeMetadata, MediaMetadata, WatchHistoryItem } from '../types';

export const MIN_RESUME_SECONDS = 10;
export const COMPLETED_PROGRESS_THRESHOLD = 95;

export function formatResumeTimestamp(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00';
  const clamped = Math.floor(totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function shouldAutoResume(positionSeconds: number, durationSeconds?: number): boolean {
  if (!Number.isFinite(positionSeconds) || positionSeconds < MIN_RESUME_SECONDS) {
    return false;
  }
  if (typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    const pct = (positionSeconds / durationSeconds) * 100;
    if (pct >= COMPLETED_PROGRESS_THRESHOLD) return false;
  }
  return true;
}

export function computeWatchProgressPayload(params: {
  media: MediaMetadata;
  episode?: EpisodeMetadata;
  positionSeconds: number;
  durationSeconds: number;
}): {
  id: string;
  media_id: string;
  series_id?: string;
  media_type: MediaMetadata['type'];
  title: string;
  season_number?: number;
  episode_number?: number;
  episode_title?: string;
  poster_url?: string;
  duration_seconds: number;
  playback_position_seconds: number;
  progress_percentage: number;
  is_completed: number;
} {
  const { media, episode, positionSeconds, durationSeconds } = params;
  const safePos = Math.max(0, Math.floor(Number.isFinite(positionSeconds) ? positionSeconds : 0));
  const safeDur = Math.max(0, Math.floor(Number.isFinite(durationSeconds) ? durationSeconds : 0));
  const progressPct =
    safeDur > 0 ? Math.max(0, Math.min(100, Math.round((safePos / safeDur) * 100))) : 0;
  const isCompleted = safeDur > 0 && progressPct >= COMPLETED_PROGRESS_THRESHOLD ? 1 : 0;

  const isEpisode = media.type === 'series' && Boolean(episode);
  const id = isEpisode
    ? `hist-${media.id}-s${episode!.seasonNumber}e${episode!.episodeNumber}`
    : `hist-${media.id}`;

  return {
    id,
    media_id: media.id,
    series_id: isEpisode ? media.id : undefined,
    media_type: media.type,
    title: media.title,
    season_number: isEpisode ? episode!.seasonNumber : undefined,
    episode_number: isEpisode ? episode!.episodeNumber : undefined,
    episode_title: isEpisode ? episode!.title : undefined,
    poster_url: media.posterUrl || undefined,
    duration_seconds: safeDur,
    playback_position_seconds: safePos,
    progress_percentage: progressPct,
    is_completed: isCompleted,
  };
}

export function findResumeHistoryEntry(
  historyItems: WatchHistoryItem[],
  mediaId: string,
  episode?: EpisodeMetadata
): WatchHistoryItem | null {
  if (!mediaId || !Array.isArray(historyItems) || historyItems.length === 0) return null;

  const candidates = historyItems.filter((item) => {
    const matchesMedia = item.media_id === mediaId || item.series_id === mediaId;
    if (!matchesMedia) return false;
    if (episode) {
      return (
        item.season_number === episode.seasonNumber &&
        item.episode_number === episode.episodeNumber
      );
    }
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => (b.watched_at || '').localeCompare(a.watched_at || ''));
  return candidates[0];
}

export function resolveEpisodeFromHistory(
  media: MediaMetadata,
  historyItem: WatchHistoryItem
): EpisodeMetadata | undefined {
  if (
    media.type !== 'series' ||
    !Array.isArray(media.seasons) ||
    typeof historyItem.season_number !== 'number' ||
    typeof historyItem.episode_number !== 'number'
  ) {
    return undefined;
  }

  const season = media.seasons.find((s) => s.seasonNumber === historyItem.season_number);
  return season?.episodes?.find((ep) => ep.episodeNumber === historyItem.episode_number);
}
