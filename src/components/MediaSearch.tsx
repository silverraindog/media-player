import React, { useState, useMemo, useRef, useEffect, useCallback, Suspense, lazy } from 'react';
import { useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  RefreshCw,
  X,
} from 'lucide-react';
import { MediaMetadata, MediaType, MediaCollection, SambaConfig, EpisodeMetadata, TrackMetadata, MediaSortOption, SambaShareNode } from '../types';
import { logger } from '../utils/loggerService';
import { listMountedVolumes } from '../utils/tauriBridge';
import { globalSearchIndexer, SmartSearchSuggestion, IndexerTelemetry } from '../utils/globalSearchIndexer';
import { resolveMediaWithFallback } from '../utils/clientMediaResolver';
import { categorizeMediaWithRetry } from '../utils/metadataCategorizer';
import { isMediaUncategorized } from '../utils/mediaExtractor';
import { createRafBatcher } from '../utils/rafBatcher';
import { metadataSearchWorkerClient } from '../services/metadataSearchWorkerClient';
import { buildUnifiedCollections } from '../utils/collections';
import { VirtualizedMediaGrid } from './VirtualizedMediaGrid';
import { RecentlyAddedShelf } from './media/RecentlyAddedShelf';
import { MediaSearchSidebar } from './media/MediaSearchSidebar';
import { MediaCategoryAndGenreFilters } from './media/MediaCategoryAndGenreFilters';
import { SmartSearchSuggestionsBanner } from './media/SmartSearchSuggestionsBanner';
import { MediaResultsHeaderBar } from './media/MediaResultsHeaderBar';
import { MediaSearchEmptyState } from './media/MediaSearchEmptyState';
import { MediaSearchHeroBanner } from './media/MediaSearchHeroBanner';
import { MediaTypeFilterToolbar } from './media/MediaTypeFilterToolbar';
import { MediaCollectionsGridPanel } from './media/MediaCollectionsGridPanel';
import {
  getGenreIcon,
  computeGenreAffinitySummary,
  buildMediaAffinityMap,
} from '../utils/mediaAffinity';
import { logFullFileDiagnostics } from '../utils/fileImportDiagnostics';
const GenreAffinityModal = lazy(() =>
  import('./media/GenreAffinityModal').then((m) => ({ default: m.GenreAffinityModal }))
);
const FranchiseCollectionModal = lazy(() =>
  import('./media/FranchiseCollectionModal').then((m) => ({ default: m.FranchiseCollectionModal }))
);
import { mainThreadProfiler } from '../utils/performanceProfiler';

const WebSearchCategorizerModal = lazy(() =>
  import('./WebSearchCategorizerModal').then((m) => ({ default: m.WebSearchCategorizerModal }))
);
const BulkSubtitlesModal = lazy(() =>
  import('./BulkSubtitlesModal').then((m) => ({ default: m.BulkSubtitlesModal }))
);

interface MediaSearchProps {
  mediaLibrary: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  customCollections?: MediaCollection[];
  onPushToSamba: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
  sambaConfig: SambaConfig;
  onImportFiles?: (files: File[] | string[]) => Promise<void> | void;
  onTriggerLocalImport?: () => void;
  onSyncFromSamba?: () => void;
  onOpenManualMatch?: (rawPathOrName?: string, mediaType?: MediaType) => void;
  onSaveCategorizedMedia?: (media: MediaMetadata) => void;
  onImportMediaBatch?: (items: MediaMetadata[]) => void;
  isSyncing?: boolean;
  scanRootPath?: string;
  selectedMediaType?: 'all' | MediaType | 'collections';
  onSelectMediaType?: (type: 'all' | MediaType | 'collections') => void;
  onOpenApiDebugger?: () => void;
  onOpenClassifierModal?: () => void;
  onOpenCollectionsTab?: () => void;
  enableVirtualization?: boolean;
  onIndexedDbSearch?: (mediaType?: string, query?: string) => Promise<MediaMetadata[]>;
  initialWatchlistIds?: string[] | null;
}

import {
  CategoryDefinition,
  MOVIE_SERIES_CATEGORIES,
  FILE_TYPE_OPTIONS,
  getMediaFileExtensions,
  getSafeGenres,
  getSafeRating,
} from '../utils/mediaCategoryHelpers';
export type { CategoryDefinition };
export {
  MOVIE_SERIES_CATEGORIES,
  FILE_TYPE_OPTIONS,
  getMediaFileExtensions,
  getSafeGenres,
  getSafeRating,
};

import {
  useDebounce,
  fastBoundedLevenshtein,
  isSubsequenceMatch,
  computeTitleAcronyms,
  MediaSearchIndexRecord,
  computeMediaSearchScore,
  UniverseCollection,
} from '../utils/mediaSearchHelpers';
export type { MediaSearchIndexRecord, UniverseCollection };
export {
  useDebounce,
  fastBoundedLevenshtein,
  isSubsequenceMatch,
  computeTitleAcronyms,
  computeMediaSearchScore,
};

const RECENT_CARD_VARIANTS = {
  rest: { y: 0 },
  hover: { y: -3 },
};
const CARD_VARIANTS_REDUCED = {
  rest: { y: 0 },
  hover: { y: 0 },
};
const MEDIA_CARD_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };
const POSTER_IMG_VARIANTS = {
  rest: { scale: 1 },
  hover: { scale: 1.05 },
};
const POSTER_IMG_VARIANTS_REDUCED = {
  rest: { scale: 1 },
  hover: { scale: 1 },
};
const POSTER_IMG_TRANSITION = { duration: 0.25, ease: [0.16, 1, 0.3, 1] as const };

