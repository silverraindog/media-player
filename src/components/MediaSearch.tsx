import React, { useState, useMemo, useRef, useEffect, useCallback, Suspense, lazy } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Search,
  Film,
  Tv,
  Music,
  Eye,
  Star,
  Calendar,
  Clock,
  Sparkles,
  Layers,
  Check,
  HardDrive,
  Upload,
  FolderSync,
  Play,
  FileAudio,
  CheckCircle2,
  Loader2,
  Filter,
  Globe,
  Tag,
  Rocket,
  Smile,
  ShieldAlert,
  SearchCode,
  Flame,
  Wand2,
  ListFilter,
  RefreshCw,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  X,
  Target,
  ArrowUpDown,
  TrendingUp,
  Info,
  HelpCircle,
  Languages,
  Bug,
} from 'lucide-react';
import { MediaMetadata, MediaType, MediaCollection, SambaConfig, EpisodeMetadata, TrackMetadata, MediaSortOption, GenreAffinityScore, SambaShareNode } from '../types';
import { logger } from '../utils/loggerService';
import { listMountedVolumes } from '../utils/tauriBridge';
import { globalSearchIndexer, SmartSearchSuggestion, IndexerTelemetry } from '../utils/globalSearchIndexer';
import { resolveMediaWithFallback } from '../utils/clientMediaResolver';
import { categorizeMediaWithRetry } from '../utils/metadataCategorizer';
import { isMediaUncategorized } from '../utils/mediaExtractor';
import { buildUnifiedCollections, COLLECTION_FALLBACK_POSTER, UnifiedCollection } from '../utils/collections';
import { VirtualizedMediaGrid } from './VirtualizedMediaGrid';
import { LazyThumbnail } from './LazyThumbnail';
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

// Curated Category Taxonomy with Icons & Brand Colors
export interface CategoryDefinition {
  id: string;
  name: string;
  icon: string;
  color: string;
  keywords: string[];
}

export const MOVIE_SERIES_CATEGORIES: CategoryDefinition[] = [
  { id: 'all', name: 'All Categories', icon: '🌟', color: 'indigo', keywords: [] },
  { id: 'scifi', name: 'Sci-Fi', icon: '🚀', color: 'cyan', keywords: ['sci-fi', 'science fiction', 'space', 'cyberpunk', 'futuristic', 'dystopian', 'alien'] },
  { id: 'drama', name: 'Drama', icon: '🎭', color: 'purple', keywords: ['drama', 'tragedy', 'character', 'emotional', 'social'] },
  { id: 'comedy', name: 'Comedy', icon: '😂', color: 'amber', keywords: ['comedy', 'sitcom', 'humor', 'parody', 'satire', 'funny'] },
  { id: 'action', name: 'Action', icon: '💥', color: 'rose', keywords: ['action', 'adventure', 'martial arts', 'superhero', 'explosive', 'fight'] },
  { id: 'thriller', name: 'Thriller', icon: '🔍', color: 'emerald', keywords: ['thriller', 'suspense', 'psychological', 'espionage', 'conspiracy'] },
  { id: 'crime', name: 'Crime', icon: '🕵️', color: 'red', keywords: ['crime', 'gangster', 'mafia', 'heist', 'noir', 'police', 'detective'] },
  { id: 'horror', name: 'Horror', icon: '👻', color: 'orange', keywords: ['horror', 'supernatural', 'monster', 'haunted', 'slasher', 'zombie'] },
  { id: 'animation', name: 'Animation', icon: '🎨', color: 'pink', keywords: ['animation', 'anime', 'cgi', 'cartoon', 'animated'] },
  { id: 'documentary', name: 'Documentary', icon: '📽️', color: 'blue', keywords: ['documentary', 'docuseries', 'biography', 'history', 'nature', 'science'] },
  { id: 'romance', name: 'Romance', icon: '💖', color: 'rose', keywords: ['romance', 'romantic', 'love', 'melodrama'] },
  { id: 'fantasy', name: 'Fantasy', icon: '🧙', color: 'violet', keywords: ['fantasy', 'magic', 'mythical', 'sword', 'sorcery'] },
  { id: 'mystery', name: 'Mystery', icon: '🧩', color: 'teal', keywords: ['mystery', 'whodunit', 'puzzle', 'investigation'] },
];

export const FILE_TYPE_OPTIONS = [
  { value: 'all', label: 'All File Types' },
  { value: '.mkv', label: '.mkv (Matroska Video)' },
  { value: '.mp4', label: '.mp4 (MPEG-4 Video)' },
  { value: '.cbz', label: '.cbz (Comic Book Zip)' },
  { value: '.cbr', label: '.cbr (Comic Book RAR)' },
  { value: '.epub', label: '.epub (E-Book)' },
  { value: '.pdf', label: '.pdf (Document / Comic)' },
  { value: '.flac', label: '.flac (Lossless Audio)' },
  { value: '.mp3', label: '.mp3 (Audio MP3)' },
  { value: '.avi', label: '.avi (AVI Video)' },
  { value: '.mov', label: '.mov (QuickTime)' },
  { value: '.iso', label: '.iso (Disc Image)' },
];

/**
 * Custom hook for debouncing fast-changing values (e.g., search input)
 * to throttle local database operations, background index queries, and improve UI performance.
 */
export function useDebounce<T>(value: T, delay = 300): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

/**
 * Extracts all file extensions associated with a media item across matchedFilename,
 * recommendedFilenames, recommendedFolderStructure, episodes, and tracks.
 */
