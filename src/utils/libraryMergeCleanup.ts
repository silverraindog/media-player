import { EpisodeMetadata, MediaMetadata, MediaVersionBranch, SeasonMetadata, TrackMetadata } from '../types';
import { hasRealArtworkUrl } from './artworkFallback';

function isBlobUrl(value?: string): boolean {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('blob:');
}

function cleanNonBlobUrl(value?: string): string | undefined {
  if (!value || !value.trim()) return undefined;
  return isBlobUrl(value) ? undefined : value;
}

export interface StaleBlobCleanupResult {
  cleaned: MediaMetadata;
  changed: boolean;
  strippedCount: number;
}

export function cleanStaleBlobUrlsFromItem(item: MediaMetadata): StaleBlobCleanupResult {
  let strippedCount = 0;
  let changed = false;

  const next: MediaMetadata = { ...item };

  if (isBlobUrl(next.localBlobUrl)) {
    delete next.localBlobUrl;
    strippedCount++;
    changed = true;
  }

  if (isBlobUrl(next.playbackUrl)) {
    const safePath = cleanNonBlobUrl(next.path);
    if (safePath) {
      next.playbackUrl = safePath;
    } else {
      delete next.playbackUrl;
    }
    strippedCount++;
    changed = true;
  }

  if (isBlobUrl(next.posterUrl)) {
    next.posterUrl = '';
    strippedCount++;
    changed = true;
  }

  if (isBlobUrl(next.fanartUrl)) {
    next.fanartUrl = '';
    strippedCount++;
    changed = true;
  }

  if (Array.isArray(next.tracks)) {
    let tracksChanged = false;
    const cleanedTracks: TrackMetadata[] = next.tracks.map((track) => {
      if (isBlobUrl(track.playbackUrl)) {
        strippedCount++;
        changed = true;
        tracksChanged = true;
        const copy: TrackMetadata = { ...track };
        delete copy.playbackUrl;
        return copy;
      }
      return track;
    });
    if (tracksChanged) {
      next.tracks = cleanedTracks;
    }
  }

  if (Array.isArray(next.seasons)) {
    let seasonsChanged = false;
    const cleanedSeasons: SeasonMetadata[] = next.seasons.map((season) => {
      if (!Array.isArray(season.episodes)) return season;
      let epsChanged = false;
      const cleanedEpisodes: EpisodeMetadata[] = season.episodes.map((ep) => {
        if (isBlobUrl(ep.playbackUrl)) {
          strippedCount++;
          changed = true;
          seasonsChanged = true;
          epsChanged = true;
          const safeEpPath = cleanNonBlobUrl(ep.filePath);
          const copy: EpisodeMetadata = { ...ep };
          if (safeEpPath) {
            copy.playbackUrl = safeEpPath;
          } else {
            delete copy.playbackUrl;
          }
          return copy;
        }
        return ep;
      });
      return epsChanged ? { ...season, episodes: cleanedEpisodes } : season;
    });
    if (seasonsChanged) {
      next.seasons = cleanedSeasons;
    }
  }

  return { cleaned: next, changed, strippedCount };
}

export function cleanStaleBlobUrlsFromLibrary(items: MediaMetadata[]): {
  updatedItems: MediaMetadata[];
  totalStripped: number;
} {
  const updatedItems: MediaMetadata[] = [];
  let totalStripped = 0;

  for (const item of items) {
    const res = cleanStaleBlobUrlsFromItem(item);
    if (res.changed) {
      updatedItems.push(res.cleaned);
      totalStripped += res.strippedCount;
    }
  }

  return { updatedItems, totalStripped };
}

function isSubstantialOverview(text?: string): boolean {
  const trimmed = (text || '').trim();
  return trimmed.length >= 15 && trimmed !== 'Saved to Watchlist';
}

function pickBestArtwork(candidates: Array<string | undefined>): string {
  for (const url of candidates) {
    if (hasRealArtworkUrl(url)) return url!.trim();
  }
  for (const url of candidates) {
    const cleaned = cleanNonBlobUrl(url);
    if (cleaned) return cleaned;
  }
  return '';
}

function mergeUniqueStrings(lists: Array<string[] | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const trimmed = typeof entry === 'string' ? entry.trim() : '';
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(trimmed);
      }
    }
  }
  return out;
}

function mergeCastMembers(lists: Array<MediaMetadata['cast']>): MediaMetadata['cast'] {
  const byName = new Map<string, { name: string; role: string }>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const member of list) {
      const name = typeof member?.name === 'string' ? member.name.trim() : '';
      if (!name) continue;
      const key = name.toLowerCase();
      const existing = byName.get(key);
      if (!existing || ((!existing.role || existing.role === 'Cast') && member.role)) {
        byName.set(key, { name, role: member.role || 'Cast' });
      }
    }
  }
  const merged = Array.from(byName.values());
  return merged.length > 0 ? merged : undefined;
}