export const MediaSearch: React.FC<MediaSearchProps> = React.memo(({
  mediaLibrary = [],
  sambaTree,
  customCollections = [],
  onPushToSamba,
  onOpenDetails,
  onOpenInNfoStudio,
  onPlayMedia,
  sambaConfig,
  scanRootPath,
  onImportFiles,
  onTriggerLocalImport,
  onSyncFromSamba,
  onOpenManualMatch,
  onSaveCategorizedMedia,
  onImportMediaBatch,
  isSyncing = false,
  selectedMediaType,
  onSelectMediaType,
  onOpenApiDebugger,
  onOpenClassifierModal,
  onOpenCollectionsTab,
  enableVirtualization = true,
  onIndexedDbSearch,
  initialWatchlistIds,
}) => {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const mediaLibraryRef = useRef<MediaMetadata[]>(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;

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
        posterUrl: m.posterUrl || 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80',
        overview: m.overview || '',
        recommendedFolderStructure: m.recommendedFolderStructure || '',
      };
    });
    return changed ? mapped : mediaLibrary;
  }, [mediaLibrary]);

  const [rawSearchInput, setRawSearchInput] = useState('');
  // Debounce search input by 300ms to throttle API queries to local database & heavy indexer
  const debouncedSearchQuery = useDebounce(rawSearchInput, 300);
  const isDebouncing = rawSearchInput.trim() !== debouncedSearchQuery.trim();
  const searchQuery = rawSearchInput;
  const setSearchQuery = setRawSearchInput;

  // Dropdown filter state for MediaType
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const typeDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(event.target as Node)) {
        setIsTypeDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);



  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [genreSearchInput, setGenreSearchInput] = useState<string>('');
  const [showAllGenreChips, setShowAllGenreChips] = useState<boolean>(false);
  const [selectedFileType, setSelectedFileType] = useState<string>('all');
  const [internalSelectedType, setInternalSelectedType] = useState<'all' | MediaType | 'collections'>('all');
  const selectedType = selectedMediaType !== undefined ? selectedMediaType : internalSelectedType;
  const setSelectedType = (type: 'all' | MediaType | 'collections') => {
    setInternalSelectedType(type);
    if (onSelectMediaType) {
      onSelectMediaType(type);
    }
  };
  const [originFilter, setOriginFilter] = useState<'all' | 'imported' | 'curated'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [pushedIds, setPushedIds] = useState<Record<string, boolean>>({});
  const [savedDbIds, setSavedDbIds] = useState<Record<string, boolean>>({});
  const [isDragging, setIsDragging] = useState(false);
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});
  const toggleExpandCard = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedCardIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  // Watchlist state (persisted via SQLite)
  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const watchlistIdsRef = useRef<Set<string>>(watchlistIds);
  watchlistIdsRef.current = watchlistIds;

  // Recently Added state (loaded from SQLite)
  const [recentlyAdded, setRecentlyAdded] = useState<MediaMetadata[]>([]);
  const [isRecentLoading, setIsRecentLoading] = useState(false);
  const recentScrollRef = useRef<HTMLDivElement>(null);

  // Web Search Categorizer Modal State
  const [isCategorizerModalOpen, setIsCategorizerModalOpen] = useState(false);
  const [isBulkSubtitlesModalOpen, setIsBulkSubtitlesModalOpen] = useState(false);
  const [categorizerInitialQuery, setCategorizerInitialQuery] = useState('');
  const [categorizerInitialType, setCategorizerInitialType] = useState<MediaType | 'all'>('all');
  const [isBatchCategorizing, setIsBatchCategorizing] = useState(false);
  const [batchCategorizeSuccess, setBatchCategorizeSuccess] = useState<string | null>(null);
  const [retryBanner, setRetryBanner] = useState<{
    message: string;
    source: 'recent' | 'watchlist' | 'history' | 'batch' | 'uncategorized';
    retryAction: () => void;
  } | null>(null);

  // Watched / Unwatched persistent history check & Genre Affinity
  const [watchedItemsMap, setWatchedItemsMap] = useState<Record<string, { isCompleted: boolean; progress: number }>>({});
  const watchedItemsMapRef = useRef(watchedItemsMap);
  watchedItemsMapRef.current = watchedItemsMap;
  const selectedTypeRef = useRef(selectedType);
  selectedTypeRef.current = selectedType;
  const [rawHistory, setRawHistory] = useState<any[]>([]);
  const [sortBy, setSortBy] = useState<MediaSortOption>('affinity');
  const [showAffinityBreakdownModal, setShowAffinityBreakdownModal] = useState(false);

  // Global Search & Discovery Indexer State
  const [smartSuggestions, setSmartSuggestions] = useState<SmartSearchSuggestion[]>([]);
  const [isSmartSearching, setIsSmartSearching] = useState(false);
  const [indexerTelemetry, setIndexerTelemetry] = useState<IndexerTelemetry>(globalSearchIndexer.getTelemetry());

  // Background indexing synchronization
  useEffect(() => {
    globalSearchIndexer.scheduleBackgroundIndexing(mediaLibrary, sambaTree);
  }, [mediaLibrary, sambaTree]);

  // Subscribe to telemetry updates
  useEffect(() => {
    return globalSearchIndexer.subscribe(() => {
      setIndexerTelemetry(globalSearchIndexer.getTelemetry());
    });
  }, []);

  // Trigger Smart Search when debounced search query changes (throttling API / SQLite lookups)
  useEffect(() => {
    const q = debouncedSearchQuery.trim();
    if (!q || q.length < 2) {
      setSmartSuggestions([]);
      setIsSmartSearching(false);
      return;
    }

    let isCancelled = false;
    const searchAbort = new AbortController();
    setIsSmartSearching(true);

    const timer = setTimeout(async () => {
      try {
        const [res] = await Promise.all([
          globalSearchIndexer.performSmartSearch(
            q,
            selectedType === 'collections' ? 'all' : selectedType,
            searchAbort.signal
          ),
          q.length >= 2 && onIndexedDbSearch
            ? onIndexedDbSearch(selectedType === 'collections' ? 'all' : selectedType, q).catch(() => [])
            : Promise.resolve([]),
        ]);
        if (!isCancelled) {
          setSmartSuggestions(res.suggestions);
        }
      } catch (err) {
        if (!isCancelled) {
          console.warn('Smart search non-fatal error:', err);
        }
      } finally {
        if (!isCancelled) {
          setIsSmartSearching(false);
        }
      }
    }, 100);

    return () => {
      isCancelled = true;
      searchAbort.abort();
      clearTimeout(timer);
    };
  }, [debouncedSearchQuery, selectedType, onIndexedDbSearch]);

  const readResponseError = async (res: Response): Promise<string> => {
    try {
      const payload = await res.json();
      const detail = payload?.error || payload?.message || payload?.details;
      if (detail) return String(detail);
    } catch (parseErr) {
      console.warn('[MediaSearch] Failed parsing error response JSON:', parseErr);
    }
    return `HTTP ${res.status}`;
  };

  const formatRetryDetail = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || '');
    const trimmed = raw.trim();
    return trimmed ? ` (${trimmed})` : '';
  };

  const fetchWatchStatus = useCallback(async (isCancelledRef?: { cancelled: boolean }) => {
    try {
      const res = await fetch('/api/db/history?limit=500');
      if (!res.ok) {
        throw new Error(await readResponseError(res));
      }
      const data = await res.json();
      if (!isCancelledRef?.cancelled && data.success && Array.isArray(data.history)) {
        setRawHistory(data.history);
        const map: Record<string, { isCompleted: boolean; progress: number }> = {};
        data.history.forEach((h: any) => {
          const isComp = h.is_completed || (h.progress_percentage || 0) >= 90;
          if (h.media_id) {
            map[h.media_id] = { isCompleted: isComp, progress: h.progress_percentage || 0 };
          }
          if (h.title) {
            map[h.title.toLowerCase()] = { isCompleted: isComp, progress: h.progress_percentage || 0 };
          }
        });
        setWatchedItemsMap(map);
        setRetryBanner((prev) => (prev?.source === 'history' ? null : prev));
      }
    } catch (err) {
      console.warn('Failed to load watch status badges:', err);
      if (!isCancelledRef?.cancelled) {
        setRetryBanner({
          source: 'history',
          message: `Could not load watch history badges from the local database.${formatRetryDetail(err)}`,
          retryAction: () => {
            void fetchWatchStatus();
          },
        });
      }
    }
  }, []);

  useEffect(() => {
    const token = { cancelled: false };
    void fetchWatchStatus(token);
    return () => {
      token.cancelled = true;
    };
  }, [fetchWatchStatus]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const diagnosticFileInputRef = useRef<HTMLInputElement>(null);
  const [isDiagnosticImportArmed, setIsDiagnosticImportArmed] = useState(false);
  const [activeCollectionTab, setActiveCollectionTab] = useState<'all' | 'collections' | 'movie' | 'series' | 'album'>('all');
  const [selectedUniverseModal, setSelectedUniverseModal] = useState<UniverseCollection | null>(null);
  const [collectionsComputeReady, setCollectionsComputeReady] = useState(() => selectedType === 'collections');

  useEffect(() => {
    if (selectedType === 'collections') {
      setCollectionsComputeReady(true);
      setActiveCollectionTab('collections');
    } else if (selectedType === 'movie' || selectedType === 'series' || selectedType === 'album') {
      setActiveCollectionTab(selectedType);
    } else {
      setActiveCollectionTab((prev) => (prev === 'collections' ? 'collections' : 'all'));
    }
  }, [selectedType]);

  // Defer heavy collection/franchise scanning on mount when user is viewing default All Media grid
  useEffect(() => {
    if (collectionsComputeReady) return;
    let idleId: number | null = null;
    const timerId = window.setTimeout(() => {
      const enable = () => setCollectionsComputeReady(true);
      if ('requestIdleCallback' in window) {
        idleId = (window as any).requestIdleCallback(enable, { timeout: 1500 });
      } else {
        enable();
      }
    }, 250);
    return () => {
      window.clearTimeout(timerId);
      if (idleId !== null && 'cancelIdleCallback' in window) {
        (window as any).cancelIdleCallback(idleId);
      }
    };
  }, [collectionsComputeReady]);

  const universeCollections = useMemo(() => {
    if (!collectionsComputeReady) return [];
    return buildUnifiedCollections(safeMediaLibrary, customCollections, sambaTree);
  }, [collectionsComputeReady, safeMediaLibrary, customCollections, sambaTree]);

  // Determine Min and Max Year across library
  const { minLibraryYear, maxLibraryYear } = useMemo(() => {
    const years = mediaLibrary.map((m) => m.year).filter((y): y is number => Boolean(y) && !isNaN(y));
    const min = years.length > 0 ? Math.min(...years) : 1970;
    const max = years.length > 0 ? Math.max(...years) : 2026;
    return { minLibraryYear: Math.min(min, 1970), maxLibraryYear: Math.max(max, 2026) };
  }, [mediaLibrary]);

  // Date-range slider state
  const [yearRange, setYearRange] = useState<[number, number]>([1970, 2026]);

  // Sync year range bounds when library updates
  useEffect(() => {
    setYearRange([minLibraryYear, maxLibraryYear]);
  }, [minLibraryYear, maxLibraryYear]);

  const fetchWatchlist = useCallback(async (isCancelledRef?: { cancelled: boolean }) => {
    try {
      const res = await fetch('/api/db/watchlist');
      if (!res.ok) {
        throw new Error(await readResponseError(res));
      }
      const data = await res.json();
      if (!isCancelledRef?.cancelled && data.success && Array.isArray(data.watchlist)) {
        const idSet = new Set<string>(data.watchlist.map((item: any) => item.media_id));
        setWatchlistIds(idSet);
        setRetryBanner((prev) => (prev?.source === 'watchlist' ? null : prev));
      }
    } catch (err) {
      console.error('Failed to load watchlist from SQLite:', err);
      if (!isCancelledRef?.cancelled) {
        setRetryBanner({
          source: 'watchlist',
          message: `Could not load your saved watchlist from the local database.${formatRetryDetail(err)}`,
          retryAction: () => {
            void fetchWatchlist();
          },
        });
      }
    }
  }, []);

  // Sync Watchlist IDs from parent hydration prop or fallback to SQLite on standalone mount
  useEffect(() => {
    if (Array.isArray(initialWatchlistIds)) {
      setWatchlistIds(new Set(initialWatchlistIds));
      return;
    }
    if (initialWatchlistIds === null) {
      return;
    }
    const token = { cancelled: false };
    void fetchWatchlist(token);
    return () => {
      token.cancelled = true;
    };
  }, [initialWatchlistIds, fetchWatchlist]);

  // Fetch Top Recently Added from SQLite using ref-backed library lookup for callback stability
  const fetchRecentMedia = useCallback(async () => {
    setIsRecentLoading(true);
    try {
      const res = await fetch('/api/db/media/recent?limit=20');
      if (!res.ok) {
        throw new Error(await readResponseError(res));
      }
      const data = await res.json();
      if (data.success && Array.isArray(data.items)) {
        const currentLibrary = mediaLibraryRef.current || [];
        const byId = new Map<string, MediaMetadata>();
        const byTitle = new Map<string, MediaMetadata>();
        for (const m of currentLibrary) {
          byId.set(m.id, m);
          if (m.title) byTitle.set(m.title.toLowerCase(), m);
        }

        // Map SQLite db rows to MediaMetadata
        const mapped: MediaMetadata[] = data.items.map((row: any) => {
          const existing =
            byId.get(row.id) ||
            (row.title ? byTitle.get(String(row.title).toLowerCase()) : undefined);
          if (existing) return existing;

          let parsedGenres: string[] = [];
          try {
            parsedGenres = JSON.parse(row.genres || '[]');
          } catch (parseErr) {
            console.warn('[MediaSearch] Failed parsing recent item genres JSON:', parseErr);
            parsedGenres = row.genres ? row.genres.split(',').map((g: string) => g.trim()) : [];
          }

          return {
            id: row.id,
            title: row.title,
            originalTitle: row.original_title,
            type: row.media_type as MediaType,
            year: row.year || 2024,
            rating: row.rating || 8.5,
            posterUrl: row.poster_url || 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=800&auto=format&fit=crop&q=80',
            fanartUrl: row.fanart_url,
            overview: row.synopsis || 'Recently added media title',
            genres: parsedGenres.length > 0 ? parsedGenres : ['Drama'],
            recommendedFolderStructure: row.recommended_folder || `Media/${row.title}/`,
            source: 'sqlite-recent',
          };
        });
        setRecentlyAdded(mapped);
        setRetryBanner((prev) => (prev?.source === 'recent' ? null : prev));
      }
    } catch (err) {
      console.error('Failed to fetch recent media from SQLite:', err);
      setRetryBanner({
        source: 'recent',
        message: `Failed to load recently added titles from the local database.${formatRetryDetail(err)}`,
        retryAction: () => {
          void fetchRecentMedia();
        },
      });
    } finally {
      setIsRecentLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchRecentMedia();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mediaLibrary.length, fetchRecentMedia]);

  // Toggle item in Watchlist (stored in SQLite)
  const toggleWatchlist = useCallback(async (media: MediaMetadata, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const isCurrentlySaved = watchlistIdsRef.current.has(media.id);
    setWatchlistIds((prev) => {
      const nextSet = new Set(prev);
      if (isCurrentlySaved) {
        nextSet.delete(media.id);
      } else {
        nextSet.add(media.id);
      }
      return nextSet;
    });

    try {
      const res = await fetch('/api/db/watchlist/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaId: media.id,
          title: media.title,
          mediaType: media.type,
          year: media.year,
          rating: media.rating,
          posterUrl: media.posterUrl,
          genres: JSON.stringify(media.genres),
          synopsis: media.overview,
        }),
      });
      if (!res.ok) {
        throw new Error(await readResponseError(res));
      }
      setRetryBanner((prev) => (prev?.source === 'watchlist' ? null : prev));
    } catch (err) {
      console.error('Failed to toggle watchlist in DB:', err);
      setWatchlistIds((prev) => {
        const reverted = new Set(prev);
        if (isCurrentlySaved) {
          reverted.add(media.id);
        } else {
          reverted.delete(media.id);
        }
        return reverted;
      });
      setRetryBanner({
        source: 'watchlist',
        message: `Could not update watchlist for "${media.title}".${formatRetryDetail(err)}`,
        retryAction: () => {
          void toggleWatchlist(media);
        },
      });
    }
  }, []);

  // File Integrity verification state
  const [fileIntegrityMap, setFileIntegrityMap] = useState<Record<string, 'verifying' | 'reachable' | 'corrupted'>>({});

  const verifyFileIntegrity = useCallback(async (media: MediaMetadata, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'verifying' }));

    logger.info(`Starting File Integrity verification check for "${media.title}"...`, 'Database');

    try {
      let vols: string[] = [];
      try {
        vols = await listMountedVolumes();
      } catch (err) {
        console.warn('Failed to query mounted volumes in verifyFileIntegrity:', err);
      }

      if (!vols || vols.length === 0) {
        vols = ['/Volumes/media', '/mnt/media', '/Volumes/share', '/Volumes/disk1', '/Volumes'];
      }

      const cleanTitle = (media.title || '').trim();
      const year = media.year;
      const mediaType = media.type || 'series';

      const titleVariants: string[] = [cleanTitle];
      if (year) titleVariants.push(`${cleanTitle} (${year})`);
      const noBrackets = cleanTitle.replace(/\s*\([^)]*\)/g, '').trim();
      if (noBrackets && noBrackets !== cleanTitle) {
        titleVariants.push(noBrackets);
        if (year) titleVariants.push(`${noBrackets} (${year})`);
      }

      const categories = [
        'series', 'tv shows', 'tv', 'shows', 'movies', 'music', 'comedy', "comedy's", 'comedy’s',
        'drama', 'dramas', 'action', 'thriller', 'terror', 'horror', 'scifi', 'sci-fi', ''
      ];

      const candidates: string[] = [];

      // Add normalized direct paths from media (replacing TV Shows with series)
      const rawPaths = [
        media.folderPath,
        media.playbackUrl,
        media.recommendedFolderStructure,
      ].filter(Boolean) as string[];

      for (const p of rawPaths) {
        const normalized = p.replace(/\\/g, '/').replace(/^TV Shows\//i, 'series/').replace(/\/TV Shows\//i, '/series/');
        candidates.push(normalized);

        const cleanRel = normalized.replace(/^[/\\]+/, '');
        for (const vol of vols) {
          const normVol = vol.replace(/\\/g, '/');
          candidates.push(`${normVol}/${cleanRel}`);
        }
      }

      // Generate systematic candidates across volumes and categories
      for (const vol of vols) {
        if (!vol) continue;
        const normVol = vol.replace(/\\/g, '/');
        for (const cat of categories) {
          for (const tVar of titleVariants) {
            const parts = [normVol];
            if (cat) parts.push(cat);
            parts.push(tVar);
            if (mediaType === 'series') parts.push('Season 01');

            candidates.push(parts.join('/'));
          }
        }
      }

      const uniqueCandidates = Array.from(new Set(candidates)).filter(Boolean);

      logger.debug(`[File Integrity] Probing ${uniqueCandidates.length} candidate paths for "${media.title}"...`, 'Database');

      const response = await fetch('/api/samba/verify-paths', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: uniqueCandidates }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.exists && data.verifiedPath) {
          logger.success(
            `[File Integrity] File Verified & Accessible for "${media.title}" at: ${data.verifiedPath}`,
            'Database',
            { verifiedPath: data.verifiedPath }
          );
          setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'reachable' }));
          return;
        }
      }

      logger.warn(
        `[File Integrity] Path unreachable on local system for "${media.title}". Checked ${uniqueCandidates.length} candidate paths.`,
        'Database',
        { testedPaths: uniqueCandidates.slice(0, 10) }
      );
      setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'corrupted' }));
    } catch (err: any) {
      logger.error(`[File Integrity] Check error for "${media.title}": ${err?.message || err}`, 'Database');
      setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'corrupted' }));
    }
  }, []);
  const toggleWatchedStatus = useCallback(async (media: MediaMetadata, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const watchInfo = watchedItemsMapRef.current[media.id] || watchedItemsMapRef.current[media.title.toLowerCase()];
    const isCurrentlyWatched = watchInfo?.isCompleted;
    const nextWatched = !isCurrentlyWatched;

    setWatchedItemsMap((prev) => ({
      ...prev,
      [media.id]: { isCompleted: nextWatched, progress: nextWatched ? 100 : 0 },
      [media.title.toLowerCase()]: { isCompleted: nextWatched, progress: nextWatched ? 100 : 0 },
    }));

    try {
      await fetch('/api/db/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_id: media.id,
          media_type: media.type,
          title: media.title,
          poster_url: media.posterUrl,
          duration_seconds: 7200,
          playback_position_seconds: nextWatched ? 7200 : 0,
          progress_percentage: nextWatched ? 100 : 0,
          is_completed: nextWatched ? 1 : 0,
        }),
      });
    } catch (err) {
      console.error('Failed to update watched status in DB:', err);
    }
  }, []);


  // Compute live counts across the library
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

  // Compute category counts for Movies & Series in a single pass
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

  // Extract all available genres with item counts directly from safeMediaLibrary state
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

  // Dynamic filter chips to display based on search filter & expand state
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

  // Handle multi-select genre toggle
  const handleToggleGenre = (genreName: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreName) ? prev.filter((g) => g !== genreName) : [...prev, genreName]
    );
  };

  const handleSelectAllGenres = () => {
    setSelectedGenres(availableGenres.map((g) => g.name));
  };

  const handleClearAllGenres = () => {
    setSelectedGenres([]);
  };

  // Calculate Genre Affinity from Watch History Data
  const { genreAffinityMap, topAffinityGenres, maxPossibleAffinityScore, totalWatchEventsCount } = useMemo(
    () => computeGenreAffinitySummary(rawHistory, safeMediaLibrary),
    [rawHistory, safeMediaLibrary]
  );

  // Precompute affinity map once per library/history change instead of per card render
  const mediaAffinityById = useMemo(
    () => buildMediaAffinityMap(safeMediaLibrary, genreAffinityMap, maxPossibleAffinityScore, topAffinityGenres),
    [safeMediaLibrary, genreAffinityMap, maxPossibleAffinityScore, topAffinityGenres]
  );

  // Memoized Search Index for safeMediaLibrary
  // Normalizes titles, genres, overviews, tokens, acronyms once per library update to eliminate allocation churn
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

  // Filter items based on type, origin, category, multi-genres, date-range, and fuzzy debounced search query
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

      // 1. Type filter
      if (selectedType !== 'all' && selectedType !== 'collections' && media.type !== selectedType) {
        continue;
      }

      // 2. Origin filter
      if (originFilter !== 'all') {
        if (originFilter === 'imported' && !idx.isImported) continue;
        if (originFilter === 'curated' && idx.isImported) continue;
      }

      // 3. Category filter (Sci-Fi, Drama, Comedy, Action, etc.) using precomputed index
      if (activeCatDef) {
        const matchesCategory = activeCatDef.keywords.some(
          (k) => idx.genresJoined.includes(k) || idx.overviewLower.includes(k)
        );
        if (!matchesCategory) continue;
      }

      // 4. Multi-select Genre Filter: Matches if media has ANY of the selected genres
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

      // 5. Date-Range Slider Filter
      if (idx.yearNum !== null) {
        if (idx.yearNum < yearRange[0] || idx.yearNum > yearRange[1]) {
          continue;
        }
      }

      // 6. Debounced Fuzzy Search Query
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

        const score = computeMediaSearchScore(q, queryWords, idx);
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
    debouncedSearchQuery,
  ]);

  // Apply Sort to Filtered Media directly in useMemo with fuzzy search relevance ranking
  const sortedAndFilteredMedia = useMemo(() => {
    const list = [...filteredMedia];
    const hasActiveSearch = Boolean(debouncedSearchQuery.trim());

    list.sort((a, b) => {
      // When searching and user is on default "affinity" sort, prioritize fuzzy search match score!
      if (hasActiveSearch && sortBy === 'affinity') {
        const scoreA = searchScoreMap.get(a.id) ?? 0;
        const scoreB = searchScoreMap.get(b.id) ?? 0;
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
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

      if (sortBy === 'affinity') {
        const affA = mediaAffinityById.get(a.id)?.score ?? 0;
        const affB = mediaAffinityById.get(b.id)?.score ?? 0;
        if (affB !== affA) {
          return affB - affA;
        }
        const rA = a.rating || 0;
        const rB = b.rating || 0;
        if (rB !== rA) return rB - rA;
        const yA = a.year || 0;
        const yB = b.year || 0;
        if (yB !== yA) return yB - yA;
        return a.title.localeCompare(b.title);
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
  }, [filteredMedia, searchScoreMap, sortBy, mediaAffinityById, debouncedSearchQuery]);

  const handleSelectGenreOrCategory = useCallback((g: string) => {
    const matchedCat = MOVIE_SERIES_CATEGORIES.find((c) =>
      c.keywords.some((k) => g.toLowerCase().includes(k))
    );
    if (matchedCat) {
      setActiveCategory(matchedCat.id);
    } else {
      handleToggleGenre(g);
    }
  }, []);

  const handleSaveToSqlite = useCallback(async (media: MediaMetadata) => {
    try {
      const res = await fetch('/api/db/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(media),
      });
      if (res.ok) {
        setSavedDbIds((prev) => ({ ...prev, [media.id]: true }));
        setTimeout(() => {
          setSavedDbIds((prev) => ({ ...prev, [media.id]: false }));
        }, 3000);
        fetchRecentMedia();
      }
    } catch (err) {
      console.error('Failed to save to SQLite:', err);
    }
  }, [fetchRecentMedia]);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;

    // Check if query is already matched in our current dynamic library
    const matched = mediaLibrary.filter((m) =>
      m.title.toLowerCase().includes(query.toLowerCase())
    );

    if (matched.length === 0) {
      // Open Web Search Categorizer Modal to fetch rich metadata directly from web
      setCategorizerInitialQuery(query);
      setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
      setIsCategorizerModalOpen(true);
    }
  };

  const handleApplySuggestion = (s: SmartSearchSuggestion) => {
    setSearchQuery(s.title);
    if (s.type) {
      setSelectedType(s.type);
    }
    if (s.preloadedMetadata && onSaveCategorizedMedia) {
      const exists = mediaLibrary.some((m) => m.id === s.preloadedMetadata!.id || m.title.toLowerCase() === s.title.toLowerCase());
      if (!exists) {
        onSaveCategorizedMedia(s.preloadedMetadata);
      }
    }
  };

  const handleInspectSuggestion = (s: SmartSearchSuggestion) => {
    if (s.preloadedMetadata) {
      onOpenDetails(s.preloadedMetadata);
    } else {
      handleOpenCategorizerForTitle(s.title, s.type);
    }
  };

  const handleOpenCategorizerForTitle = useCallback((title: string, type?: MediaType) => {
    const trace = mainThreadProfiler.traceNavigation('MediaSearch', 'open-web-categorizer', { title });
    const curType = selectedTypeRef.current;
    setCategorizerInitialQuery(title);
    setCategorizerInitialType(type || (curType !== 'all' && curType !== 'collections' ? curType : 'all'));
    setIsCategorizerModalOpen(true);
    trace.endSync();
  }, []);

  const handleCloseCategorizerModal = useCallback(() => {
    setIsCategorizerModalOpen(false);
  }, []);

  const handleSaveFromCategorizer = useCallback(
    (media: MediaMetadata) => {
      onSaveCategorizedMedia?.(media);
    },
    [onSaveCategorizedMedia]
  );

  const handleManualMatchFromCategorizer = useCallback(
    (media: MediaMetadata) => {
      setIsCategorizerModalOpen(false);
      onOpenManualMatch?.(media.title, media.type);
    },
    [onOpenManualMatch]
  );

  const handleBatchCategorizeAll = async () => {
    if (isBatchCategorizing) return;
    setIsBatchCategorizing(true);
    setBatchCategorizeSuccess(null);

    const batchFlusher = createRafBatcher<MediaMetadata>(
      (chunk) => {
        React.startTransition(() => {
          if (onImportMediaBatch) {
            onImportMediaBatch(chunk);
          } else if (onSaveCategorizedMedia) {
            chunk.forEach((item) => onSaveCategorizedMedia(item));
          }
        });
      },
      { maxPerFrame: 40, minIntervalMs: 120 }
    );

    try {
      const libraryToCategorize = mediaLibrary;
      if (libraryToCategorize.length === 0) {
        setIsBatchCategorizing(false);
        return;
      }

      const titles = libraryToCategorize.map((m) => ({ title: m.title, type: m.type }));

      // Attempt Batch API
      const res = await fetch('/api/metadata/batch-categorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: titles }),
      });

      const contentType = res.headers.get('content-type') || '';

      // If we got HTML (SPA fallback), we must engage individual sequential resolution fallback
      if (contentType.includes('text/html') || !res.ok) {
        console.warn('[MediaSearch] Batch API failed or returned HTML. Engaging individual resolution fallback.');
        let successCount = 0;

        // Loop through and resolve one by one with the resilient knowledge engine
        for (const item of mediaLibrary) {
          try {
            const resolved = await resolveMediaWithFallback(item.title, item.type, item.year);
            if (resolved) {
              batchFlusher.push({
                ...item,
                ...resolved,
                id: item.id,
                title: item.title,
                status: 'categorized',
              });
              successCount++;
            }
          } catch (itemErr) {
            console.warn(`Failed to resolve ${item.title} during fallback:`, itemErr);
          }
          await new Promise((r) => setTimeout(r, 20));
        }
        batchFlusher.flushNow();

        setBatchCategorizeSuccess(`Resilient Fallback: Categorized ${successCount} items!`);
        setTimeout(() => setBatchCategorizeSuccess(null), 4000);
        return;
      }

      const data = await res.json();
      if (data.success && Array.isArray(data.results)) {
        // Offload title matching to Web Worker when available, falling back to O(1) Map lookup
        const mediaById = new Map<string, MediaMetadata>();
        for (let i = 0; i < mediaLibrary.length; i++) {
          mediaById.set(mediaLibrary[i].id, mediaLibrary[i]);
        }

        const workerMatched = await metadataSearchWorkerClient.matchBatchResults(mediaLibrary, data.results);
        if (workerMatched !== null) {
          for (let i = 0; i < workerMatched.length; i++) {
            const { id, resultIndex } = workerMatched[i];
            const match = mediaById.get(id);
            const resItem = data.results[resultIndex];
            if (match && resItem) {
              batchFlusher.push({
                ...match,
                genres: Array.from(new Set([...(match.genres || []), ...(resItem.genres || [])])),
                year: resItem.year || match.year,
                rating: resItem.rating || match.rating,
                overview: resItem.overview || match.overview,
                posterUrl: resItem.posterUrl || match.posterUrl,
                status: 'categorized',
              });
            }
          }
        } else {
          const mediaByTitleLower = new Map<string, MediaMetadata>();
          for (let i = 0; i < mediaLibrary.length; i++) {
            const m = mediaLibrary[i];
            const key = (m.title || '').toLowerCase();
            if (key && !mediaByTitleLower.has(key)) {
              mediaByTitleLower.set(key, m);
            }
          }

          for (let i = 0; i < data.results.length; i++) {
            const resItem = data.results[i];
            const matchKey = (resItem.originalInput || resItem.title || '').toLowerCase();
            const match = mediaByTitleLower.get(matchKey);
            if (match) {
              batchFlusher.push({
                ...match,
                genres: Array.from(new Set([...(match.genres || []), ...(resItem.genres || [])])),
                year: resItem.year || match.year,
                rating: resItem.rating || match.rating,
                overview: resItem.overview || match.overview,
                posterUrl: resItem.posterUrl || match.posterUrl,
                status: 'categorized',
              });
            }
          }
        }

        batchFlusher.flushNow();
        setBatchCategorizeSuccess(`Auto-categorized ${data.results.length} titles via web database!`);
        setTimeout(() => setBatchCategorizeSuccess(null), 4000);
      }
    } catch (err) {
      console.error('Batch categorize error:', err);
      // Final attempt: fallback to local resolver if everything else fails
      let successCount = 0;

      for (const item of mediaLibrary) {
        try {
          const resolved = await resolveMediaWithFallback(item.title, item.type, item.year);
          if (resolved) {
            batchFlusher.push({
              ...item,
              ...resolved,
              id: item.id,
              title: item.title,
              status: 'categorized',
            });
            successCount++;
          }
        } catch (itemErr) {
          console.warn(`Failed to resolve ${item.title} during hard catch fallback:`, itemErr);
        }
        await new Promise((r) => setTimeout(r, 20));
      }
      batchFlusher.flushNow();
      setBatchCategorizeSuccess(`Local Fallback: Categorized ${successCount} items!`);
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
      if (successCount === 0 && mediaLibrary.length > 0) {
        setRetryBanner({
          source: 'batch',
          message: 'Batch metadata categorization could not reach web providers.',
          retryAction: () => {
            void handleBatchCategorizeAll();
          },
        });
      }
    } finally {
      batchFlusher.cancel();
      setIsBatchCategorizing(false);
    }
  };

  const [isCategorizingUncategorized, setIsCategorizingUncategorized] = useState(false);

  const handleCategorizeUncategorized = async () => {
    if (isCategorizingUncategorized) return;
    const uncategorizedItems = mediaLibrary.filter(isMediaUncategorized);

    if (uncategorizedItems.length === 0) {
      setBatchCategorizeSuccess('All library items are already categorized!');
      setTimeout(() => setBatchCategorizeSuccess(null), 3000);
      return;
    }

    setIsCategorizingUncategorized(true);
    setBatchCategorizeSuccess(null);
    let successCount = 0;
    const batchFlusher = createRafBatcher<MediaMetadata>(
      (chunk) => {
        React.startTransition(() => {
          if (onImportMediaBatch) {
            onImportMediaBatch(chunk);
          } else if (onSaveCategorizedMedia) {
            chunk.forEach((m) => onSaveCategorizedMedia(m));
          }
        });
      },
      { maxPerFrame: 40, minIntervalMs: 120 }
    );

    try {
      for (const item of uncategorizedItems) {
        try {
          const result = await categorizeMediaWithRetry(
            item.title,
            item.type,
            item.year,
            { maxRetries: 1, initialDelayMs: 200, timeoutMs: 4000 }
          );
          if (result) {
            batchFlusher.push({
              ...item,
              ...result,
              id: item.id,
              title: item.title,
              status: 'categorized',
            });
            successCount++;
          }
        } catch (itemErr) {
          console.warn(`[MediaSearch] Failed to categorize "${item.title}":`, itemErr);
        }
        // Yield to the event loop between items so the browser repaints and stays responsive
        await new Promise((r) => setTimeout(r, 20));
      }
      batchFlusher.flushNow();
      setBatchCategorizeSuccess(`Categorized ${successCount} uncategorized items successfully!`);
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
      setRetryBanner((prev) => (prev?.source === 'uncategorized' ? null : prev));
    } catch (err) {
      console.error('[MediaSearch] Categorize uncategorized error:', err);
      setBatchCategorizeSuccess('Categorization finished with some warnings.');
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
      setRetryBanner({
        source: 'uncategorized',
        message: 'Categorizing uncategorized items ran into network or provider errors.',
        retryAction: () => {
          void handleCategorizeUncategorized();
        },
      });
    } finally {
      batchFlusher.cancel();
      setIsCategorizingUncategorized(false);
    }
  };

  const handlePresetClick = (presetQuery: string, type: MediaType) => {
    setSearchQuery(presetQuery);
    setSelectedType(type);
  };

  const handlePush = useCallback((media: MediaMetadata) => {
    onPushToSamba(media);
    setPushedIds((prev) => ({ ...prev, [media.id]: true }));
    setTimeout(() => {
      setPushedIds((prev) => ({ ...prev, [media.id]: false }));
    }, 3000);
  }, [onPushToSamba]);

  // Horizontal scroll controls for Recently Added section
  const scrollRecent = (direction: 'left' | 'right') => {
    if (recentScrollRef.current) {
      const scrollAmount = direction === 'left' ? -320 : 320;
      recentScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  // Drag and drop handler
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files) as File[];
      if (isDiagnosticImportArmed) {
        logFullFileDiagnostics('dropped', filesArray, e.dataTransfer);
      }
      if (onImportFiles) {
        await onImportFiles(filesArray);
      }
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files) as File[];
      if (isDiagnosticImportArmed) {
        logFullFileDiagnostics('selected', filesArray);
      }
      if (onImportFiles) {
        await onImportFiles(filesArray);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDiagnosticFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files) as File[];
      logFullFileDiagnostics('selected', filesArray);
      if (onImportFiles) {
        await onImportFiles(filesArray);
      }
      if (diagnosticFileInputRef.current) {
        diagnosticFileInputRef.current.value = '';
      }
    }
  };

  // Quick reset all filters
  const handleResetAllFilters = () => {
    setActiveCategory('all');
    setSelectedGenres([]);
    setGenreSearchInput('');
    setYearRange([minLibraryYear, maxLibraryYear]);
    setSearchQuery('');
    setSelectedType('all');
    setOriginFilter('all');
  };

  const isAnyFilterActive =
    selectedType !== 'all' ||
    activeCategory !== 'all' ||
    selectedGenres.length > 0 ||
    yearRange[0] > minLibraryYear ||
    yearRange[1] < maxLibraryYear ||
    rawSearchInput.trim().length > 0 ||
    originFilter !== 'all';

  return (
    <div className="space-y-6">
      {/* Hidden file input for file imports */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,.mkv,.mp4,.m4v,.avi,.mov,.wmv,.webm,.flv,.ts,.m2ts,.mts,.vob,.ogv,.3gp,.flac,.mp3,.m4a,.m4b,.wav,.ogg,.opus,.aac,.alac,.aiff,.iso,.img,.epub,.pdf,.cbz,.cbr"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Temporary hidden file input for Diagnostic Import */}
      <input
        ref={diagnosticFileInputRef}
        id="diagnostic-import-file-input"
        type="file"
        multiple
        className="hidden"
        onChange={handleDiagnosticFileInputChange}
      />

      {/* Web Search & Categorizer Modal (lazy-mounted when opened) */}
      {isCategorizerModalOpen && (
        <Suspense fallback={null}>
          <WebSearchCategorizerModal
            isOpen={isCategorizerModalOpen}
            onClose={handleCloseCategorizerModal}
            initialQuery={categorizerInitialQuery}
            initialType={categorizerInitialType}
            mediaLibrary={mediaLibrary}
            sambaTree={sambaTree}
            onOpenApiDebugger={onOpenApiDebugger}
            onOpenClassifierModal={onOpenClassifierModal}
            onImportMediaBatch={onImportMediaBatch}
            onSaveCategorizedMedia={handleSaveFromCategorizer}
            onPlayMedia={onPlayMedia}
            onOpenInNfoStudio={onOpenInNfoStudio}
            onOpenManualMatch={handleManualMatchFromCategorizer}
          />
        </Suspense>
      )}

      <MediaSearchHeroBanner
        isDragging={isDragging}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        allCount={allCount}
        seriesCount={seriesCount}
        moviesCount={moviesCount}
        albumsCount={albumsCount}
        importedCount={importedCount}
        originFilter={originFilter}
        onChangeOriginFilter={setOriginFilter}
        hasImportAction={Boolean(onTriggerLocalImport || onImportFiles)}
        onTriggerImport={() => {
          if (onTriggerLocalImport) {
            onTriggerLocalImport();
          } else {
            fileInputRef.current?.click();
          }
        }}
        isDiagnosticImportArmed={isDiagnosticImportArmed}
        onTriggerDiagnosticImport={() => {
          setIsDiagnosticImportArmed(true);
          console.info('[Diagnostic Import] Armed: logging full File properties before parsing (select files now or drop files onto the banner / button).');
          diagnosticFileInputRef.current?.click();
        }}
        onDiagnosticDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDiagnosticDrop={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          setIsDiagnosticImportArmed(true);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const filesArray = Array.from(e.dataTransfer.files) as File[];
            logFullFileDiagnostics('dropped', filesArray, e.dataTransfer);
            if (onImportFiles) {
              await onImportFiles(filesArray);
            }
          }
        }}
        onOpenWebCategorizer={() => {
          setCategorizerInitialQuery(searchQuery || '');
          setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
          setIsCategorizerModalOpen(true);
        }}
        onOpenBulkSubtitles={() => setIsBulkSubtitlesModalOpen(true)}
        onOpenApiDebugger={onOpenApiDebugger}
        onSyncFromSamba={onSyncFromSamba}
        isSyncing={isSyncing}
        onPresetClick={handlePresetClick}
      />

      {retryBanner && (
        <div
          id="media-search-retry-banner"
          role="alert"
          className="bg-rose-950/80 border border-rose-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100 shadow-lg"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="font-medium truncate">{retryBanner.message}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => retryBanner.retryAction()}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={() => setRetryBanner(null)}
              className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
              title="Dismiss error"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <RecentlyAddedShelf
        items={recentlyAdded}
        watchlistIds={watchlistIds}
        scrollRef={recentScrollRef}
        onScroll={scrollRecent}
        onToggleWatchlist={toggleWatchlist}
        onOpenDetails={onOpenDetails}
        onPlayMedia={onPlayMedia}
        cardVariants={shouldReduceMotion ? CARD_VARIANTS_REDUCED : RECENT_CARD_VARIANTS}
        cardTransition={MEDIA_CARD_TRANSITION}
        posterVariants={
          shouldReduceMotion
            ? { rest: { scale: 1 }, hover: { scale: 1 } }
            : { rest: { scale: 1 }, hover: { scale: 1.05 } }
        }
        posterTransition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      />

      <MediaTypeFilterToolbar
        selectedType={selectedType}
        onSelectType={setSelectedType}
        activeCollectionTab={activeCollectionTab}
        onSelectCollectionTab={setActiveCollectionTab}
        allCount={allCount}
        seriesCount={seriesCount}
        moviesCount={moviesCount}
        albumsCount={albumsCount}
        collectionsCount={universeCollections.length}
        typeDropdownRef={typeDropdownRef}
        isTypeDropdownOpen={isTypeDropdownOpen}
        onToggleTypeDropdown={() => setIsTypeDropdownOpen((prev) => !prev)}
        onCloseTypeDropdown={() => setIsTypeDropdownOpen(false)}
        rawSearchInput={rawSearchInput}
        onChangeSearchInput={setRawSearchInput}
        isDebouncing={isDebouncing}
        isLoading={isLoading}
        onSearchSubmit={handleSearchSubmit}
      />

      {/* 2-COLUMN LAYOUT: Filter Sidebar (Multi-Select Genres + Date Slider) + Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        <MediaSearchSidebar
          isAnyFilterActive={isAnyFilterActive}
          onResetAllFilters={handleResetAllFilters}
          selectedType={selectedType}
          onSelectType={setSelectedType}
          counts={{
            all: allCount,
            movies: moviesCount,
            series: seriesCount,
            albums: albumsCount,
            collections: universeCollections.length,
          }}
          yearRange={yearRange}
          minLibraryYear={minLibraryYear}
          maxLibraryYear={maxLibraryYear}
          onChangeYearRange={setYearRange}
          availableGenres={availableGenres}
          selectedGenres={selectedGenres}
          onSelectAllGenres={handleSelectAllGenres}
          onClearAllGenres={handleClearAllGenres}
          onToggleGenre={handleToggleGenre}
          getGenreIcon={getGenreIcon}
          onOpenWebCategorizer={() => {
            const trace = mainThreadProfiler.traceNavigation('MediaSearch', 'open-web-categorizer-sidebar');
            setCategorizerInitialQuery(searchQuery || '');
            setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
            setIsCategorizerModalOpen(true);
            trace.endSync();
          }}
        />

        {/* RIGHT MAIN SECTION */}
        <main className="lg:col-span-3 space-y-5">
          <MediaCategoryAndGenreFilters
            activeCategory={activeCategory}
            onSelectCategory={setActiveCategory}
            categoryCounts={categoryCounts}
            isBatchCategorizing={isBatchCategorizing}
            batchCategorizeSuccess={batchCategorizeSuccess}
            onBatchCategorizeAll={handleBatchCategorizeAll}
            isCategorizingUncategorized={isCategorizingUncategorized}
            uncategorizedCount={uncategorizedCount}
            onCategorizeUncategorized={handleCategorizeUncategorized}
            availableGenres={availableGenres}
            displayedGenreChips={displayedGenreChips}
            selectedGenres={selectedGenres}
            onToggleGenre={handleToggleGenre}
            onClearAllGenres={handleClearAllGenres}
            genreSearchInput={genreSearchInput}
            onChangeGenreSearch={setGenreSearchInput}
            showAllGenreChips={showAllGenreChips}
            onToggleShowAllGenreChips={() => setShowAllGenreChips((prev) => !prev)}
            getGenreIcon={getGenreIcon}
            selectedType={selectedType}
            onSelectType={setSelectedType}
            allCount={allCount}
            moviesCount={moviesCount}
            seriesCount={seriesCount}
            albumsCount={albumsCount}
            isAnyFilterActive={isAnyFilterActive}
            yearRange={yearRange}
            minLibraryYear={minLibraryYear}
            maxLibraryYear={maxLibraryYear}
            onResetYearRange={() => setYearRange([minLibraryYear, maxLibraryYear])}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            onResetAllFilters={handleResetAllFilters}
          />

          <SmartSearchSuggestionsBanner
            indexerTelemetry={indexerTelemetry}
            isSmartSearching={isSmartSearching}
            smartSuggestions={smartSuggestions}
            searchQuery={searchQuery}
            onApplySuggestion={handleApplySuggestion}
            onInspectSuggestion={handleInspectSuggestion}
          />

          <MediaResultsHeaderBar
            totalCount={sortedAndFilteredMedia.length}
            activeCategory={activeCategory}
            selectedType={selectedType}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            sortBy={sortBy}
            onChangeSort={setSortBy}
            topAffinityGenres={topAffinityGenres}
            totalWatchEventsCount={totalWatchEventsCount}
            onOpenAffinityBreakdown={() => setShowAffinityBreakdownModal(true)}
          />

          {sortedAndFilteredMedia.length === 0 && (
            <MediaSearchEmptyState
              searchQuery={searchQuery}
              smartSuggestions={smartSuggestions}
              onApplySuggestion={handleApplySuggestion}
              onResetFilters={handleResetAllFilters}
              onSearchWeb={(title) => handleOpenCategorizerForTitle(title)}
            />
          )}

          <MediaCollectionsGridPanel
            activeCollectionTab={activeCollectionTab}
            selectedType={selectedType}
            onSelectCollectionTabAndType={(tab, type) => {
              setActiveCollectionTab(tab);
              setSelectedType(type);
            }}
            universeCollections={universeCollections}
            allCount={allCount}
            moviesCount={moviesCount}
            seriesCount={seriesCount}
            albumsCount={albumsCount}
            onOpenCollectionsTab={onOpenCollectionsTab}
            debouncedSearchQuery={debouncedSearchQuery}
            shouldReduceMotion={shouldReduceMotion}
            onSelectCollection={setSelectedUniverseModal}
          >
            <VirtualizedMediaGrid
              items={sortedAndFilteredMedia}
              layoutKey={`${selectedType}-${originFilter}-${activeCategory}-${selectedGenres.join(',')}-${yearRange[0]}-${yearRange[1]}-${debouncedSearchQuery}-${sortBy}`}
              enableVirtualization={enableVirtualization}
              pushedIds={pushedIds}
              savedDbIds={savedDbIds}
              watchlistIds={watchlistIds}
              expandedCardIds={expandedCardIds}
              watchedItemsMap={watchedItemsMap}
              fileIntegrityMap={fileIntegrityMap}
              mediaAffinityById={mediaAffinityById}
              genreAffinityMap={genreAffinityMap}
              sortBy={sortBy}
              scanRootPath={scanRootPath}
              sambaConfig={sambaConfig}
              onToggleExpand={toggleExpandCard}
              onToggleWatched={toggleWatchedStatus}
              onToggleWatchlist={toggleWatchlist}
              onOpenCategorizer={handleOpenCategorizerForTitle}
              onPlayMedia={onPlayMedia}
              onOpenDetails={onOpenDetails}
              onSelectGenreOrCategory={handleSelectGenreOrCategory}
              onVerifyFileIntegrity={verifyFileIntegrity}
              onPushToSamba={handlePush}
              onSaveToSqlite={handleSaveToSqlite}
              onOpenInNfoStudio={onOpenInNfoStudio}
            />
          </MediaCollectionsGridPanel>
        </main>
      </div>

      {showAffinityBreakdownModal && (
        <Suspense fallback={null}>
          <GenreAffinityModal
            isOpen={showAffinityBreakdownModal}
            topAffinityGenres={topAffinityGenres}
            totalWatchEventsCount={totalWatchEventsCount}
            onClose={() => setShowAffinityBreakdownModal(false)}
          />
        </Suspense>
      )}

      {/* Bulk Subtitles Scanner Modal (lazy-mounted when opened) */}
      {isBulkSubtitlesModalOpen && (
        <Suspense fallback={null}>
          <BulkSubtitlesModal
            isOpen={isBulkSubtitlesModalOpen}
            onClose={() => setIsBulkSubtitlesModalOpen(false)}
            mediaLibrary={mediaLibrary}
            sambaTree={sambaTree}
            watchedItemsMap={watchedItemsMap}
          />
        </Suspense>
      )}

      {selectedUniverseModal && (
        <Suspense fallback={null}>
          <FranchiseCollectionModal
            collection={selectedUniverseModal}
            onClose={() => setSelectedUniverseModal(null)}
            onOpenDetails={onOpenDetails}
            onPlayMedia={onPlayMedia}
          />
        </Suspense>
      )}
    </div>
  );
});