export function getMediaFileExtensions(media: MediaMetadata): string[] {
  const exts = new Set<string>();

  const extract = (str?: string) => {
    if (!str) return;
    const matches = str.match(/\.([a-z0-9]{2,5})(?:[?#]|$)/gi);
    if (matches) {
      matches.forEach((m) => {
        const ext = m.replace('.', '').toLowerCase();
        if (!['jpg', 'jpeg', 'png', 'webp', 'svg', 'gif', 'nfo', 'txt', 'html', 'json'].includes(ext)) {
          exts.add(`.${ext}`);
        }
      });
    }
  };

  if (media.matchedFilename) extract(media.matchedFilename);
  if (media.recommendedFolderStructure) extract(media.recommendedFolderStructure);
  if (media.recommendedFilenames) media.recommendedFilenames.forEach(extract);
  if (media.playbackUrl) extract(media.playbackUrl);
  if (media.localBlobUrl) extract(media.localBlobUrl);
  if (media.seasons) {
    media.seasons.forEach((s) => s.episodes?.forEach((e) => extract(e.playbackUrl)));
  }
  if (media.tracks) {
    media.tracks.forEach((t) => extract(t.playbackUrl));
  }

  // Canonical defaults based on metadata type if none explicitly present
  if (exts.size === 0) {
    if (media.type === 'movie' || media.type === 'series') {
      exts.add('.mkv');
      exts.add('.mp4');
    } else if (media.type === 'album') {
      exts.add('.flac');
      exts.add('.mp3');
    }
    const recLow = (media.recommendedFolderStructure || '').toLowerCase();
    if (recLow.includes('comic') || media.genres?.some((g) => g.toLowerCase().includes('comic'))) {
      exts.add('.cbz');
    }
    if (recLow.includes('book') || recLow.includes('ebook') || media.genres?.some((g) => g.toLowerCase().includes('book'))) {
      exts.add('.epub');
    }
  }

  return Array.from(exts);
}

export function getSafeGenres(genres: any): string[] {
  if (Array.isArray(genres)) return genres;
  if (typeof genres === 'string') {
    try {
      const parsed = JSON.parse(genres);
      if (Array.isArray(parsed)) return parsed;
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    } catch {
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    }
  }
  return [];
}

export function getSafeRating(rating: any): number {
  const num = Number(rating);
  return !isNaN(num) ? num : 8.0;
}

/**
 * Fast bounded Levenshtein distance with early-exit threshold.
 * Returns the edit distance between a and b, or (maxDist + 1) if it exceeds maxDist.
 */
export function fastBoundedLevenshtein(a: string, b: string, maxDist = 2): number {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  const la = a.length;
  const lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prevRow = new Array<number>(lb + 1);
  let currRow = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prevRow[j] = j;

  for (let i = 1; i <= la; i++) {
    currRow[0] = i;
    let minInRow = currRow[0];
    const charA = a.charCodeAt(i - 1);

    for (let j = 1; j <= lb; j++) {
      const cost = charA === b.charCodeAt(j - 1) ? 0 : 1;
      currRow[j] = Math.min(
        prevRow[j] + 1,        // deletion
        currRow[j - 1] + 1,    // insertion
        prevRow[j - 1] + cost  // substitution
      );
      if (currRow[j] < minInRow) minInRow = currRow[j];
    }
    if (minInRow > maxDist) return maxDist + 1;
    const temp = prevRow;
    prevRow = currRow;
    currRow = temp;
  }

  return prevRow[lb];
}

/**
 * Checks if needle is a character subsequence of haystack (case-insensitive already done).
 */
export function isSubsequenceMatch(needle: string, haystack: string): boolean {
  if (needle.length > haystack.length) return false;
  let nIdx = 0;
  const nLen = needle.length;
  const hLen = haystack.length;
  for (let hIdx = 0; hIdx < hLen && nIdx < nLen; hIdx++) {
    if (needle.charCodeAt(nIdx) === haystack.charCodeAt(hIdx)) {
      nIdx++;
    }
  }
  return nIdx === nLen;
}

/**
 * Generates acronym initials for titles to support instant 2-4 letter searches (e.g. "bb", "got", "lotr").
 */
export function computeTitleAcronyms(titleLower: string): string[] {
  const words = titleLower.split(/[^a-z0-9]+/).filter((w) => w.length > 0);
  if (words.length <= 1) return [];
  const full = words.map((w) => w[0]).join('');
  const stopwords = new Set(['the', 'a', 'an', 'of', 'and']);
  const nonStop = words.filter((w) => !stopwords.has(w)).map((w) => w[0]).join('');
  if (nonStop && nonStop !== full) {
    return [full, nonStop];
  }
  return [full];
}

/**
 * Pre-indexed record for zero-allocation search and filtering
 */
export interface MediaSearchIndexRecord {
  id: string;
  media: MediaMetadata;
  titleLower: string;
  titleTokens: string[];
  titleAcronyms: string[];
  originalTitleLower: string;
  yearStr: string;
  yearNum: number | null;
  genresLower: string[];
  genresJoined: string;
  artistsLower: string[];
  directorsLower: string[];
  folderLower: string;
  filenameLower: string;
  overviewLower: string;
  isImported: boolean;
}

/**
 * Computes a weighted fuzzy relevance score (0 = no match, up to 1000 = exact match).
 */
export function computeMediaSearchScore(
  q: string,
  queryWords: string[],
  idx: MediaSearchIndexRecord
): number {
  const qLen = q.length;

  // 1. Exact Title Match (highest priority)
  if (idx.titleLower === q) {
    return 1000;
  }

  // 2. Title Starts With Query
  if (idx.titleLower.startsWith(q)) {
    return 800 + Math.round((qLen / idx.titleLower.length) * 100);
  }

  // 3. Title Word Prefix or Exact Match
  for (let i = 0; i < idx.titleTokens.length; i++) {
    const token = idx.titleTokens[i];
    if (token === q) {
      return 750;
    }
    if (token.startsWith(q)) {
      return 700 + Math.round((qLen / token.length) * 50);
    }
  }

  // 4. Title Contains Query Substring
  if (idx.titleLower.includes(q)) {
    return 600 + Math.round((qLen / idx.titleLower.length) * 50);
  }

  // 5. Acronym Match (e.g. "lotr", "bb", "got")
  if (idx.titleAcronyms.includes(q)) {
    return 680;
  }
  if (qLen >= 2 && idx.titleAcronyms.some((acr) => acr.startsWith(q))) {
    return 620;
  }

  // 6. Original Title Matches
  if (idx.originalTitleLower) {
    if (idx.originalTitleLower === q) return 720;
    if (idx.originalTitleLower.startsWith(q)) return 580;
    if (idx.originalTitleLower.includes(q)) return 520;
  }

  // 7. Artists / Directors Match
  for (let i = 0; i < idx.artistsLower.length; i++) {
    const artist = idx.artistsLower[i];
    if (artist === q) return 650;
    if (artist.startsWith(q)) return 550;
    if (artist.includes(q)) return 480;
  }
  for (let i = 0; i < idx.directorsLower.length; i++) {
    const director = idx.directorsLower[i];
    if (director === q) return 650;
    if (director.startsWith(q)) return 550;
    if (director.includes(q)) return 480;
  }

  // 8. Multi-Token Full Coverage Check
  if (queryWords.length > 1) {
    let allTokensInTitle = true;
    for (let i = 0; i < queryWords.length; i++) {
      if (!idx.titleLower.includes(queryWords[i])) {
        allTokensInTitle = false;
        break;
      }
    }
    if (allTokensInTitle) {
      return 740;
    }

    let allTokensInMetadata = true;
    for (let i = 0; i < queryWords.length; i++) {
      const qw = queryWords[i];
      const found =
        idx.titleLower.includes(qw) ||
        idx.yearStr.includes(qw) ||
        idx.genresLower.some((g) => g.includes(qw)) ||
        idx.artistsLower.some((a) => a.includes(qw)) ||
        idx.directorsLower.some((d) => d.includes(qw)) ||
        idx.folderLower.includes(qw) ||
        (qw.length >= 3 && idx.overviewLower.includes(qw));
      if (!found) {
        allTokensInMetadata = false;
        break;
      }
    }
    if (allTokensInMetadata) {
      return 500;
    }
  }

  // 9. Genre Match
  for (let i = 0; i < idx.genresLower.length; i++) {
    const genre = idx.genresLower[i];
    if (genre === q) return 560;
    if (genre.startsWith(q)) return 460;
    if (genre.includes(q)) return 400;
  }

  // 10. Year Exact Match
  if (idx.yearStr === q) {
    return 520;
  }

  // 11. Folder / File Path Match
  if (idx.filenameLower && idx.filenameLower.includes(q)) {
    return 380;
  }
  if (idx.folderLower && idx.folderLower.includes(q)) {
    return 360;
  }

  // 12. Overview match (only for query length >= 3)
  if (qLen >= 3 && idx.overviewLower && idx.overviewLower.includes(q)) {
    return 260;
  }

  // 13. Typo Tolerance via Bounded Levenshtein (only if qLen >= 3)
  if (qLen >= 3) {
    const maxAllowedDist = qLen >= 8 ? 2 : 1;
    const titleDist = fastBoundedLevenshtein(q, idx.titleLower, maxAllowedDist);
    if (titleDist <= maxAllowedDist) {
      const sim = 1 - titleDist / Math.max(qLen, idx.titleLower.length);
      return Math.round(450 * sim);
    }

    for (let i = 0; i < idx.titleTokens.length; i++) {
      const token = idx.titleTokens[i];
      if (Math.abs(token.length - qLen) <= maxAllowedDist) {
        const tokenDist = fastBoundedLevenshtein(q, token, maxAllowedDist);
        if (tokenDist <= maxAllowedDist) {
          const sim = 1 - tokenDist / Math.max(qLen, token.length);
          return Math.round(420 * sim);
        }
      }
    }

    if (qLen >= 4 && isSubsequenceMatch(q, idx.titleLower)) {
      return 340 + Math.round((qLen / idx.titleLower.length) * 60);
    }
  }

  return 0;
}

export type UniverseCollection = UnifiedCollection;

const RECENT_CARD_VARIANTS = {
  rest: { y: 0 },
  hover: { y: -3 },
};
const COLLECTION_CARD_VARIANTS = {
  rest: { y: 0 },
  hover: { y: -4 },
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
    setIsSmartSearching(true);

    const timer = setTimeout(async () => {
      try {
        const [res] = await Promise.all([
          globalSearchIndexer.performSmartSearch(
            q,
            selectedType === 'collections' ? 'all' : selectedType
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
      clearTimeout(timer);
    };
  }, [debouncedSearchQuery, selectedType, onIndexedDbSearch]);

  useEffect(() => {
    let isCancelled = false;
    const fetchWatchStatus = async () => {
      try {
        const res = await fetch('/api/db/history?limit=500');
        const data = await res.json();
        if (!isCancelled && data.success && Array.isArray(data.history)) {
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
        }
      } catch (err) {
        console.warn('Failed to load watch status badges:', err);
      }
    };
    fetchWatchStatus();
    return () => {
      isCancelled = true;
    };
  }, []);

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

  // Sync Watchlist IDs from parent hydration prop or fallback to SQLite on standalone mount
  useEffect(() => {
    if (Array.isArray(initialWatchlistIds)) {
      setWatchlistIds(new Set(initialWatchlistIds));
      return;
    }
    if (initialWatchlistIds === null) {
      return;
    }
    let cancelled = false;
    const fetchWatchlist = async () => {
      try {
        const res = await fetch('/api/db/watchlist');
        const data = await res.json();
        if (!cancelled && data.success && Array.isArray(data.watchlist)) {
          const idSet = new Set<string>(data.watchlist.map((item: any) => item.media_id));
          setWatchlistIds(idSet);
        }
      } catch (err) {
        console.error('Failed to load watchlist from SQLite:', err);
      }
    };
    fetchWatchlist();
    return () => {
      cancelled = true;
    };
  }, [initialWatchlistIds]);

  // Fetch Top Recently Added from SQLite using ref-backed library lookup for callback stability
  const fetchRecentMedia = useCallback(async () => {
    setIsRecentLoading(true);
    try {
      const res = await fetch('/api/db/media/recent?limit=20');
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
          } catch {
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
      }
    } catch (err) {
      console.error('Failed to fetch recent media from SQLite:', err);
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
      await fetch('/api/db/watchlist/toggle', {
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
    } catch (err) {
      console.error('Failed to toggle watchlist in DB:', err);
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

  // Contextual icon / emoji for recognized genre names
  const getGenreIcon = (genre: string): string => {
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
  };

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
  const { genreAffinityMap, topAffinityGenres, maxPossibleAffinityScore, totalWatchEventsCount } = useMemo(() => {
    const affinityMap: Record<string, GenreAffinityScore> = {};

    if (!rawHistory || rawHistory.length === 0) {
      return {
        genreAffinityMap: affinityMap,
        topAffinityGenres: [] as GenreAffinityScore[],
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

    rawHistory.forEach((h: any) => {
      // Find matching media in library in O(1)
      const matched =
        (h.media_id && mediaById.get(h.media_id)) ||
        (h.series_id && mediaById.get(h.series_id)) ||
        (h.title ? mediaByTitle.get(String(h.title).toLowerCase()) : undefined);

      let genres = matched?.genres && matched.genres.length > 0 ? matched.genres : [];

      // Fallback if not found in library
      if (genres.length === 0 && h.genres) {
        try {
          genres = JSON.parse(h.genres);
        } catch {
          genres = String(h.genres).split(',').map((g: string) => g.trim());
        }
      }

      if (genres.length === 0) return;
      validEvents++;

      const progress = typeof h.progress_percentage === 'number' ? h.progress_percentage : (h.is_completed ? 100 : 50);
      const isCompleted = Boolean(h.is_completed || progress >= 90);
      const durationSeconds = h.playback_position_seconds || h.duration_seconds || 1800;
      const durationMinutes = Math.round(durationSeconds / 60);

      // Score weight: Completed watch gives 2.5x base score, partial gives proportional score
      const progressWeight = isCompleted ? 2.5 : 1.0 + (progress / 100);
      // Duration bonus: longer watches contribute more affinity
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

    // Calculate maximum affinity score among items in library for percentage scaling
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
  }, [rawHistory, safeMediaLibrary]);

  // Precompute affinity map once per library/history change instead of per card render
  const mediaAffinityById = useMemo(() => {
    const result = new Map<string, { score: number; percentage: number; topMatchingGenre: string | null; matchingGenres: string[] }>();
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
  }, [safeMediaLibrary, genreAffinityMap, maxPossibleAffinityScore, topAffinityGenres]);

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

    try {
      let libraryToCategorize = mediaLibrary;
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
        const pendingFallbackBatch: MediaMetadata[] = [];
        const flushFallback = () => {
          if (pendingFallbackBatch.length === 0) return;
          const chunk = pendingFallbackBatch.splice(0, pendingFallbackBatch.length);
          if (onImportMediaBatch) {
            onImportMediaBatch(chunk);
          } else if (onSaveCategorizedMedia) {
            chunk.forEach((item) => onSaveCategorizedMedia(item));
          }
        };

        // Loop through and resolve one by one with the resilient knowledge engine
        for (const item of mediaLibrary) {
          try {
            const resolved = await resolveMediaWithFallback(item.title, item.type, item.year);
            if (resolved) {
              pendingFallbackBatch.push({
                ...item,
                ...resolved,
                id: item.id,
                title: item.title,
                status: 'categorized',
              });
              successCount++;
              if (pendingFallbackBatch.length >= 10) {
                flushFallback();
              }
            }
          } catch (itemErr) {
            console.warn(`Failed to resolve ${item.title} during fallback:`, itemErr);
          }
          await new Promise((r) => setTimeout(r, 16));
        }
        flushFallback();

        setBatchCategorizeSuccess(`Resilient Fallback: Categorized ${successCount} items!`);
        setTimeout(() => setBatchCategorizeSuccess(null), 4000);
        return;
      }

      const data = await res.json();
      if (data.success && Array.isArray(data.results)) {
        const updatedItems: MediaMetadata[] = [];
        data.results.forEach((resItem: any) => {
          const match = mediaLibrary.find(
            (m) => m.title.toLowerCase() === (resItem.originalInput || resItem.title || '').toLowerCase()
          );
          if (match) {
            updatedItems.push({
              ...match,
              genres: Array.from(new Set([...(match.genres || []), ...(resItem.genres || [])])),
              year: resItem.year || match.year,
              rating: resItem.rating || match.rating,
              overview: resItem.overview || match.overview,
              posterUrl: resItem.posterUrl || match.posterUrl,
              status: 'categorized',
            });
          }
        });
        if (updatedItems.length > 0) {
          if (onImportMediaBatch) {
            onImportMediaBatch(updatedItems);
          } else if (onSaveCategorizedMedia) {
            updatedItems.forEach((m) => onSaveCategorizedMedia(m));
          }
        }
        setBatchCategorizeSuccess(`Auto-categorized ${data.results.length} titles via web database!`);
        setTimeout(() => setBatchCategorizeSuccess(null), 4000);
      }
    } catch (err) {
      console.error('Batch categorize error:', err);
      // Final attempt: fallback to local resolver if everything else fails
      let successCount = 0;
      const pendingHardCatch: MediaMetadata[] = [];
      const flushHardCatch = () => {
        if (pendingHardCatch.length === 0) return;
        const chunk = pendingHardCatch.splice(0, pendingHardCatch.length);
        if (onImportMediaBatch) {
          onImportMediaBatch(chunk);
        } else if (onSaveCategorizedMedia) {
          chunk.forEach((item) => onSaveCategorizedMedia(item));
        }
      };

      for (const item of mediaLibrary) {
        try {
          const resolved = await resolveMediaWithFallback(item.title, item.type, item.year);
          if (resolved) {
            pendingHardCatch.push({
              ...item,
              ...resolved,
              id: item.id,
              title: item.title,
              status: 'categorized',
            });
            successCount++;
            if (pendingHardCatch.length >= 10) {
              flushHardCatch();
            }
          }
        } catch (itemErr) {
          console.warn(`Failed to resolve ${item.title} during hard catch fallback:`, itemErr);
        }
        await new Promise((r) => setTimeout(r, 16));
      }
      flushHardCatch();
      setBatchCategorizeSuccess(`Local Fallback: Categorized ${successCount} items!`);
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
    } finally {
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
    const pendingChunk: MediaMetadata[] = [];
    const flushChunk = () => {
      if (pendingChunk.length === 0) return;
      const chunk = pendingChunk.splice(0, pendingChunk.length);
      if (onImportMediaBatch) {
        onImportMediaBatch(chunk);
      } else if (onSaveCategorizedMedia) {
        chunk.forEach((m) => onSaveCategorizedMedia(m));
      }
    };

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
            pendingChunk.push({
              ...item,
              ...result,
              id: item.id,
              title: item.title,
              status: 'categorized',
            });
            successCount++;
            if (pendingChunk.length >= 10) {
              flushChunk();
            }
          }
        } catch (itemErr) {
          console.warn(`[MediaSearch] Failed to categorize "${item.title}":`, itemErr);
        }
        // Yield to the event loop between items so the browser repaints and stays responsive
        await new Promise((r) => setTimeout(r, 20));
      }
      flushChunk();
      setBatchCategorizeSuccess(`Categorized ${successCount} uncategorized items successfully!`);
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
    } catch (err) {
      console.error('[MediaSearch] Categorize uncategorized error:', err);
      setBatchCategorizeSuccess('Categorization finished with some warnings.');
      setTimeout(() => setBatchCategorizeSuccess(null), 4000);
    } finally {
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

  const logFullFileDiagnostics = (
    source: 'selected' | 'dropped',
    filesArray: File[],
    dataTransfer?: DataTransfer
  ) => {
    const inspectedFiles = filesArray.map((file, index) => {
      const ownProps: Record<string, any> = {};
      try {
        for (const key of Object.getOwnPropertyNames(file)) {
          const val = (file as any)[key];
          if (typeof val !== 'function') ownProps[key] = val;
        }
      } catch {}

      const protoProps: Record<string, any> = {};
      try {
        const proto = Object.getPrototypeOf(file);
        if (proto) {
          for (const key of Object.getOwnPropertyNames(proto)) {
            if (key === 'constructor') continue;
            try {
              const val = (file as any)[key];
              if (typeof val !== 'function') protoProps[key] = val;
            } catch {}
          }
        }
      } catch {}

      return {
        index,
        source,
        name: file.name,
        size: file.size,
        type: file.type,
        lastModified: file.lastModified,
        lastModifiedISO: file.lastModified ? new Date(file.lastModified).toISOString() : null,
        webkitRelativePath: file.webkitRelativePath,
        nativePath: (file as any).path ?? null,
        constructorName: file?.constructor?.name ?? null,
        isFileInstance: file instanceof File,
        isBlobInstance: file instanceof Blob,
        ownProps,
        protoProps,
        rawFile: file,
      };
    });

    console.group(`[Diagnostic Import] Inspecting ${filesArray.length} ${source} File object(s) BEFORE parser runs`);
    console.table(
      inspectedFiles.map(({ index, source: src, name, size, type, lastModified, webkitRelativePath, nativePath, constructorName }) => ({
        index,
        source: src,
        name,
        size,
        type: type || '(empty)',
        lastModified,
        webkitRelativePath: webkitRelativePath || '(empty)',
        nativePath: nativePath ?? '(none)',
        constructorName,
      }))
    );
    inspectedFiles.forEach((entry) => {
      console.log(`[Diagnostic Import] File[${entry.index}] full inspection:`, entry);
    });
    if (dataTransfer) {
      const itemsSummary = Array.from(dataTransfer.items || []).map((item, idx) => {
        let entryFullPath: string | null = null;
        try {
          const webkitEntry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
          entryFullPath = webkitEntry?.fullPath ?? null;
        } catch {}
        return { index: idx, kind: item.kind, type: item.type, entryFullPath };
      });
      console.log('[Diagnostic Import] DataTransfer metadata:', {
        dropEffect: dataTransfer.dropEffect,
        effectAllowed: dataTransfer.effectAllowed,
        types: Array.from(dataTransfer.types || []),
        items: itemsSummary,
      });
    }
    console.groupEnd();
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

      {/* Top Banner & Quick Ingestion */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border rounded-2xl p-6 shadow-xl transition-all ${
          isDragging
            ? 'border-indigo-500 bg-indigo-950/70 ring-4 ring-indigo-500/30'
            : 'border-slate-800'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium mb-3">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span>Unified Media Scraper, Categorizer & Samba Sync</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              All Media Library & Network Downloader
            </h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              Populated with <span className="text-white font-semibold">{allCount}</span> total items ({seriesCount} TV Series, {moviesCount} Movies, and {albumsCount} Music Albums) categorized across Sci-Fi, Drama, Comedy, Action, and more.
            </p>
            {isDragging && (
              <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-xs font-medium">
                <Upload className="w-3.5 h-3.5" />
                <span>Drop media files to import into your library</span>
              </div>
            )}
          </div>

          {/* Quick Actions: Web Search Categorizer, Import Files & Ingestion */}
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {(onTriggerLocalImport || onImportFiles) && (
              <button
                id="btn-import-local-files"
                type="button"
                onClick={() => {
                  if (onTriggerLocalImport) {
                    onTriggerLocalImport();
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition cursor-pointer"
                title="Import local video, audio, or media files (⌘O) — or drag and drop files here"
              >
                <Upload className="w-4 h-4" />
                <span>Import Files</span>
              </button>
            )}

            <button
              id="btn-diagnostic-import"
              type="button"
              onClick={() => {
                setIsDiagnosticImportArmed(true);
                console.info('[Diagnostic Import] Armed: logging full File properties before parsing (select files now or drop files onto the banner / button).');
                diagnosticFileInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragging(true);
              }}
              onDrop={async (e) => {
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
              className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer shadow-sm ${
                isDiagnosticImportArmed
                  ? 'bg-amber-600/30 hover:bg-amber-600/40 text-amber-200 border-amber-400/70 ring-1 ring-amber-400/40'
                  : 'bg-slate-800 hover:bg-slate-750 text-amber-300 hover:text-amber-200 border-amber-500/40'
              }`}
              title="Temporary: Select or drop files here to log full File properties (webkitRelativePath, lastModified, type, etc.) to console before parsing"
            >
              <Bug className="w-4 h-4 text-amber-400" />
              <span>Diagnostic Import</span>
            </button>

            <button
              id="btn-open-web-categorizer"
              onClick={() => {
                setCategorizerInitialQuery(searchQuery || '');
                setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
                setIsCategorizerModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-indigo-500/25 transition cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>Web Search & Categorize</span>
            </button>

            <button
              id="btn-open-bulk-subtitles"
              onClick={() => setIsBulkSubtitlesModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-indigo-300 hover:text-white text-xs font-semibold border border-indigo-500/30 transition cursor-pointer shadow-sm"
              title="Automatically scan and fetch missing .srt subtitles for unwatched items"
            >
              <Languages className="w-4 h-4 text-indigo-400" />
              <span>Bulk Subtitles</span>
            </button>

            {onOpenApiDebugger && (
              <button
                id="btn-open-api-debugger-search"
                onClick={onOpenApiDebugger}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 hover:text-white text-xs font-semibold border border-amber-500/40 transition cursor-pointer shadow-sm"
                title="Open API Debugger to inspect outbound and inbound metadata requests (OMDb, TVMaze, TMDB)"
              >
                <Bug className="w-4 h-4 text-amber-400" />
                <span>API Debugger</span>
              </button>
            )}

            {onSyncFromSamba && (
              <button
                id="btn-sync-samba-all-media"
                onClick={onSyncFromSamba}
                disabled={isSyncing}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:opacity-50"
              >
                <FolderSync className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Scanning Share...' : 'Sync from Samba'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Quick Suggestion Pills & Origin Filters */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-medium">Quick Suggestions:</span>
            <button
              id="preset-24-series"
              onClick={() => handlePresetClick('24', 'series')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 transition cursor-pointer font-medium"
            >
              ⏱️ 24 (Action/Thriller)
            </button>
            <button
              id="preset-severance"
              onClick={() => handlePresetClick('Severance', 'series')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              🚀 Severance (Sci-Fi)
            </button>
            <button
              id="preset-breaking-bad"
              onClick={() => handlePresetClick('Breaking Bad', 'series')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              🎭 Breaking Bad (Drama)
            </button>
            <button
              id="preset-ted-lasso"
              onClick={() => handlePresetClick('Ted Lasso', 'series')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              😂 Ted Lasso (Comedy)
            </button>
            <button
              id="preset-dune-two"
              onClick={() => handlePresetClick('Dune', 'movie')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              🎬 Dune: Part Two (Sci-Fi)
            </button>
            <button
              id="preset-interstellar"
              onClick={() => handlePresetClick('Interstellar', 'movie')}
              className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
            >
              🚀 Interstellar (Sci-Fi)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-medium">Origin:</span>
            <button
              id="filter-origin-all"
              onClick={() => setOriginFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition ${
                originFilter === 'all'
                  ? 'bg-slate-700 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({allCount})
            </button>
            <button
              id="filter-origin-imported"
              onClick={() => setOriginFilter('imported')}
              className={`px-2.5 py-1 rounded-lg transition ${
                originFilter === 'imported'
                  ? 'bg-emerald-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Imported ({importedCount})
            </button>
            <button
              id="filter-origin-curated"
              onClick={() => setOriginFilter('curated')}
              className={`px-2.5 py-1 rounded-lg transition ${
                originFilter === 'curated'
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Curated ({allCount - importedCount})
            </button>
          </div>
        </div>
      </div>

      {/* RECENTLY ADDED SECTION (Pulls top 10 from SQLite with horizontal scrolling) */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Recently Added</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[11px] font-mono text-slate-400 border border-slate-700">
                  Top 10 in SQLite
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Latest media items saved to your local database • Scroll horizontally for quick access
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              id="recent-scroll-left"
              onClick={() => scrollRecent('left')}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
              title="Scroll left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              id="recent-scroll-right"
              onClick={() => scrollRecent('right')}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
              title="Scroll right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Horizontal Carousel Shelf */}
        <div
          ref={recentScrollRef}
          className="flex gap-4 overflow-x-auto pb-3 pt-1 scroll-smooth scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-900"
        >
          {recentlyAdded.length > 0 ? (
            recentlyAdded.map((item) => {
              const isSavedWatchlist = watchlistIds.has(item.id);
              return (
                <motion.article
                  key={`recent-${item.id}`}
                  id={`recent-card-${item.id}`}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  variants={shouldReduceMotion ? CARD_VARIANTS_REDUCED : RECENT_CARD_VARIANTS}
                  transition={MEDIA_CARD_TRANSITION}
                  onClick={() => onOpenDetails(item)}
                  className="group relative w-48 sm:w-56 shrink-0 bg-slate-950 border border-slate-800 hover:border-indigo-500/60 rounded-xl overflow-hidden transition-colors duration-200 hover:shadow-xl hover:shadow-indigo-500/10 cursor-pointer flex flex-col"
                >
                  {/* Poster image (consistent 16:10 aspect ratio + IntersectionObserver lazy load + Framer Motion hover zoom) */}
                  <div className="relative aspect-[16/10] w-full bg-slate-900 overflow-hidden">
                    <LazyThumbnail
                      src={item.fanartUrl || item.posterUrl}
                      alt={item.title}
                      rootMargin="120px 180px"
                      variants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
                      transition={POSTER_IMG_TRANSITION}
                      className="w-full h-full object-cover will-change-transform"
                      fallback={
                        <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950/40 to-slate-950 flex items-center justify-center">
                          {item.type === 'series' ? (
                            <Tv className="w-8 h-8 text-slate-600" />
                          ) : item.type === 'movie' ? (
                            <Film className="w-8 h-8 text-slate-600" />
                          ) : (
                            <Music className="w-8 h-8 text-slate-600" />
                          )}
                        </div>
                      }
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

                    {/* Top Badges */}
                    <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          item.type === 'series'
                            ? 'bg-purple-900/90 text-purple-200'
                            : item.type === 'movie'
                            ? 'bg-cyan-900/90 text-cyan-200'
                            : 'bg-emerald-900/90 text-emerald-200'
                        }`}
                      >
                        {item.type === 'series' ? 'Series' : item.type === 'movie' ? 'Movie' : 'Album'}
                      </span>

                      {/* Watchlist Bookmark toggle button */}
                      <button
                        type="button"
                        id={`watchlist-toggle-recent-${item.id}`}
                        onClick={(e) => toggleWatchlist(item, e)}
                        className={`pointer-events-auto p-1.5 rounded-full transition cursor-pointer backdrop-blur-md ${
                          isSavedWatchlist
                            ? 'bg-amber-500/30 text-amber-300 border border-amber-500/50'
                            : 'bg-black/60 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10'
                        }`}
                        title={isSavedWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${isSavedWatchlist ? 'fill-amber-400 text-amber-400' : ''}`} />
                      </button>
                    </div>

                    {/* Quick Play Hover Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onPlayMedia) onPlayMedia(item);
                        else onOpenDetails(item);
                      }}
                      className="absolute inset-0 m-auto w-10 h-10 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xl cursor-pointer"
                      title="Play Media"
                    >
                      <Play className="w-4 h-4 fill-white ml-0.5" />
                    </button>

                    {/* Rating inside poster */}
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-white">
                      <span className="flex items-center gap-1 font-bold text-amber-400 text-[11px]">
                        <Star className="w-3 h-3 fill-amber-400" />
                        <span>{item.rating?.toFixed(1) || '8.5'}</span>
                      </span>
                      <span className="text-[10px] text-slate-300 font-mono">
                        {item.year || '2024'}
                      </span>
                    </div>
                  </div>

                  {/* Card Info */}
                  <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-indigo-400 transition-colors line-clamp-1">
                          {item.title}
                        </h3>
                        {/* Metadata Status Indicator Badge */}
                        {(() => {
                          const hasFull = item.posterUrl && !item.posterUrl.includes('unsplash.com') && item.overview && item.overview.length > 50;
                          return (
                            <div
                              className={`shrink-0 w-2 h-2 rounded-full mt-1 ${hasFull ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]' : 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]'}`}
                              title={hasFull ? 'Full Metadata' : 'Partial Metadata (Missing Artwork or Synopsis)'}
                            />
                          );
                        })()}
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                        {item.genres?.slice(0, 2).join(' • ') || 'Drama'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 text-[11px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onPlayMedia) onPlayMedia(item);
                          else onOpenDetails(item);
                        }}
                        className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-white" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDetails(item);
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] transition cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </motion.article>
              );
            })
          ) : (
            <div className="w-full py-8 text-center text-xs text-slate-400 font-mono">
              Loading recent media from SQLite database...
            </div>
          )}
        </div>
      </div>

      {/* Main Type Tabs, Dropdown Filter & Search Bar */}
      <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-center justify-between">
        {/* Type Tabs with live counts (Desktop view) */}
        <div className="hidden sm:flex bg-slate-900 p-1.5 rounded-2xl border border-slate-800 text-xs sm:text-sm overflow-x-auto shrink-0">
          <button
            id="search-filter-all"
            onClick={() => setSelectedType('all')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'all'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>All Media</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                selectedType === 'all' ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {allCount}
            </span>
          </button>

          <button
            id="search-filter-series"
            onClick={() => setSelectedType('series')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'series'
                ? 'bg-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Tv className="w-4 h-4" />
            <span>TV Series</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                selectedType === 'series'
                  ? 'bg-purple-800 text-purple-100'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {seriesCount}
            </span>
          </button>

          <button
            id="search-filter-movie"
            onClick={() => setSelectedType('movie')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'movie'
                ? 'bg-cyan-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>Movies</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                selectedType === 'movie' ? 'bg-cyan-800 text-cyan-100' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {moviesCount}
            </span>
          </button>

          <button
            id="search-filter-album"
            onClick={() => setSelectedType('album')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'album'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Music className="w-4 h-4" />
            <span>Music Albums</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                selectedType === 'album'
                  ? 'bg-emerald-800 text-emerald-100'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {albumsCount}
            </span>
          </button>

          <button
            id="search-filter-collections"
            onClick={() => {
              setSelectedType('collections');
              setActiveCollectionTab('collections');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'collections' || activeCollectionTab === 'collections'
                ? 'bg-amber-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Collections</span>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                selectedType === 'collections' || activeCollectionTab === 'collections'
                  ? 'bg-amber-800 text-amber-100'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              {universeCollections.length}
            </span>
          </button>
        </div>

        {/* Action Controls & Search Input Row */}
        <div className="flex flex-1 items-center gap-3 flex-wrap lg:flex-nowrap justify-end">
          {/* Dropdown Filter for MediaType (Interactive dropdown with popover menu + native accessible selector) */}
          <div ref={typeDropdownRef} className="relative shrink-0">
            <button
              id="dropdown-mediatype-trigger"
              type="button"
              onClick={() => setIsTypeDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer shadow-sm ${
                selectedType !== 'all'
                  ? selectedType === 'series'
                    ? 'bg-purple-950/70 border-purple-500/50 text-purple-200 ring-1 ring-purple-500/30'
                    : selectedType === 'movie'
                    ? 'bg-cyan-950/70 border-cyan-500/50 text-cyan-200 ring-1 ring-cyan-500/30'
                    : selectedType === 'collections'
                    ? 'bg-amber-950/70 border-amber-500/50 text-amber-200 ring-1 ring-amber-500/30'
                    : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200 ring-1 ring-emerald-500/30'
                  : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-200 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2">
                {selectedType === 'series' ? (
                  <Tv className="w-4 h-4 text-purple-400" />
                ) : selectedType === 'movie' ? (
                  <Film className="w-4 h-4 text-cyan-400" />
                ) : selectedType === 'album' ? (
                  <Music className="w-4 h-4 text-emerald-400" />
                ) : selectedType === 'collections' ? (
                  <Layers className="w-4 h-4 text-amber-400" />
                ) : (
                  <Filter className="w-4 h-4 text-indigo-400" />
                )}
                <span>
                  {selectedType === 'series'
                    ? 'Series'
                    : selectedType === 'movie'
                    ? 'Movies'
                    : selectedType === 'album'
                    ? 'Albums'
                    : selectedType === 'collections'
                    ? 'Collections'
                    : 'All Media Types'}
                </span>
                <span className="px-1.5 py-0.2 rounded-full bg-slate-800 text-[10px] font-mono text-slate-300 font-bold border border-slate-700">
                  {selectedType === 'series'
                    ? seriesCount
                    : selectedType === 'movie'
                    ? moviesCount
                    : selectedType === 'album'
                    ? albumsCount
                    : selectedType === 'collections'
                    ? universeCollections.length
                    : allCount}
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${isTypeDropdownOpen ? 'rotate-180 text-indigo-400' : ''}`} />
            </button>

            {/* Dropdown Menu Popover */}
            {isTypeDropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-700/80 rounded-xl p-1.5 shadow-2xl z-50 space-y-1">
                <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  Filter Library by Type
                </div>
                <button
                  id="dropdown-filter-all"
                  type="button"
                  onClick={() => {
                    setSelectedType('all');
                    setIsTypeDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedType === 'all'
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Layers className="w-4 h-4 text-indigo-300" />
                    <span>All Media Types</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-slate-200">
                    {allCount}
                  </span>
                </button>

                <button
                  id="dropdown-filter-series"
                  type="button"
                  onClick={() => {
                    setSelectedType('series');
                    setIsTypeDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedType === 'series'
                      ? 'bg-purple-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Tv className="w-4 h-4 text-purple-300" />
                    <span>TV Series</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-purple-200">
                    {seriesCount}
                  </span>
                </button>

                <button
                  id="dropdown-filter-movie"
                  type="button"
                  onClick={() => {
                    setSelectedType('movie');
                    setIsTypeDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedType === 'movie'
                      ? 'bg-cyan-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Film className="w-4 h-4 text-cyan-300" />
                    <span>Movies</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-cyan-200">
                    {moviesCount}
                  </span>
                </button>

                <button
                  id="dropdown-filter-album"
                  type="button"
                  onClick={() => {
                    setSelectedType('album');
                    setIsTypeDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedType === 'album'
                      ? 'bg-emerald-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Music className="w-4 h-4 text-emerald-300" />
                    <span>Music Albums</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-emerald-200">
                    {albumsCount}
                  </span>
                </button>

                <button
                  id="dropdown-filter-collections"
                  type="button"
                  onClick={() => {
                    setSelectedType('collections');
                    setActiveCollectionTab('collections');
                    setIsTypeDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                    selectedType === 'collections'
                      ? 'bg-amber-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Layers className="w-4 h-4 text-amber-300" />
                    <span>Collections & Universes</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-amber-200 tabular-nums">
                    {universeCollections.length}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* Search Bar with Debounce indicator & Clear Action */}
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-xl flex gap-2 w-full">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id="media-search-input"
                type="text"
                value={rawSearchInput}
                onChange={(e) => setRawSearchInput(e.target.value)}
                placeholder="Search or enter movie/series name to web categorize..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                {isDebouncing && (
                  <span title="Debouncing search...">
                    <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
                  </span>
                )}
                {rawSearchInput && (
                  <button
                    type="button"
                    onClick={() => setRawSearchInput('')}
                    className="p-1 rounded-md text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition cursor-pointer"
                    title="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <button
              id="media-search-submit-btn"
              type="submit"
              disabled={isLoading}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-2 transition shadow-md shadow-indigo-600/20 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Globe className="w-4 h-4 text-indigo-200" />
              <span>Search</span>
            </button>
          </form>
        </div>
      </div>

      {/* 2-COLUMN LAYOUT: Filter Sidebar (Multi-Select Genres + Date Slider) + Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* LEFT SEARCH SIDEBAR */}
        <aside className="lg:col-span-1 bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-6 shadow-xl sticky top-20">
          {/* Sidebar Header */}
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="font-bold text-white flex items-center gap-2 text-sm">
              <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
              <span>Search Filters</span>
            </h3>

            {isAnyFilterActive && (
              <button
                id="btn-sidebar-reset-filters"
                onClick={handleResetAllFilters}
                className="text-xs text-rose-400 hover:text-rose-300 font-medium transition cursor-pointer"
              >
                Reset All
              </button>
            )}
          </div>

          {/* MEDIA TYPE DROPDOWN FILTER IN SIDEBAR */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="sidebar-mediatype-select" className="font-bold text-slate-200 flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-indigo-400" />
                <span>Media Type Filter</span>
              </label>
              {selectedType !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedType('all')}
                  className="text-[10px] text-indigo-400 hover:text-indigo-300 underline font-medium cursor-pointer"
                >
                  Show All
                </button>
              )}
            </div>
            <div className="relative">
              <select
                id="sidebar-mediatype-select"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as 'all' | MediaType | 'collections')}
                className="w-full appearance-none bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-3.5 py-2.5 pr-9 text-xs text-white font-medium cursor-pointer transition shadow-inner"
              >
                <option value="all">🌟 All Media Types ({allCount})</option>
                <option value="movie">🎬 Movies ({moviesCount})</option>
                <option value="series">📺 TV Series ({seriesCount})</option>
                <option value="album">🎵 Music Albums ({albumsCount})</option>
                <option value="collections">🗂️ Collections & Universes ({universeCollections.length})</option>
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
                <ChevronDown className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>

          {/* DATE-RANGE SLIDER SECTION */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span>Release Year Range</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700/60 text-cyan-300 font-mono font-bold text-[11px]">
                {yearRange[0]} — {yearRange[1]}
              </span>
            </div>

            {/* Range Slider Controls */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>From: {yearRange[0]}</span>
                <span>To: {yearRange[1]}</span>
              </div>

              {/* Min Year Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Start Year</span>
                  <span className="font-mono text-slate-400">{yearRange[0]}</span>
                </div>
                <input
                  id="filter-year-min-slider"
                  type="range"
                  min={minLibraryYear}
                  max={maxLibraryYear}
                  value={yearRange[0]}
                  onChange={(e) => {
                    const newMin = Math.min(Number(e.target.value), yearRange[1]);
                    setYearRange([newMin, yearRange[1]]);
                  }}
                  className="w-full accent-cyan-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
              </div>

              {/* Max Year Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>End Year</span>
                  <span className="font-mono text-slate-400">{yearRange[1]}</span>
                </div>
                <input
                  id="filter-year-max-slider"
                  type="range"
                  min={minLibraryYear}
                  max={maxLibraryYear}
                  value={yearRange[1]}
                  onChange={(e) => {
                    const newMax = Math.max(Number(e.target.value), yearRange[0]);
                    setYearRange([yearRange[0], newMax]);
                  }}
                  className="w-full accent-cyan-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
                />
              </div>

              {/* Quick Decade Presets */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  onClick={() => setYearRange([2020, 2026])}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                    yearRange[0] === 2020 && yearRange[1] === 2026
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  2020s
                </button>
                <button
                  onClick={() => setYearRange([2010, 2019])}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                    yearRange[0] === 2010 && yearRange[1] === 2019
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  2010s
                </button>
                <button
                  onClick={() => setYearRange([2000, 2009])}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                    yearRange[0] === 2000 && yearRange[1] === 2009
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  2000s
                </button>
                <button
                  onClick={() => setYearRange([1970, 1999])}
                  className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                    yearRange[0] === 1970 && yearRange[1] === 1999
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  Classic (&lt;2000)
                </button>
                <button
                  onClick={() => setYearRange([minLibraryYear, maxLibraryYear])}
                  className="px-2 py-1 rounded-md text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-400 transition cursor-pointer"
                >
                  All Years
                </button>
              </div>
            </div>
          </div>

          {/* MULTI-SELECT GENRES CHECKBOXES SECTION */}
          <div className="space-y-3 pt-4 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white flex items-center gap-1.5 text-xs">
                <Filter className="w-3.5 h-3.5 text-indigo-400" />
                <span>Genres Multi-Select</span>
                {selectedGenres.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-[10px] font-bold text-white font-mono">
                    {selectedGenres.length}
                  </span>
                )}
              </span>

              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  onClick={handleSelectAllGenres}
                  className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                >
                  All
                </button>
                <span className="text-slate-600">•</span>
                <button
                  onClick={handleClearAllGenres}
                  className="text-slate-400 hover:text-slate-300 font-medium cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>

            {/* Checkboxes List */}
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-700">
              {availableGenres.map((g) => {
                const isChecked = selectedGenres.includes(g.name);
                return (
                  <label
                    key={g.name}
                    id={`checkbox-genre-${g.name.toLowerCase().replace(/\s+/g, '-')}`}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer select-none ${
                      isChecked
                        ? 'bg-indigo-950/60 text-white border border-indigo-500/40 font-semibold'
                        : 'hover:bg-slate-800/60 text-slate-300 hover:text-white border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleGenre(g.name)}
                        className="rounded border-slate-700 text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 bg-slate-900 cursor-pointer"
                      />
                      <span>{getGenreIcon(g.name)}</span>
                      <span>{g.name}</span>
                    </div>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                        isChecked ? 'bg-indigo-800 text-indigo-200' : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {g.count}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Quick Web Categorizer CTA in Sidebar */}
          <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-950/40 via-purple-950/30 to-slate-900 border border-indigo-500/20 text-xs space-y-2">
            <span className="font-semibold text-indigo-300 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-indigo-400" />
              <span>Categorize by Name</span>
            </span>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Enter any title to query web metadata and discover Sci-Fi, Drama, Comedy genres automatically.
            </p>
            <button
              onClick={() => {
                const trace = mainThreadProfiler.traceNavigation('MediaSearch', 'open-web-categorizer-sidebar');
                setCategorizerInitialQuery(searchQuery || '');
                setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
                setIsCategorizerModalOpen(true);
                trace.endSync();
              }}
              className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition shadow cursor-pointer text-center"
            >
              Open Web Categorizer
            </button>
          </div>
        </aside>

        {/* RIGHT MAIN SECTION */}
        <main className="lg:col-span-3 space-y-5">
          {/* Categories Bar for Movies & TV Shows (Sci-Fi, Drama, Comedy, Action, etc.) */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white flex items-center gap-1.5 text-sm">
                  <Tag className="w-4 h-4 text-indigo-400" />
                  <span>Movie & Series Categories</span>
                </span>
                <span className="text-slate-400 text-xs">Filter or search web categories by name</span>
              </div>

              <div className="flex items-center gap-2">
                {batchCategorizeSuccess && (
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-semibold animate-in fade-in">
                    {batchCategorizeSuccess}
                  </span>
                )}
                <button
                  onClick={handleBatchCategorizeAll}
                  disabled={isBatchCategorizing}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-indigo-300 hover:text-white text-xs font-semibold border border-indigo-500/30 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  title="Query web metadata to auto-categorize all library items into Sci-Fi, Drama, Comedy, etc."
                >
                  <Wand2 className={`w-3.5 h-3.5 text-indigo-400 ${isBatchCategorizing ? 'animate-spin' : ''}`} />
                  <span>{isBatchCategorizing ? 'Categorizing Library...' : 'Auto-Categorize All'}</span>
                </button>
                <button
                  onClick={handleCategorizeUncategorized}
                  disabled={isCategorizingUncategorized}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-cyan-300 hover:text-white text-xs font-semibold border border-cyan-500/30 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                  title="Run categorizeMediaWithRetry on all uncategorized items in library"
                >
                  <Sparkles className={`w-3.5 h-3.5 text-cyan-400 ${isCategorizingUncategorized ? 'animate-spin' : ''}`} />
                  <span>
                    {isCategorizingUncategorized
                      ? 'Categorizing...'
                      : `Categorize Uncategorized (${uncategorizedCount})`}
                  </span>
                </button>
              </div>
            </div>

            {/* Category Horizontal Scroll Ribbon */}
            <div className="flex flex-wrap items-center gap-2 pt-1 overflow-x-auto pb-1">
              {MOVIE_SERIES_CATEGORIES.map((category) => {
                const isActive = activeCategory === category.id;
                const count = categoryCounts[category.id] || 0;

                return (
                  <button
                    key={category.id}
                    id={`category-pill-${category.id}`}
                    onClick={() => setActiveCategory(category.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap border ${
                      isActive
                        ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/30 ring-1 ring-indigo-400'
                        : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <span>{category.icon}</span>
                    <span>{category.name}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                        isActive ? 'bg-indigo-900 text-indigo-100' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DYNAMIC GENRE FILTER CHIPS SECTION */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-400">
                  <Filter className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-white text-sm">Library Genres</h3>
                    <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono text-purple-300 border border-purple-500/30">
                      {availableGenres.length} {availableGenres.length === 1 ? 'Genre' : 'Genres'}
                    </span>
                    {selectedGenres.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-purple-600 text-[10px] font-bold text-white font-mono shadow-sm">
                        {selectedGenres.length} Selected
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Dynamically generated from your media library — click chips to filter titles
                  </p>
                </div>
              </div>

              {/* Quick Actions: Search input, All / Clear buttons */}
              <div className="flex items-center gap-2">
                {availableGenres.length > 6 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Find genre..."
                      value={genreSearchInput}
                      onChange={(e) => setGenreSearchInput(e.target.value)}
                      className="w-36 sm:w-44 pl-8 pr-6 py-1 bg-slate-950/80 border border-slate-700/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/40 transition"
                    />
                    {genreSearchInput && (
                      <button
                        type="button"
                        onClick={() => setGenreSearchInput('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                {selectedGenres.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllGenres}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-950/50 hover:bg-purple-900/60 border border-purple-500/40 text-purple-300 text-xs font-semibold transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear ({selectedGenres.length})</span>
                  </button>
                )}

                {availableGenres.length > 12 && !genreSearchInput && (
                  <button
                    type="button"
                    onClick={() => setShowAllGenreChips((prev) => !prev)}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
                  >
                    <span>{showAllGenreChips ? 'Show Top 12' : `All (${availableGenres.length})`}</span>
                    {showAllGenreChips ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>

            {/* Dynamic Genre Filter Chips Flow */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {/* All Genres Root Chip */}
              <button
                type="button"
                id="genre-chip-all"
                onClick={handleClearAllGenres}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer border ${
                  selectedGenres.length === 0
                    ? 'bg-purple-600 border-purple-500 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400'
                    : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
                }`}
                title="Show all media across all genres"
              >
                <span>🌟</span>
                <span>All Genres</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    selectedGenres.length === 0 ? 'bg-purple-800 text-purple-100 font-bold' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {selectedType === 'series'
                    ? seriesCount
                    : selectedType === 'movie'
                    ? moviesCount
                    : selectedType === 'album'
                    ? albumsCount
                    : allCount}
                </span>
              </button>

              {/* Dynamically Generated Genre Chips */}
              {displayedGenreChips.map((genre) => {
                const isSelected = selectedGenres.includes(genre.name);
                const chipId = `genre-chip-${genre.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

                return (
                  <button
                    key={genre.name}
                    id={chipId}
                    type="button"
                    onClick={() => handleToggleGenre(genre.name)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                      isSelected
                        ? 'bg-purple-600 border-purple-500 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400 font-bold'
                        : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
                    }`}
                    title={`${isSelected ? 'Deselect' : 'Select'} ${genre.name} (${genre.count} items)`}
                  >
                    <span>{getGenreIcon(genre.name)}</span>
                    <span>{genre.name}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono transition ${
                        isSelected ? 'bg-purple-900 text-purple-100 font-bold' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {genre.count}
                    </span>
                    {isSelected && <Check className="w-3 h-3 text-white ml-0.5" />}
                  </button>
                );
              })}

              {displayedGenreChips.length === 0 && genreSearchInput && (
                <div className="py-2 text-xs text-slate-500 italic">
                  No genres found matching "{genreSearchInput}"
                </div>
              )}
            </div>
          </div>

          {/* Active Filter Badges Bar */}
          {isAnyFilterActive && (
            <div className="bg-slate-900/60 border border-slate-800/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-400 text-[11px] font-medium">Active Filters:</span>
                {selectedType !== 'all' && (
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] flex items-center gap-1 ${
                    selectedType === 'series'
                      ? 'bg-purple-950 border-purple-700/60 text-purple-300'
                      : selectedType === 'movie'
                      ? 'bg-cyan-950 border-cyan-700/60 text-cyan-300'
                      : selectedType === 'collections'
                      ? 'bg-amber-950 border-amber-700/60 text-amber-300'
                      : 'bg-emerald-950 border-emerald-700/60 text-emerald-300'
                  }`}>
                    <span>
                      Type:{' '}
                      {selectedType === 'series'
                        ? 'TV Series'
                        : selectedType === 'movie'
                        ? 'Movies'
                        : selectedType === 'collections'
                        ? 'Collections'
                        : 'Music Albums'}
                    </span>
                    <button
                      onClick={() => setSelectedType('all')}
                      className="hover:text-white ml-0.5 cursor-pointer"
                      title="Clear type filter"
                    >
                      ×
                    </button>
                  </span>
                )}
                {activeCategory !== 'all' && (
                  <span className="px-2 py-0.5 rounded-md bg-indigo-950 border border-indigo-700/60 text-indigo-300 text-[11px] flex items-center gap-1">
                    <span>Category: {MOVIE_SERIES_CATEGORIES.find((c) => c.id === activeCategory)?.name}</span>
                    <button
                      onClick={() => setActiveCategory('all')}
                      className="hover:text-white ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
                {selectedGenres.map((genre) => (
                  <span
                    key={genre}
                    className="px-2 py-0.5 rounded-md bg-purple-950 border border-purple-700/60 text-purple-300 text-[11px] flex items-center gap-1"
                  >
                    <span>Genre: {genre}</span>
                    <button
                      onClick={() => handleToggleGenre(genre)}
                      className="hover:text-white ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {(yearRange[0] > minLibraryYear || yearRange[1] < maxLibraryYear) && (
                  <span className="px-2 py-0.5 rounded-md bg-cyan-950 border border-cyan-700/60 text-cyan-300 text-[11px] flex items-center gap-1">
                    <span>Years: {yearRange[0]}–{yearRange[1]}</span>
                    <button
                      onClick={() => setYearRange([minLibraryYear, maxLibraryYear])}
                      className="hover:text-white ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
                {searchQuery.trim() && (
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 text-[11px] flex items-center gap-1">
                    <span>Query: "{searchQuery}"</span>
                    <button
                      onClick={() => setSearchQuery('')}
                      className="hover:text-white ml-0.5 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>

              <button
                id="btn-reset-media-filters"
                onClick={handleResetAllFilters}
                className="text-[11px] text-rose-400 hover:text-rose-300 font-medium underline cursor-pointer"
              >
                Reset All Filters
              </button>
            </div>
          )}

          {/* Global Search & Discovery Indexer Status Bar */}
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span className="font-semibold text-slate-300">Global Search & Discovery Indexer</span>
              <span className="text-slate-500">•</span>
              <span className="font-mono text-slate-400">
                {indexerTelemetry.totalIndexedItems} indexed titles across TVMaze / TMDB / Local Vault
              </span>
            </div>
            <div className="flex items-center gap-2">
              {isSmartSearching && (
                <span className="flex items-center gap-1 text-indigo-400 font-mono text-[10px]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Scanning alternate DBs...</span>
                </span>
              )}
              <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
                Aliases: {indexerTelemetry.totalAliases} | Latency: ~{indexerTelemetry.lastQueryTimeMs.toFixed(1)}ms
              </span>
            </div>
          </div>

          {/* Smart Search & Discovery "Did you mean?" Suggestion Banner */}
          {smartSuggestions.length > 0 && searchQuery.trim().length > 0 && (
            <div className="bg-gradient-to-r from-indigo-950/80 via-slate-900 to-purple-950/80 border border-indigo-500/50 rounded-2xl p-4 space-y-3 shadow-xl shadow-indigo-950/20">
              <div className="flex items-center justify-between pb-2 border-b border-indigo-800/40">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                  <h4 className="text-xs font-bold text-white">Smart Search & Discovery Suggestions</h4>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-900/70 text-indigo-200 text-[10px] font-mono border border-indigo-600/40">
                    TVMaze / TMDB Fallback
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 font-mono">
                  {smartSuggestions.length} match{smartSuggestions.length > 1 ? 'es' : ''} found
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-xs text-indigo-200 flex items-center gap-1">
                  <span>💡 Did you mean:</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {smartSuggestions.map((s, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-950/80 border border-indigo-800/50 hover:border-indigo-400 rounded-xl space-y-2 transition shadow-sm group cursor-pointer"
                      onClick={() => handleApplySuggestion(s)}
                    >
                      <div className="flex items-start gap-2.5">
                        {s.posterUrl ? (
                          <img
                            src={s.posterUrl}
                            alt={s.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-14 object-cover rounded bg-slate-800 border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-14 rounded bg-indigo-950 border border-indigo-800/60 flex items-center justify-center text-indigo-400 shrink-0">
                            {s.type === 'series' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-white text-xs group-hover:text-indigo-300 transition truncate">
                              {s.title}
                            </span>
                            {s.year && (
                              <span className="text-[11px] text-slate-400 font-mono">
                                ({s.year})
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap text-[9px] font-mono">
                            <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/50 font-bold">
                              {Math.round(s.confidence)}% Match
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-300 border border-slate-700 uppercase">
                              {s.source}
                            </span>
                            {s.matchedAlias && (
                              <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-700/50">
                                Alias: {s.matchedAlias}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {s.overview && (
                        <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                          {s.overview}
                        </p>
                      )}

                      <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/60 text-[10px]">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleApplySuggestion(s);
                          }}
                          className="flex-1 py-1 px-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition text-center cursor-pointer"
                        >
                          Select "{s.title}"
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleInspectSuggestion(s);
                          }}
                          className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition cursor-pointer"
                        >
                          Inspect
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Results Header Status & Sort Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400 px-1 bg-slate-900/40 p-2.5 rounded-xl border border-slate-800/80">
            <div className="flex items-center gap-2 flex-wrap">
              <div>
                Showing <span className="text-white font-bold">{sortedAndFilteredMedia.length}</span> media item
                {sortedAndFilteredMedia.length === 1 ? '' : 's'} in{' '}
                <span className="text-indigo-400 font-semibold capitalize">
                  {activeCategory !== 'all'
                    ? MOVIE_SERIES_CATEGORIES.find((c) => c.id === activeCategory)?.name
                    : selectedType === 'all'
                    ? 'All Media'
                    : selectedType === 'series'
                    ? 'TV Series'
                    : selectedType === 'movie'
                    ? 'Movies'
                    : selectedType === 'collections'
                    ? 'Collections'
                    : 'Music Albums'}
                </span>
              </div>
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-200 underline text-[11px] cursor-pointer"
                >
                  Clear Search
                </button>
              )}
            </div>

            {/* Sort Controls */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              {/* Quick 1-Click Genre Affinity Toggle Pill */}
              <button
                id="btn-toggle-genre-affinity"
                onClick={() => setSortBy(sortBy === 'affinity' ? 'rating-desc' : 'affinity')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                  sortBy === 'affinity'
                    ? 'bg-gradient-to-r from-emerald-900/80 to-teal-900/80 border-emerald-500/60 text-emerald-200 shadow-md shadow-emerald-950/40 ring-1 ring-emerald-500/40'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-700'
                }`}
                title="Sort by user's most-watched genres from watch history"
              >
                <Sparkles className={`w-3.5 h-3.5 ${sortBy === 'affinity' ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`} />
                <span>Genre Affinity</span>
                {topAffinityGenres.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-950 text-emerald-300 text-[10px] font-mono border border-emerald-700/50">
                    {topAffinityGenres.length}
                  </span>
                )}
              </button>

              {/* Sort Dropdown */}
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300">
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                <label htmlFor="media-sort-select" className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
                  Sort:
                </label>
                <select
                  id="media-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MediaSortOption)}
                  className="bg-transparent text-xs text-slate-200 focus:outline-hidden cursor-pointer font-medium"
                >
                  <option value="affinity" className="bg-slate-900 text-emerald-300">
                    🎯 Genre Affinity (Watch History)
                  </option>
                  <option value="rating-desc" className="bg-slate-900 text-slate-200">
                    ⭐ Highest Rating
                  </option>
                  <option value="year-desc" className="bg-slate-900 text-slate-200">
                    📅 Newest Releases
                  </option>
                  <option value="year-asc" className="bg-slate-900 text-slate-200">
                    📅 Oldest Releases
                  </option>
                  <option value="title-asc" className="bg-slate-900 text-slate-200">
                    🔤 Title (A → Z)
                  </option>
                  <option value="title-desc" className="bg-slate-900 text-slate-200">
                    🔤 Title (Z → A)
                  </option>
                  <option value="recently-added" className="bg-slate-900 text-slate-200">
                    ⚡ Recently Added / Imported
                  </option>
                </select>
              </div>
            </div>
          </div>

          {/* Genre Affinity Active Profile Banner */}
          {sortBy === 'affinity' && (
            <div className="bg-gradient-to-r from-emerald-950/70 via-slate-900 to-teal-950/70 border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg shadow-emerald-950/20">
              <div className="flex items-start sm:items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-900/60 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0 shadow-inner">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>Genre Affinity Sort Active</span>
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Personalized
                      </span>
                    </h4>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {topAffinityGenres.length > 0 ? (
                      <span>
                        Prioritizing your top watched genres:{' '}
                        <strong className="text-emerald-300">
                          {topAffinityGenres
                            .slice(0, 3)
                            .map((g) => `${g.genre} (${g.watchCount} watch${g.watchCount > 1 ? 'es' : ''})`)
                            .join(', ')}
                        </strong>
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        No watch history recorded yet. As you stream and finish items, your top genres will automatically boost here.
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-center shrink-0">
                {topAffinityGenres.length > 0 && (
                  <button
                    id="btn-open-affinity-breakdown"
                    onClick={() => setShowAffinityBreakdownModal(true)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-900/40 hover:bg-emerald-800/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                  >
                    <Info className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Affinity Weights ({totalWatchEventsCount} events)</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Empty State */}
          {sortedAndFilteredMedia.length === 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 sm:p-12 text-center space-y-6 shadow-xl">
              <div className="w-16 h-16 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center mx-auto text-slate-400 shadow-inner">
                {smartSuggestions.length > 0 ? (
                  <Sparkles className="w-8 h-8 text-amber-400 animate-pulse" />
                ) : (
                  <Globe className="w-8 h-8 text-indigo-400" />
                )}
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-white">
                  {smartSuggestions.length > 0
                    ? `No local matches found for "${searchQuery}", but Smart Search found recommendations:`
                    : 'No media found for this category/filter'}
                </h3>
                <p className="text-sm text-slate-400 max-w-lg mx-auto">
                  {smartSuggestions.length > 0
                    ? 'Our Global Search Indexer queried TVMaze, TMDB and the Encyclopedic Vault to find the closest matches:'
                    : 'You can search the web by title to discover and download categories, plot synopses, and folder paths directly.'}
                </p>
              </div>

              {/* Suggestions in Empty State */}
              {smartSuggestions.length > 0 && (
                <div className="max-w-2xl mx-auto space-y-2 text-left pt-2">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Did you mean one of these titles?</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {smartSuggestions.map((s, i) => (
                      <div
                        key={i}
                        onClick={() => handleApplySuggestion(s)}
                        className="p-3 bg-slate-950/90 border border-amber-500/30 hover:border-amber-400 rounded-xl flex items-center gap-3 transition cursor-pointer group shadow-sm"
                      >
                        {s.posterUrl ? (
                          <img
                            src={s.posterUrl}
                            alt={s.title}
                            referrerPolicy="no-referrer"
                            className="w-10 h-14 object-cover rounded bg-slate-800 border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-14 rounded bg-amber-950/60 border border-amber-800/60 flex items-center justify-center text-amber-400 shrink-0">
                            {s.type === 'series' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-white text-xs group-hover:text-amber-300 transition truncate">
                            {s.title} {s.year ? `(${s.year})` : ''}
                          </div>
                          <div className="flex items-center gap-1.5 text-[9px] font-mono mt-0.5">
                            <span className="text-emerald-400 font-bold">{Math.round(s.confidence)}% Match</span>
                            <span className="text-slate-500">•</span>
                            <span className="text-slate-400 uppercase">{s.source}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleApplySuggestion(s);
                            }}
                            className="mt-1.5 text-[10px] text-amber-400 group-hover:text-amber-300 font-semibold underline"
                          >
                            Load "{s.title}" →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  onClick={handleResetAllFilters}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  Reset Filters
                </button>
                <button
                  onClick={() => handleOpenCategorizerForTitle(searchQuery || 'Severance')}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-md shadow-indigo-600/30 cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  <span>Search Web for "{searchQuery || 'Title'}"</span>
                </button>
              </div>
            </div>
          )}

          {/* Top Collections Panel with Movies, Series, Music & Collections */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-indigo-600/20 text-indigo-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Media Collections & Universes</h3>
                <p className="text-xs text-slate-400">Browse unified franchise collections across movies, series, and music</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setActiveCollectionTab('collections');
                  setSelectedType('collections');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCollectionTab === 'collections' || selectedType === 'collections'
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-amber-300" />
                <span>Collections / Universes ({universeCollections.length})</span>
              </button>
              <button
                onClick={() => {
                  setActiveCollectionTab('all');
                  setSelectedType('all');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCollectionTab === 'all' && selectedType === 'all'
                    ? 'bg-indigo-600 text-white shadow-md'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
                }`}
              >
                <span>All Media ({allCount})</span>
              </button>
              <button
                onClick={() => {
                  setActiveCollectionTab('movie');
                  setSelectedType('movie');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCollectionTab === 'movie' || selectedType === 'movie'
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
                }`}
              >
                <Film className="w-3.5 h-3.5 text-emerald-300" />
                <span>Movies ({moviesCount})</span>
              </button>
              <button
                onClick={() => {
                  setActiveCollectionTab('series');
                  setSelectedType('series');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCollectionTab === 'series' || selectedType === 'series'
                    ? 'bg-cyan-600 text-white shadow-md'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
                }`}
              >
                <Tv className="w-3.5 h-3.5 text-cyan-300" />
                <span>Series ({seriesCount})</span>
              </button>
              <button
                onClick={() => {
                  setActiveCollectionTab('album');
                  setSelectedType('album');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeCollectionTab === 'album' || selectedType === 'album'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
                }`}
              >
                <Music className="w-3.5 h-3.5 text-purple-300" />
                <span>Music ({albumsCount})</span>
              </button>
              {onOpenCollectionsTab && (
                <button
                  onClick={onOpenCollectionsTab}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Manage Collections
                </button>
              )}
            </div>
          </div>

          {/* Media Results Area (CSS Grid layout with consistent 16:10 thumbnails & Framer Motion hover zoom) */}
          <section id="media-results-area" aria-label="Media results" className="w-full">
            {activeCollectionTab === 'collections' || selectedType === 'collections' ? (
              <div
                id="media-collections-grid"
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch"
              >
                {universeCollections
                  .filter((col) => {
                    const q = debouncedSearchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      col.name.toLowerCase().includes(q) ||
                      (col.folderPath || '').toLowerCase().includes(q) ||
                      col.items.some((item) => item.title.toLowerCase().includes(q))
                    );
                  })
                  .map((col) => (
                  <motion.article
                    key={col.id}
                    initial="rest"
                    animate="rest"
                    whileHover="hover"
                    variants={shouldReduceMotion ? CARD_VARIANTS_REDUCED : COLLECTION_CARD_VARIANTS}
                    transition={MEDIA_CARD_TRANSITION}
                    onClick={() => setSelectedUniverseModal(col)}
                    className="bg-slate-900 border border-slate-800 hover:border-indigo-500/60 rounded-xl overflow-hidden flex flex-col group cursor-pointer transition-colors"
                  >
                    <div className="relative w-full aspect-[16/10] bg-slate-950 overflow-hidden border-b border-slate-800 shrink-0">
                      <LazyThumbnail
                        src={col.posterUrl || COLLECTION_FALLBACK_POSTER}
                        alt={col.name}
                        variants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
                        transition={POSTER_IMG_TRANSITION}
                        className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-200 will-change-transform"
                        fallback={
                          <motion.img
                            src={COLLECTION_FALLBACK_POSTER}
                            alt={col.name}
                            variants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
                            transition={POSTER_IMG_TRANSITION}
                            className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-200 will-change-transform"
                          />
                        }
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                      <div className="absolute bottom-3 left-4 right-4">
                        <p className="text-[11px] font-mono text-indigo-300 truncate">
                          {col.folderPath
                            ? `Folder: ${col.folderPath}`
                            : col.source === 'custom' || col.source === 'hybrid'
                            ? 'Custom Universe'
                            : 'Franchise Universe'}
                        </p>
                        <h4 className="text-base font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                          {col.name}
                        </h4>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-2.5">
                        <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                          {col.overview}
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Film className="w-3.5 h-3.5 text-cyan-400" />
                            <span>{col.movies.length} Movies</span>
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Tv className="w-3.5 h-3.5 text-purple-400" />
                            <span>{col.series.length} Series</span>
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Music className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{col.music.length} Albums</span>
                          </span>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                          {col.items.length} Joined Titles
                        </span>
                        <button className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-xs transition-colors whitespace-nowrap shrink-0">
                          Explore Universe
                        </button>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </div>
            ) : (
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
            )}
          </section>
        </main>
      </div>

      {/* Genre Affinity Breakdown Modal */}
      {showAffinityBreakdownModal && (
        <div
          id="genre-affinity-breakdown-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-400">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Genre Affinity Breakdown</h3>
                  <p className="text-xs text-slate-400">
                    Calculated dynamically from your watch history and completion rates
                  </p>
                </div>
              </div>
              <button
                id="btn-close-affinity-modal"
                onClick={() => setShowAffinityBreakdownModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Explanation box */}
            <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-xs text-slate-300 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>How Affinity Scoring Works</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Each watch session contributes to genre weights. Completed movies & series award <strong>2.5× weight</strong>, partial progress scales by watched percentage, and longer watch durations provide proportional bonuses.
              </p>
            </div>

            {/* Genres score bars list */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Top Watched Genres ({topAffinityGenres.length})
              </h4>

              {topAffinityGenres.length === 0 ? (
                <div className="py-6 text-center text-slate-500 text-xs italic">
                  No watch history recorded yet. Start watching media to generate affinity scores!
                </div>
              ) : (
                <div className="space-y-2.5">
                  {topAffinityGenres.map((affinity) => (
                    <div
                      key={affinity.genre}
                      className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm capitalize">
                            {affinity.genre}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-700/50 text-emerald-300 font-mono text-[10px] font-bold">
                            {affinity.percentage}% Affinity
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-slate-400 text-[11px] font-mono">
                          <span>{affinity.watchCount} watch{affinity.watchCount !== 1 ? 'es' : ''}</span>
                          <span className="text-slate-600">•</span>
                          <span className="text-emerald-400">{affinity.completedCount} completed</span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(8, affinity.percentage))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Total history events: <strong className="text-slate-200">{totalWatchEventsCount}</strong>
              </span>
              <button
                onClick={() => setShowAffinityBreakdownModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Subtitles Fetcher Modal (lazy-mounted when opened) */}
      {isBulkSubtitlesModalOpen && (
        <Suspense fallback={null}>
          <BulkSubtitlesModal
            isOpen={isBulkSubtitlesModalOpen}
            onClose={() => setIsBulkSubtitlesModalOpen(false)}
            mediaLibrary={mediaLibrary}
            watchedItemsMap={watchedItemsMap}
          />
        </Suspense>
      )}

      {/* Universe / Franchise Collection Detail Modal */}
      {selectedUniverseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
          <div className="w-full max-w-4xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 max-h-[90vh] flex flex-col">
            <div className="relative h-48 sm:h-64 bg-slate-900 overflow-hidden shrink-0">
              <img
                src={selectedUniverseModal.posterUrl}
                alt={selectedUniverseModal.name}
                className="w-full h-full object-cover opacity-80"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />
              <div className="absolute top-4 right-4">
                <button
                  onClick={() => setSelectedUniverseModal(null)}
                  className="p-2 rounded-xl bg-black/60 hover:bg-black text-slate-300 hover:text-white transition-colors cursor-pointer border border-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="absolute bottom-6 left-6 right-6">
                <span className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 text-xs font-semibold mb-2 inline-flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Franchise Universe Collection</span>
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                  {selectedUniverseModal.name}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-2xl line-clamp-2">
                  {selectedUniverseModal.overview}
                </p>
              </div>
            </div>

            <div className="p-6 flex-1 overflow-y-auto space-y-6">
              {selectedUniverseModal.movies.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                    <Film className="w-4 h-4" />
                    <span>Movies ({selectedUniverseModal.movies.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedUniverseModal.movies.map((mov) => (
                      <div
                        key={mov.id}
                        onClick={() => {
                          setSelectedUniverseModal(null);
                          onOpenDetails(mov);
                        }}
                        className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                      >
                        <img src={mov.posterUrl} alt={mov.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">{mov.title}</h4>
                          <p className="text-[11px] text-slate-400">{mov.year} • ★ {mov.rating}</p>
                          <p className="text-[11px] text-slate-300 truncate mt-1">{mov.overview}</p>
                        </div>
                        {onPlayMedia && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedUniverseModal(null);
                              onPlayMedia(mov);
                            }}
                            className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 shadow"
                            title="Play Movie"
                          >
                            <Play className="w-3.5 h-3.5 fill-white" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedUniverseModal.series.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-cyan-400 flex items-center gap-2">
                    <Tv className="w-4 h-4" />
                    <span>TV Series ({selectedUniverseModal.series.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedUniverseModal.series.map((ser) => (
                      <div
                        key={ser.id}
                        onClick={() => {
                          setSelectedUniverseModal(null);
                          onOpenDetails(ser);
                        }}
                        className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                      >
                        <img src={ser.posterUrl} alt={ser.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">{ser.title}</h4>
                          <p className="text-[11px] text-slate-400">{ser.year} • {ser.seasons?.length || 1} Season(s)</p>
                          <p className="text-[11px] text-slate-300 truncate mt-1">{ser.overview}</p>
                        </div>
                        {onPlayMedia && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedUniverseModal(null);
                              onPlayMedia(ser);
                            }}
                            className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 shadow"
                            title="Play Series"
                          >
                            <Play className="w-3.5 h-3.5 fill-white" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedUniverseModal.music.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-sm font-bold text-purple-400 flex items-center gap-2">
                    <Music className="w-4 h-4" />
                    <span>Music & Soundtracks ({selectedUniverseModal.music.length})</span>
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedUniverseModal.music.map((mus) => (
                      <div
                        key={mus.id}
                        onClick={() => {
                          setSelectedUniverseModal(null);
                          onOpenDetails(mus);
                        }}
                        className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-purple-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                      >
                        <img src={mus.posterUrl} alt={mus.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-bold text-white truncate">{mus.title}</h4>
                          <p className="text-[11px] text-slate-400">{mus.year} • Music Album</p>
                          <p className="text-[11px] text-slate-300 truncate mt-1">{mus.overview}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Total media items joined in {selectedUniverseModal.name}: <strong className="text-white">{selectedUniverseModal.items.length}</strong>
              </span>
              <button
                onClick={() => setSelectedUniverseModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                Close Collection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
