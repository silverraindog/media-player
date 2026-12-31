import type { EpisodeMetadata, MediaMetadata, WatchHistoryItem } from '../types';
import { resolveEpisodeFromHistory, shouldAutoResume } from './playbackResumeHelpers';

export interface ContinueWatchingEntry {
  history: WatchHistoryItem;
  media: MediaMetadata;
  episode?: EpisodeMetadata;
  progressPercent: number;
  resumeSeconds: number;
}

export function buildContinueWatchingList(
  history: WatchHistoryItem[],
  mediaLibrary: MediaMetadata[],
  dismissedIds: ReadonlySet<string> = new Set(),
  limit = 10
): ContinueWatchingEntry[] {
  if (!Array.isArray(history) || history.length === 0 || !Array.isArray(mediaLibrary) || mediaLibrary.length === 0) {
    return [];
  }

  const byId = new Map<string, MediaMetadata>();
  const byTitle = new Map<string, MediaMetadata>();
  for (const m of mediaLibrary) {
    if (!m) continue;
    byId.set(m.id, m);
    if (m.title) byTitle.set(m.title.trim().toLowerCase(), m);
  }

  const sorted = [...history].sort(
    (a, b) => new Date(b.watched_at || 0).getTime() - new Date(a.watched_at || 0).getTime()
  );

  const seenKeys = new Set<string>();
  const results: ContinueWatchingEntry[] = [];

  for (const entry of sorted) {
    if (!entry || entry.media_type === 'album') continue;
    if (dismissedIds.has(entry.id)) continue;

    const pos = Number(entry.playback_position_seconds || 0);
    const dur = Number(entry.duration_seconds || 0);
    const completed = entry.is_completed === 1 || entry.is_completed === true;
    if (completed) continue;

    const computedPct =
      typeof entry.progress_percentage === 'number' && Number.isFinite(entry.progress_percentage)
        ? entry.progress_percentage
        : dur > 0
        ? (pos / dur) * 100
        : 0;

    if (computedPct >= 95) continue;
    if (dur > 0 && !shouldAutoResume(pos, dur)) continue;
    if (dur <= 0 && pos < 10) continue;

    const matchedMedia =
      (entry.series_id ? byId.get(entry.series_id) : undefined) ||
      (entry.media_id ? byId.get(entry.media_id) : undefined) ||
      byTitle.get((entry.title || '').trim().toLowerCase());
    if (!matchedMedia) continue;

    const dedupeKey = matchedMedia.id;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const episode = matchedMedia.type === 'series' ? resolveEpisodeFromHistory(matchedMedia, entry) : undefined;
    results.push({
      history: entry,
      media: matchedMedia,
      episode,
      progressPercent: Math.max(1, Math.min(99, Math.round(computedPct))),
      resumeSeconds: Math.max(0, Math.floor(pos)),
    });

    if (results.length >= limit) break;
  }

  return results;
}
