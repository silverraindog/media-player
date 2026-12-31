import type { MediaMetadata } from '../types';

export interface SimilarMediaRecommendation {
  item: MediaMetadata;
  score: number;
  sharedGenres: string[];
  matchReasons: string[];
}

export function rankSimilarMedia(
  target: MediaMetadata,
  library: MediaMetadata[],
  limit = 10
): SimilarMediaRecommendation[] {
  if (!target || !Array.isArray(library) || library.length === 0) return [];

  const targetGenres = new Set((target.genres || []).map((g) => g.toLowerCase().trim()).filter(Boolean));
  const targetStudio = (target.studio || '').toLowerCase().trim();
  const targetDirectors = new Set((target.directors || []).map((d) => d.toLowerCase().trim()).filter(Boolean));
  const targetArtists = new Set((target.artists || []).map((a) => a.toLowerCase().trim()).filter(Boolean));
  const targetCast = new Set(
    (target.cast || [])
      .map((c) => (c?.name || '').toLowerCase().trim())
      .filter(Boolean)
  );
  const targetDecade = target.year ? Math.floor(target.year / 10) * 10 : null;

  return library
    .filter((m) => m && m.id !== target.id)
    .map((m) => {
      let score = 0;
      const reasons: string[] = [];

      const mGenres = (m.genres || []).map((g) => g.trim()).filter(Boolean);
      const sharedGenres = mGenres.filter((g) => targetGenres.has(g.toLowerCase()));
      if (sharedGenres.length > 0) {
        score += sharedGenres.length * 4;
        reasons.push(sharedGenres.slice(0, 2).join(' · '));
      }

      if (targetStudio && m.studio && m.studio.toLowerCase().trim() === targetStudio) {
        score += 6;
        reasons.push(m.studio);
      }

      const sharedDirectors = (m.directors || []).filter((d) =>
        targetDirectors.has(d.toLowerCase().trim())
      );
      if (sharedDirectors.length > 0) {
        score += sharedDirectors.length * 5;
        reasons.push(`Dir: ${sharedDirectors[0]}`);
      }

      const sharedArtists = (m.artists || []).filter((a) =>
        targetArtists.has(a.toLowerCase().trim())
      );
      if (sharedArtists.length > 0) {
        score += sharedArtists.length * 5;
        reasons.push(sharedArtists[0]);
      }

      const sharedCastCount = (m.cast || []).filter((c) =>
        targetCast.has((c?.name || '').toLowerCase().trim())
      ).length;
      if (sharedCastCount > 0) {
        score += sharedCastCount * 3;
        reasons.push(`${sharedCastCount} shared cast`);
      }

      const mDecade = m.year ? Math.floor(m.year / 10) * 10 : null;
      if (targetDecade !== null && mDecade === targetDecade && score > 0) {
        score += 2;
      }

      if (m.type === target.type && score > 0) {
        score += 2;
      }

      return {
        item: m,
        score,
        sharedGenres,
        matchReasons: reasons,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (b.item.rating || 0) - (a.item.rating || 0))
    .slice(0, limit);
}
