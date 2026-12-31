import { useState, useMemo, useEffect } from 'react';
import type { MediaMetadata, MediaSortOption, MediaType, WatchHistoryItem } from '../../types';
import type { PersonalCurationData } from '../../utils/mediaCurationHelpers';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';
import { isMediaUncategorized } from '../../utils/mediaExtractor';
import {
  MOVIE_SERIES_CATEGORIES,
  getSafeGenres,
  getSafeRating,
} from '../../utils/mediaCategoryHelpers';
import {
  computeTitleAcronyms,
  computeMediaSearchScore,
  type MediaSearchIndexRecord,
} from '../../utils/mediaSearchHelpers';
import {
  computeGenreAffinitySummary,
  buildMediaAffinityMap,
} from '../../utils/mediaAffinity';

export interface UseMediaFilteringOptions {
  mediaLibrary: MediaMetadata[];
  rawHistory: WatchHistoryItem[];
  selectedType: 'all' | MediaType | 'collections';
  originFilter: 'all' | 'imported' | 'curated';
  activeCategory: string;
  selectedGenres: string[];
  genreSearchInput: string;
  showAllGenreChips: boolean;
  yearRange: [number, number];
  minLibraryYear: number;
  maxLibraryYear: number;
  minRating: number;
  sortBy: MediaSortOption;
  debouncedSearchQuery: string;
  curationMap?: Record<string, PersonalCurationData>;
  selectedPersonalTag?: string;
  minPersonalRating?: number;
}

