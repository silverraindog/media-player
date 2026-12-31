import { GenreAffinityScore, MediaMetadata, WatchHistoryItem } from '../types';
import { getSafeGenres } from './mediaCategoryHelpers';

export interface MediaAffinityEntry {
  score: number;
  percentage: number;
  topMatchingGenre: string | null;
  matchingGenres: string[];
}

export function getGenreIcon(genre: string): string {
  const g = genre.toLowerCase();
  if (g.includes('sci-fi') || g.includes('science fiction') || g.includes('space') || g.includes('dystopian')) return '🚀';
  if (g.includes('action') || g.includes('superhero') || g.includes('explosive')) return '💥';
  if (g.includes('drama') || g.includes('tragedy')) return '🎭';
  if (g.includes('comedy') || g.includes('sitcom') || g.includes('humor')) return '😂';
  if (g.includes('thriller') || g.includes('suspense') || g.includes('espionage')) return '🔍';
  if (g.includes('crime') || g.includes('gangster') || g.includes('noir') || g.includes('detective')) return '🕵️';
  if (g.includes('horror') || g.includes('slasher') || g.includes('zombie')) return '👻';
  if (g.includes('animation') || g.includes('anime') || g.includes('cartoon')) return '🎨';
  if (g.includes('documentary') || g.includes('docuseries') || g.includes('biography') || g.includes('history')) return '📽️';
  if (g.includes('romance') || g.includes('romantic')) return '💖';
  if (g.includes('fantasy') || g.includes('mythical') || g.includes('sorcery')) return '🧙';
  if (g.includes('mystery') || g.includes('whodunit')) return '🧩';
  if (g.includes('adventure')) return '🧭';
  if (g.includes('rock') || g.includes('metal') || g.includes('punk')) return '🎸';
  if (g.includes('electronic') || g.includes('synth') || g.includes('dance') || g.includes('disco')) return '🎛️';
  if (g.includes('music') || g.includes('audio') || g.includes('pop') || g.includes('jazz')) return '🎵';
  return '🏷️';
}

export type WatchHistoryAffinityInput = WatchHistoryItem & { genres?: string | string[] };

export function computeGenreAffinitySummary(
  rawHistory: WatchHistoryAffinityInput[],
  safeMediaLibrary: MediaMetadata[]
): {
  genreAffinityMap: Record<string, GenreAffinityScore>;
  topAffinityGenres: GenreAffinityScore[];
  maxPossibleAffinityScore: number;
  totalWatchEventsCount: number;
} {
  const affinityMap: Record<string, GenreAffinityScore> = {};

  if (!rawHistory || rawHistory.length === 0) {
    return {
      genreAffinityMap: affinityMap,
      topAffinityGenres: [],
      maxPossibleAffinityScore: 0,
      totalWatchEventsCount: 0,
    };
  }

  let validEvents = 0;
  const mediaById = new Map<string, MediaMetadata>();
  const mediaByTitle = new Map<string, MediaMetadata>();
  for (const m of safeMediaLibrary) {
    mediaById.set(m.id, m);
    if (m.title) mediaByTitle.set(m.title.toLowerCase(), m);
  }

  rawHistory.forEach((h) => {
    const matched =
      (h.media_id && mediaById.get(h.media_id)) ||
      (h.series_id && mediaById.get(h.series_id)) ||
      (h.title ? mediaByTitle.get(String(h.title).toLowerCase()) : undefined);

    let genres = matched?.genres && matched.genres.length > 0 ? matched.genres : [];

    if (genres.length === 0 && h.genres) {
      if (Array.isArray(h.genres)) {
        genres = h.genres;
      } else {
        try {
          genres = JSON.parse(h.genres);
        } catch (err) {
          console.warn('[mediaAffinity] Failed parsing history genres JSON, splitting CSV:', err);
          genres = String(h.genres).split(',').map((g: string) => g.trim());
        }
      }
    }

    if (genres.length === 0) return;
    validEvents++;

    const progress =
      typeof h.progress_percentage === 'number' ? h.progress_percentage : h.is_completed ? 100 : 50;
    const isCompleted = Boolean(h.is_completed || progress >= 90);
    const durationSeconds = h.playback_position_seconds || h.duration_seconds || 1800;
    const durationMinutes = Math.round(durationSeconds / 60);

    const progressWeight = isCompleted ? 2.5 : 1.0 + progress / 100;
    const durationBonus = Math.min(2.0, Math.max(0.5, durationMinutes / 45));
    const eventScore = progressWeight * durationBonus;

    genres.forEach((g: string) => {
      const key = g.trim().toLowerCase();
      if (!key) return;

      if (!affinityMap[key]) {
        affinityMap[key] = {
          genre: g.trim(),
          score: 0,
          watchCount: 0,
          totalDurationMinutes: 0,
          completedCount: 0,
        };
      }
      affinityMap[key].score += eventScore;
      affinityMap[key].watchCount += 1;
      affinityMap[key].totalDurationMinutes += durationMinutes;
      if (isCompleted) affinityMap[key].completedCount += 1;
    });
  });

  const topAffinityGenres = Object.values(affinityMap).sort((a, b) => b.score - a.score);

  let maxPossible = 0;
  safeMediaLibrary.forEach((m) => {
    const score = (m.genres || []).reduce(
      (sum, g) => sum + (affinityMap[g.trim().toLowerCase()]?.score || 0),
      0
    );
    if (score > maxPossible) maxPossible = score;
  });

  return {
    genreAffinityMap: affinityMap,
    topAffinityGenres,
    maxPossibleAffinityScore: maxPossible,
    totalWatchEventsCount: validEvents,
  };
}

export function buildMediaAffinityMap(
  safeMediaLibrary: MediaMetadata[],
  genreAffinityMap: Record<string, GenreAffinityScore>,
  maxPossibleAffinityScore: number,
  topAffinityGenres: GenreAffinityScore[]
): Map<string, MediaAffinityEntry> {
  const result = new Map<string, MediaAffinityEntry>();
  if (topAffinityGenres.length === 0) return result;

  for (const media of safeMediaLibrary) {
    const safeGenres = Array.isArray(media.genres) ? media.genres : getSafeGenres(media.genres);
    if (safeGenres.length === 0) continue;

    let totalScore = 0;
    let bestGenre: string | null = null;
    let bestScore = -1;
    const matching: string[] = [];

    for (const g of safeGenres) {
      const entry = genreAffinityMap[g.trim().toLowerCase()];
      if (entry && entry.score > 0) {
        totalScore += entry.score;
        matching.push(entry.genre);
        if (entry.score > bestScore) {
          bestScore = entry.score;
          bestGenre = entry.genre;
        }
      }
    }

    if (totalScore > 0) {
      const percentage =
        maxPossibleAffinityScore > 0
          ? Math.min(100, Math.round((totalScore / maxPossibleAffinityScore) * 100))
          : 0;
      result.set(media.id, {
        score: totalScore,
        percentage,
        topMatchingGenre: bestGenre,
        matchingGenres: matching,
      });
    }
  }
  return result;
}