export function mergeDuplicateMediaEntries(
  group: MediaMetadata[],
  preferredPrimaryId?: string
): { merged: MediaMetadata; redundantIds: string[] } {
  if (group.length === 0) {
    throw new Error('Cannot merge an empty duplicate group');
  }

  const primary =
    (preferredPrimaryId ? group.find((item) => item.id === preferredPrimaryId) : undefined) ||
    group[0];
  const ordered = [primary, ...group.filter((item) => item.id !== primary.id)];
  const redundantIds = ordered.slice(1).map((item) => item.id);

  const overviewCandidates = ordered
    .map((item) => (item.overview || item.synopsis || '').trim())
    .filter((text) => text.length > 0)
    .sort((a, b) => {
      const aGood = isSubstantialOverview(a) ? 1 : 0;
      const bGood = isSubstantialOverview(b) ? 1 : 0;
      if (aGood !== bGood) return bGood - aGood;
      return b.length - a.length;
    });

  const bestOverview = overviewCandidates[0] || '';
  const bestRating = ordered.reduce(
    (best, item) => (typeof item.rating === 'number' && item.rating > best ? item.rating : best),
    0
  );
  const bestVotes = ordered.reduce<number | undefined>(
    (best, item) =>
      typeof item.votes === 'number' && (best === undefined || item.votes > best) ? item.votes : best,
    undefined
  );

  const genres = mergeUniqueStrings(ordered.map((item) => item.genres));
  const directors = mergeUniqueStrings(ordered.map((item) => item.directors));
  const artists = mergeUniqueStrings(ordered.map((item) => item.artists));
  const recommendedFilenames = mergeUniqueStrings(ordered.map((item) => item.recommendedFilenames));
  const cast = mergeCastMembers(ordered.map((item) => item.cast));

  const versionMap = new Map<string, MediaVersionBranch>();
  for (const item of ordered) {
    if (Array.isArray(item.versions)) {
      for (const ver of item.versions) {
        if (ver?.id && !versionMap.has(ver.id)) {
          versionMap.set(ver.id, ver);
        }
      }
    }
    const itemPath = cleanNonBlobUrl(item.path) || item.folderPath || item.matchedFilename;
    if (itemPath && !versionMap.has(item.id)) {
      versionMap.set(item.id, {
        id: item.id,
        title: item.title,
        branchName: item.matchedFilename || item.title,
        year: item.year,
        rating: item.rating,
        posterUrl: cleanNonBlobUrl(item.posterUrl),
        overview: cleanNonBlobUrl(item.overview),
        folderPath: item.folderPath || itemPath,
        resolution: item.resolution,
      });
    }
  }

  const pickFirstDefined = <K extends keyof MediaMetadata>(key: K): MediaMetadata[K] | undefined => {
    for (const item of ordered) {
      const val = item[key];
      if (typeof val === 'string' && val.trim() && !isBlobUrl(val)) return val;
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    }
    return primary[key];
  };

  const bestTracks = ordered.reduce<TrackMetadata[] | undefined>((best, item) => {
    if (!Array.isArray(item.tracks)) return best;
    if (!best || item.tracks.length > best.length) return item.tracks;
    return best;
  }, undefined);

  const bestSeasons = ordered.reduce<SeasonMetadata[] | undefined>((best, item) => {
    if (!Array.isArray(item.seasons)) return best;
    const count = item.seasons.reduce((sum, s) => sum + (s.episodes?.length || 0), 0);
    const bestCount = best ? best.reduce((sum, s) => sum + (s.episodes?.length || 0), 0) : -1;
    return count > bestCount ? item.seasons : best;
  }, undefined);

  const mergedRaw: MediaMetadata = {
    ...primary,
    year: pickFirstDefined('year') ?? primary.year,
    overview: bestOverview,
    synopsis: isSubstantialOverview(primary.synopsis) ? primary.synopsis : bestOverview || primary.synopsis,
    genres: genres.length > 0 ? genres : primary.genres,
    rating: bestRating > 0 ? bestRating : primary.rating,
    votes: bestVotes,
    posterUrl: pickBestArtwork(ordered.map((item) => item.posterUrl)),
    fanartUrl: pickBestArtwork(ordered.map((item) => item.fanartUrl)),
    cast,
    directors: directors.length > 0 ? directors : undefined,
    artists: artists.length > 0 ? artists : undefined,
    recommendedFilenames: recommendedFilenames.length > 0 ? recommendedFilenames : undefined,
    recommendedFolderStructure: pickFirstDefined('recommendedFolderStructure'),
    folderPath: pickFirstDefined('folderPath'),
    path: pickFirstDefined('path'),
    matchedFilename: pickFirstDefined('matchedFilename'),
    playbackUrl: pickFirstDefined('playbackUrl'),
    imdbId: pickFirstDefined('imdbId'),
    tmdbId: pickFirstDefined('tmdbId'),
    musicBrainzId: pickFirstDefined('musicBrainzId'),
    recordLabel: pickFirstDefined('recordLabel'),
    studio: pickFirstDefined('studio'),
    tagline: pickFirstDefined('tagline'),
    bannerUrl: pickBestArtwork(ordered.map((item) => item.bannerUrl)) || undefined,
    logoUrl: pickBestArtwork(ordered.map((item) => item.logoUrl)) || undefined,
    resolution: pickFirstDefined('resolution'),
    tracks: bestTracks,
    seasons: bestSeasons,
    versions: versionMap.size > 1 ? Array.from(versionMap.values()) : primary.versions,
    isMultiVersion: versionMap.size > 1 ? true : primary.isMultiVersion,
  };

  const { cleaned } = cleanStaleBlobUrlsFromItem(mergedRaw);
  return { merged: cleaned, redundantIds };
}