export function useMediaFiltering({
  mediaLibrary,
  rawHistory,
  selectedType,
  originFilter,
  activeCategory,
  selectedGenres,
  genreSearchInput,
  showAllGenreChips,
  yearRange,
  minLibraryYear,
  maxLibraryYear,
  minRating,
  sortBy,
  debouncedSearchQuery,
  curationMap = {},
  selectedPersonalTag = 'all',
  minPersonalRating = 0,
}: UseMediaFilteringOptions) {
  const safeMediaLibrary = useMemo(() => {
    if (!Array.isArray(mediaLibrary)) return [];
    let changed = false;
    const mapped = mediaLibrary.map((m) => {
      const hasValidGenres = Array.isArray(m.genres);
      const hasValidRating = typeof m.rating === 'number' && !Number.isNaN(m.rating);
      if (
        hasValidGenres &&
        hasValidRating &&
        m.title &&
        m.type &&
        m.year &&
        m.posterUrl &&
        m.overview !== undefined &&
        m.recommendedFolderStructure !== undefined
      ) {
        return m;
      }
      changed = true;
      return {
        ...m,
        genres: hasValidGenres ? m.genres : getSafeGenres(m.genres),
        rating: hasValidRating ? m.rating : getSafeRating(m.rating),
        title: m.title || 'Untitled',
        type: m.type || 'series',
        year: m.year || 2024,
        posterUrl: m.posterUrl || buildLocalPosterDataUri(m.title, m.type),
        overview: m.overview || '',
        recommendedFolderStructure: m.recommendedFolderStructure || '',
      };
    });
    return changed ? mapped : mediaLibrary;
  }, [mediaLibrary]);

  // Query SQLite's compound-indexed endpoint when filtering/sorting by year, rating, type, or sort order
  const [indexedOrderIds, setIndexedOrderIds] = useState<Map<string, number> | null>(null);
  const [isIndexedQuerying, setIsIndexedQuerying] = useState(false);

  const shouldQueryIndexedApi = useMemo(() => {
    if (selectedType === 'collections') return false;
    const isYearFiltered = yearRange[0] > minLibraryYear || yearRange[1] < maxLibraryYear;
    const isRatingFiltered = minRating > 0;
    const isDbSort = sortBy !== 'affinity';
    return isYearFiltered || isRatingFiltered || isDbSort;
  }, [selectedType, yearRange, minLibraryYear, maxLibraryYear, minRating, sortBy]);

  useEffect(() => {
    if (!shouldQueryIndexedApi) {
      setIndexedOrderIds(null);
      setIsIndexedQuerying(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsIndexedQuerying(true);
      try {
        const params = new URLSearchParams();
        if (selectedType !== 'all' && selectedType !== 'collections') {
          params.set('type', selectedType);
        }
        if (yearRange[0] > minLibraryYear) {
          params.set('yearMin', String(yearRange[0]));
        }
        if (yearRange[1] < maxLibraryYear) {
          params.set('yearMax', String(yearRange[1]));
        }
        if (minRating > 0) {
          params.set('minRating', String(minRating));
        }
        if (sortBy !== 'affinity') {
          params.set('sort', sortBy);
        }
        params.set('limit', '500');

        const res = await fetch(`/api/db/media?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { success?: boolean; items?: Array<{ id?: string }> };
        if (data?.success && Array.isArray(data.items) && data.items.length > 0) {
          const order = new Map<string, number>();
          data.items.forEach((row, idx: number) => {
            if (row?.id) order.set(String(row.id), idx);
          });
          setIndexedOrderIds(order);
        } else {
          setIndexedOrderIds(null);
        }
      } catch (err: unknown) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          console.warn('[MediaSearch] Indexed SQLite query skipped:', err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsIndexedQuerying(false);
        }
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [shouldQueryIndexedApi, selectedType, yearRange, minLibraryYear, maxLibraryYear, minRating, sortBy]);

  const { allCount, seriesCount, moviesCount, albumsCount, importedCount, uncategorizedCount } = useMemo(() => {
    let series = 0;
    let movies = 0;
    let albums = 0;
    let imported = 0;
    let uncategorized = 0;
    for (const m of safeMediaLibrary) {
      if (m.type === 'series') series++;
      else if (m.type === 'movie') movies++;
      else if (m.type === 'album') albums++;
      if (m.id.startsWith('imported-') || m.id.startsWith('batch-') || m.matchedFilename) {
        imported++;
      }
      if (isMediaUncategorized(m)) {
        uncategorized++;
      }
    }
    return {
      allCount: safeMediaLibrary.length,
      seriesCount: series,
      moviesCount: movies,
      albumsCount: albums,
      importedCount: imported,
      uncategorizedCount: uncategorized,
    };
  }, [safeMediaLibrary]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: safeMediaLibrary.length };
    const nonAllCats = MOVIE_SERIES_CATEGORIES.filter((c) => c.id !== 'all');
    for (const cat of nonAllCats) {
      counts[cat.id] = 0;
    }

    for (const m of safeMediaLibrary) {
      if (selectedType !== 'all' && selectedType !== 'collections' && m.type !== selectedType) continue;
      const genresJoined = (m.genres || []).join(' ').toLowerCase();
      const overviewJoined = (m.overview || '').toLowerCase();
      for (const cat of nonAllCats) {
        if (cat.keywords.some((k) => genresJoined.includes(k) || overviewJoined.includes(k))) {
          counts[cat.id]++;
        }
      }
    }
    return counts;
  }, [safeMediaLibrary, selectedType]);

  const availableGenres = useMemo(() => {
    const genreMap = new Map<string, number>();
    safeMediaLibrary.forEach((m) => {
      if (selectedType !== 'all' && selectedType !== 'collections' && m.type !== selectedType) return;
      let genresList: string[] = [];
      if (Array.isArray(m.genres)) {
        genresList = m.genres;
      } else if (typeof m.genres === 'string') {
        try {
          const parsed = JSON.parse(m.genres);
          if (Array.isArray(parsed)) genresList = parsed;
          else genresList = (m.genres as string).split(',').map((s) => s.trim());
        } catch {
          genresList = (m.genres as string).split(',').map((s) => s.trim());
        }
      }

      genresList.forEach((g) => {
        if (!g) return;
        const trimmed = g.trim();
        if (trimmed && trimmed.length > 1) {
          genreMap.set(trimmed, (genreMap.get(trimmed) || 0) + 1);
        }
      });
    });
    return Array.from(genreMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [safeMediaLibrary, selectedType]);

  const displayedGenreChips = useMemo(() => {
    let list = availableGenres;
    if (genreSearchInput.trim()) {
      const q = genreSearchInput.toLowerCase().trim();
      list = list.filter((g) => g.name.toLowerCase().includes(q));
    } else if (!showAllGenreChips && list.length > 12) {
      list = list.slice(0, 12);
    }
    return list;
  }, [availableGenres, genreSearchInput, showAllGenreChips]);

  const { genreAffinityMap, topAffinityGenres, maxPossibleAffinityScore, totalWatchEventsCount } = useMemo(
    () => computeGenreAffinitySummary(rawHistory, safeMediaLibrary),
    [rawHistory, safeMediaLibrary]
  );

  const mediaAffinityById = useMemo(
    () => buildMediaAffinityMap(safeMediaLibrary, genreAffinityMap, maxPossibleAffinityScore, topAffinityGenres),
    [safeMediaLibrary, genreAffinityMap, maxPossibleAffinityScore, topAffinityGenres]
  );

  const mediaSearchIndex = useMemo(() => {
    const map = new Map<string, MediaSearchIndexRecord>();
    for (let i = 0; i < safeMediaLibrary.length; i++) {
      const media = safeMediaLibrary[i];
      const titleLower = (media.title || '').toLowerCase().trim();
      const titleTokens = titleLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
      const titleAcronyms = computeTitleAcronyms(titleLower);
      const originalTitleLower = (media.originalTitle || '').toLowerCase().trim();
      const safeGenres = Array.isArray(media.genres) ? media.genres : getSafeGenres(media.genres);
      const genresLower = safeGenres.map((g) => g.toLowerCase().trim()).filter(Boolean);
      const genresJoined = genresLower.join(' ');
      const artistsLower = (media.artists || []).map((a) => a.toLowerCase().trim()).filter(Boolean);
      const directorsLower = (media.directors || []).map((d) => d.toLowerCase().trim()).filter(Boolean);
      const folderLower = (media.recommendedFolderStructure || '').toLowerCase();
      const filenameLower = (media.matchedFilename || '').toLowerCase();
      const overviewLower = (media.overview || '').toLowerCase();
      const yearStr = media.year ? String(media.year) : '';
      const yearNum = media.year || null;
      const isImported =
        media.id.startsWith('imported-') ||
        media.id.startsWith('batch-') ||
        Boolean(media.matchedFilename);

      map.set(media.id, {
        id: media.id,
        media,
        titleLower,
        titleTokens,
        titleAcronyms,
        originalTitleLower,
        yearStr,
        yearNum,
        genresLower,
        genresJoined,
        artistsLower,
        directorsLower,
        folderLower,
        filenameLower,
        overviewLower,
        isImported,
      });
    }
    return map;
  }, [safeMediaLibrary]);

  const { filteredMedia, searchScoreMap } = useMemo(() => {
    const activeCatDef =
      activeCategory !== 'all'
        ? MOVIE_SERIES_CATEGORIES.find((c) => c.id === activeCategory) || null
        : null;
    const selectedGenresSet =
      selectedGenres.length > 0
        ? new Set(selectedGenres.map((sg) => sg.toLowerCase()))
        : null;

    const q = debouncedSearchQuery.trim().toLowerCase();
    const genreTagMatch = q ? q.match(/^genre[:=]\s*(.+)$/i) : null;
    const genreTagTarget = genreTagMatch ? genreTagMatch[1].trim() : '';
    const yearTagMatch = q && !genreTagMatch ? q.match(/^year[:=]\s*(\d{4})$/i) : null;
    const yearTagTarget = yearTagMatch ? parseInt(yearTagMatch[1], 10) : null;
    const queryWords = q && !genreTagMatch && !yearTagMatch ? q.split(/\s+/).filter(Boolean) : [];

    const scores = new Map<string, number>();
    const filtered: MediaMetadata[] = [];

    for (let i = 0; i < safeMediaLibrary.length; i++) {
      const media = safeMediaLibrary[i];
      const idx = mediaSearchIndex.get(media.id);
      if (!idx) continue;

      if (selectedType !== 'all' && selectedType !== 'collections' && media.type !== selectedType) {
        continue;
      }

      if (originFilter !== 'all') {
        if (originFilter === 'imported' && !idx.isImported) continue;
        if (originFilter === 'curated' && idx.isImported) continue;
      }

      if (activeCatDef) {
        const matchesCategory = activeCatDef.keywords.some(
          (k) => idx.genresJoined.includes(k) || idx.overviewLower.includes(k)
        );
        if (!matchesCategory) continue;
      }

      if (selectedGenresSet) {
        let hasAnySelectedGenre = false;
        for (let gIdx = 0; gIdx < idx.genresLower.length; gIdx++) {
          if (selectedGenresSet.has(idx.genresLower[gIdx])) {
            hasAnySelectedGenre = true;
            break;
          }
        }
        if (!hasAnySelectedGenre) continue;
      }

      if (idx.yearNum !== null && (idx.yearNum < yearRange[0] || idx.yearNum > yearRange[1])) {
        continue;
      }

      if (minRating > 0 && (Number(media.rating) || 0) < minRating) {
        continue;
      }

      const personalCuration = curationMap[media.id];
      if (minPersonalRating > 0 && (personalCuration?.userRating || 0) < minPersonalRating) {
        continue;
      }
      if (selectedPersonalTag !== 'all') {
        const targetTag = selectedPersonalTag.trim().toLowerCase();
        const hasTag = (personalCuration?.customTags || []).some(
          (t) => t.trim().toLowerCase() === targetTag
        );
        if (!hasTag) continue;
      }

      if (q) {
        if (genreTagMatch) {
          const hasGenreMatch = idx.genresLower.some((g) => g.includes(genreTagTarget));
          if (!hasGenreMatch) continue;
          scores.set(media.id, 1000);
          filtered.push(media);
          continue;
        }
        if (yearTagTarget !== null) {
          if (idx.yearNum !== yearTagTarget) continue;
          scores.set(media.id, 1000);
          filtered.push(media);
          continue;
        }
        const tagMatch = (personalCuration?.customTags || []).some((t) =>
          t.toLowerCase().includes(q)
        );
        const notesMatch = (personalCuration?.personalNotes || '').toLowerCase().includes(q);
        const score = computeMediaSearchScore(q, queryWords, idx) + (tagMatch ? 450 : notesMatch ? 200 : 0);
        if (score > 0) {
          scores.set(media.id, score);
          filtered.push(media);
        }
        continue;
      }

      filtered.push(media);
    }

    return { filteredMedia: filtered, searchScoreMap: scores };
  }, [
    safeMediaLibrary,
    mediaSearchIndex,
    selectedType,
    originFilter,
    activeCategory,
    selectedGenres,
    yearRange,
    minRating,
    debouncedSearchQuery,
    curationMap,
    selectedPersonalTag,
    minPersonalRating,
  ]);

  const sortedAndFilteredMedia = useMemo(() => {
    const list = [...filteredMedia];
    const hasActiveSearch = Boolean(debouncedSearchQuery.trim());

    list.sort((a, b) => {
      if (hasActiveSearch && sortBy === 'affinity') {
        const scoreA = searchScoreMap.get(a.id) ?? 0;
        const scoreB = searchScoreMap.get(b.id) ?? 0;
        if (scoreB !== scoreA) return scoreB - scoreA;
      }

      if (sortBy === 'affinity') {
        const affA = mediaAffinityById.get(a.id)?.score ?? 0;
        const affB = mediaAffinityById.get(b.id)?.score ?? 0;
        if (affB !== affA) return affB - affA;
        const rA = a.rating || 0;
        const rB = b.rating || 0;
        if (rB !== rA) return rB - rA;
        const yA = a.year || 0;
        const yB = b.year || 0;
        if (yB !== yA) return yB - yA;
        return a.title.localeCompare(b.title);
      }

      if (indexedOrderIds && !hasActiveSearch) {
        const rankA = indexedOrderIds.get(a.id);
        const rankB = indexedOrderIds.get(b.id);
        if (rankA !== undefined && rankB !== undefined && rankA !== rankB) {
          return rankA - rankB;
        }
      }

      if (sortBy === 'rating-desc') {
        return (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title);
      }
      if (sortBy === 'year-desc') {
        return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title);
      }
      if (sortBy === 'year-asc') {
        return (a.year || 0) - (b.year || 0) || a.title.localeCompare(b.title);
      }
      if (sortBy === 'title-asc') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'title-desc') {
        return b.title.localeCompare(a.title);
      }
      if (sortBy === 'recently-added') {
        const isImportedA =
          a.id.startsWith('imported-') || a.id.startsWith('batch-') || Boolean(a.matchedFilename);
        const isImportedB =
          b.id.startsWith('imported-') || b.id.startsWith('batch-') || Boolean(b.matchedFilename);
        if (isImportedA !== isImportedB) return isImportedA ? -1 : 1;
        return (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title);
      }
      return 0;
    });

    return list;
  }, [filteredMedia, searchScoreMap, sortBy, mediaAffinityById, debouncedSearchQuery, indexedOrderIds]);

  return {
    safeMediaLibrary,
    allCount,
    seriesCount,
    moviesCount,
    albumsCount,
    importedCount,
    uncategorizedCount,
    categoryCounts,
    availableGenres,
    displayedGenreChips,
    genreAffinityMap,
    topAffinityGenres,
    totalWatchEventsCount,
    mediaAffinityById,
    sortedAndFilteredMedia,
    isIndexedQuerying,
  };
}