export interface BatchEnrichRequestItem {
  id: string;
  title: string;
  type: MediaMetadata['type'];
  year?: number;
  hasPoster: boolean;
  hasSynopsis: boolean;
  forcePosterRepair: boolean;
}

export interface BatchEnrichResultItem {
  id: string;
  title?: string;
  year?: number;
  overview?: string;
  posterUrl?: string;
  fanartUrl?: string;
  rating?: number;
  genres?: string[];
  cast?: Array<{ name: string; role: string }>;
  source?: string;
}

export function buildBatchEnrichRequestItems(items: MediaMetadata[]): BatchEnrichRequestItem[] {
  return items
    .filter((item) => {
      const hasPoster = hasRealArtworkUrl(item.posterUrl);
      const hasSynopsis = isSubstantialOverview(item.overview || item.synopsis);
      const hasGenres = Array.isArray(item.genres) && item.genres.length > 0;
      return !hasPoster || !hasSynopsis || !hasGenres;
    })
    .map((item) => {
      const hasPoster = hasRealArtworkUrl(item.posterUrl);
      const hasSynopsis = isSubstantialOverview(item.overview || item.synopsis);
      return {
        id: item.id,
        title: item.title,
        type: item.type,
        year: item.year,
        hasPoster,
        hasSynopsis,
        forcePosterRepair: !hasPoster,
      };
    });
}

export function applyBatchEnrichResults(
  items: MediaMetadata[],
  results: BatchEnrichResultItem[]
): { updatedItems: MediaMetadata[]; enrichedCount: number } {
  const byId = new Map<string, BatchEnrichResultItem>();
  for (const res of results) {
    if (res?.id) byId.set(res.id, res);
  }

  const updatedItems: MediaMetadata[] = [];
  for (const item of items) {
    const patch = byId.get(item.id);
    if (!patch) continue;

    let modified = false;
    const next: MediaMetadata = { ...item };

    if (!hasRealArtworkUrl(next.posterUrl) && patch.posterUrl && hasRealArtworkUrl(patch.posterUrl)) {
      next.posterUrl = patch.posterUrl;
      modified = true;
    }
    if (!hasRealArtworkUrl(next.fanartUrl) && patch.fanartUrl && hasRealArtworkUrl(patch.fanartUrl)) {
      next.fanartUrl = patch.fanartUrl;
      modified = true;
    }
    if (!isSubstantialOverview(next.overview || next.synopsis) && isSubstantialOverview(patch.overview)) {
      next.overview = patch.overview!.trim();
      modified = true;
    }
    if ((!Array.isArray(next.genres) || next.genres.length === 0) && Array.isArray(patch.genres) && patch.genres.length > 0) {
      next.genres = patch.genres;
      modified = true;
    }
    if ((!Array.isArray(next.cast) || next.cast.length === 0) && Array.isArray(patch.cast) && patch.cast.length > 0) {
      next.cast = patch.cast;
      modified = true;
    }
    if ((!next.rating || next.rating <= 0) && typeof patch.rating === 'number' && patch.rating > 0) {
      next.rating = patch.rating;
      modified = true;
    }
    if ((!next.year || next.year <= 0) && typeof patch.year === 'number' && patch.year > 0) {
      next.year = patch.year;
      modified = true;
    }

    if (modified) {
      updatedItems.push(next);
    }
  }

  return { updatedItems, enrichedCount: updatedItems.length };
}
