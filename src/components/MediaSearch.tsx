import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useReducedMotion } from 'motion/react';
import { MediaMetadata, MediaType, MediaCollection, SambaConfig, EpisodeMetadata, TrackMetadata, MediaSortOption, SambaShareNode } from '../types';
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
import { MediaSearchRetryBanner } from './media/MediaSearchRetryBanner';
import { MediaSearchModals } from './media/MediaSearchModals';
import { useMediaBatchCategorize, type MediaRetryBannerState } from './media/useMediaBatchCategorize';
import { useMediaLibraryPersistence } from './media/useMediaLibraryPersistence';
import { useMediaFiltering } from './media/useMediaFiltering';
import { getGenreIcon } from '../utils/mediaAffinity';
import { mainThreadProfiler } from '../utils/performanceProfiler';
import { ContinueWatchingShelf } from './media/ContinueWatchingShelf';
import { MediaBulkActionsBar } from './media/MediaBulkActionsBar';
import { MediaBulkSelectGrid } from './media/MediaBulkSelectGrid';
import { useMediaFileImport } from './media/useMediaFileImport';
import { useMediaBulkActions } from './media/useMediaBulkActions';
import { useMediaSearchSmartState } from './media/useMediaSearchSmartState';
import { SavedFilterPresetsBar } from './media/SavedFilterPresetsBar';
import { type LibraryFilterPreset } from '../utils/mediaCurationHelpers';
import { buildContinueWatchingList } from '../utils/continueWatching';
import type { SmartSearchSuggestion } from '../utils/globalSearchIndexer';
import {
  extractUniquePersonalTags,
  usePersonalCurationMap,
} from '../utils/personalCurationStore';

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

const RECENT_CARD_VARIANTS = { rest: { y: 0 }, hover: { y: -3 } };
const CARD_VARIANTS_REDUCED = { rest: { y: 0 }, hover: { y: 0 } };
const MEDIA_CARD_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };
const POSTER_IMG_VARIANTS = { rest: { scale: 1 }, hover: { scale: 1.05 } };
const POSTER_IMG_VARIANTS_REDUCED = { rest: { scale: 1 }, hover: { scale: 1 } };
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

  const [rawSearchInput, setRawSearchInput] = useState('');
  const debouncedSearchQuery = useDebounce(rawSearchInput, 300);
  const isDebouncing = rawSearchInput.trim() !== debouncedSearchQuery.trim();
  const searchQuery = rawSearchInput;
  const setSearchQuery = setRawSearchInput;

  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const typeDropdownRef = useRef<HTMLDivElement>(null);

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
  const [internalSelectedType, setInternalSelectedType] = useState<'all' | MediaType | 'collections'>('all');
  const selectedType = selectedMediaType !== undefined ? selectedMediaType : internalSelectedType;
  const selectedTypeRef = useRef(selectedType);
  selectedTypeRef.current = selectedType;
  const setSelectedType = (type: 'all' | MediaType | 'collections') => {
    setInternalSelectedType(type);
    onSelectMediaType?.(type);
  };
  const [originFilter, setOriginFilter] = useState<'all' | 'imported' | 'curated'>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [selectedPersonalTag, setSelectedPersonalTag] = useState<string>('all');
  const [minPersonalRating, setMinPersonalRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<MediaSortOption>('affinity');
  const curationMap = usePersonalCurationMap();
  const availablePersonalTags = useMemo(
    () => extractUniquePersonalTags(curationMap),
    [curationMap]
  );
  const [isLoading] = useState(false);
  const [pushedIds, setPushedIds] = useState<Record<string, boolean>>({});
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});
  const toggleExpandCard = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedCardIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const recentScrollRef = useRef<HTMLDivElement>(null);
  const {
    isDragging,
    isDiagnosticImportArmed,
    setIsDiagnosticImportArmed,
    fileInputRef,
    diagnosticFileInputRef,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDiagnosticDragOver,
    handleDiagnosticDrop,
    handleFileInputChange,
    handleDiagnosticFileInputChange,
  } = useMediaFileImport(onImportFiles);

  const [isCategorizerModalOpen, setIsCategorizerModalOpen] = useState(false);
  const [isBulkSubtitlesModalOpen, setIsBulkSubtitlesModalOpen] = useState(false);
  const [categorizerInitialQuery, setCategorizerInitialQuery] = useState('');
  const [categorizerInitialType, setCategorizerInitialType] = useState<MediaType | 'all'>('all');
  const [showAffinityBreakdownModal, setShowAffinityBreakdownModal] = useState(false);
  const [retryBanner, setRetryBanner] = useState<MediaRetryBannerState | null>(null);

  const [activeCollectionTab, setActiveCollectionTab] = useState<'all' | 'collections' | 'movie' | 'series' | 'album'>('all');
  const [selectedUniverseModal, setSelectedUniverseModal] = useState<UniverseCollection | null>(null);

  const {
    watchlistIds,
    recentlyAdded,
    watchedItemsMap,
    rawHistory,
    savedDbIds,
    fileIntegrityMap,
    toggleWatchlist,
    toggleWatchedStatus,
    verifyFileIntegrity,
    handleSaveToSqlite,
  } = useMediaLibraryPersistence({
    mediaLibrary,
    initialWatchlistIds,
    setRetryBanner,
  });

  const [dismissedContinueIds, setDismissedContinueIds] = useState<Set<string>>(() => new Set());

  const continueWatchingItems = useMemo(
    () => buildContinueWatchingList(rawHistory, mediaLibrary, dismissedContinueIds, 10),
    [rawHistory, mediaLibrary, dismissedContinueIds]
  );

  const { minLibraryYear, maxLibraryYear } = useMemo(() => {
    const years = mediaLibrary.map((m) => m.year).filter((y): y is number => Boolean(y) && !isNaN(y));
    const min = years.length > 0 ? Math.min(...years) : 1970;
    const max = years.length > 0 ? Math.max(...years) : 2026;
    return { minLibraryYear: Math.min(min, 1970), maxLibraryYear: Math.max(max, 2026) };
  }, [mediaLibrary]);

  const [yearRange, setYearRange] = useState<[number, number]>([1970, 2026]);
  useEffect(() => {
    setYearRange([minLibraryYear, maxLibraryYear]);
  }, [minLibraryYear, maxLibraryYear]);

  const {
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
  } = useMediaFiltering({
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
    curationMap,
    selectedPersonalTag,
    minPersonalRating,
  });

  const {
    isBulkSelectMode,
    bulkSelectedIds,
    toggleSelectMode,
    selectAllVisible,
    clearSelection,
    toggleItemSelection,
    bulkAddToWatchlist,
    bulkMarkWatched,
    bulkAddToCollection,
  } = useMediaBulkActions({
    visibleItems: sortedAndFilteredMedia,
    watchlistIds,
    watchedItemsMap,
    customCollections,
    toggleWatchlist,
    toggleWatchedStatus,
  });

  const {
    smartSuggestions,
    isSmartSearching,
    indexerTelemetry,
    universeCollections,
    customPresets,
    activePresetId,
    setActivePresetId,
    saveCustomPreset,
    deleteCustomPreset,
  } = useMediaSearchSmartState({
    mediaLibrary,
    safeMediaLibrary,
    sambaTree,
    customCollections,
    debouncedSearchQuery,
    selectedType,
    onIndexedDbSearch,
  });

  useEffect(() => {
    if (selectedType === 'collections') {
      setActiveCollectionTab('collections');
    } else if (selectedType === 'movie' || selectedType === 'series' || selectedType === 'album') {
      setActiveCollectionTab(selectedType);
    } else {
      setActiveCollectionTab((prev) => (prev === 'collections' ? 'collections' : 'all'));
    }
  }, [selectedType]);

  const handleApplyFilterPreset = (preset: LibraryFilterPreset) => {
    setActivePresetId(preset.id);
    setSelectedType(preset.selectedType);
    setOriginFilter(preset.originFilter);
    setActiveCategory(preset.activeCategory);
    setSelectedGenres(preset.selectedGenres);
    setMinRating(preset.minRating);
    setSortBy(preset.sortBy);
    setSearchQuery(preset.searchQuery || '');
    setYearRange([
      preset.yearMin ?? minLibraryYear,
      preset.yearMax ?? maxLibraryYear,
    ]);
  };

  const handleToggleGenre = (genreName: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genreName) ? prev.filter((g) => g !== genreName) : [...prev, genreName]
    );
  };
  const handleSelectAllGenres = () => setSelectedGenres(availableGenres.map((g) => g.name));
  const handleClearAllGenres = () => setSelectedGenres([]);

  const handleSelectGenreOrCategory = useCallback((g: string) => {
    const matchedCat = MOVIE_SERIES_CATEGORIES.find((c) =>
      c.keywords.some((k) => g.toLowerCase().includes(k))
    );
    if (matchedCat) setActiveCategory(matchedCat.id);
    else handleToggleGenre(g);
  }, []);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;
    const matched = mediaLibrary.filter((m) =>
      m.title.toLowerCase().includes(query.toLowerCase())
    );
    if (matched.length === 0) {
      setCategorizerInitialQuery(query);
      setCategorizerInitialType(selectedType === 'collections' ? 'all' : selectedType);
      setIsCategorizerModalOpen(true);
    }
  };

  const handleApplySuggestion = (s: SmartSearchSuggestion) => {
    setSearchQuery(s.title);
    if (s.type) setSelectedType(s.type);
    if (s.preloadedMetadata && onSaveCategorizedMedia) {
      const exists = mediaLibrary.some(
        (m) => m.id === s.preloadedMetadata!.id || m.title.toLowerCase() === s.title.toLowerCase()
      );
      if (!exists) onSaveCategorizedMedia(s.preloadedMetadata);
    }
  };

  const handleInspectSuggestion = (s: SmartSearchSuggestion) => {
    if (s.preloadedMetadata) onOpenDetails(s.preloadedMetadata);
    else handleOpenCategorizerForTitle(s.title, s.type);
  };

  const handleOpenCategorizerForTitle = useCallback((title: string, type?: MediaType) => {
    const trace = mainThreadProfiler.traceNavigation('MediaSearch', 'open-web-categorizer', { title });
    const curType = selectedTypeRef.current;
    setCategorizerInitialQuery(title);
    setCategorizerInitialType(type || (curType !== 'all' && curType !== 'collections' ? curType : 'all'));
    setIsCategorizerModalOpen(true);
    trace.endSync();
  }, []);

  const handleCloseCategorizerModal = useCallback(() => setIsCategorizerModalOpen(false), []);
  const handleSaveFromCategorizer = useCallback(
    (media: MediaMetadata) => onSaveCategorizedMedia?.(media),
    [onSaveCategorizedMedia]
  );
  const handleManualMatchFromCategorizer = useCallback(
    (media: MediaMetadata) => {
      setIsCategorizerModalOpen(false);
      onOpenManualMatch?.(media.title, media.type);
    },
    [onOpenManualMatch]
  );

  const {
    isBatchCategorizing,
    isCategorizingUncategorized,
    batchCategorizeSuccess,
    handleBatchCategorizeAll,
    handleCategorizeUncategorized,
  } = useMediaBatchCategorize({
    mediaLibrary,
    onImportMediaBatch,
    onSaveCategorizedMedia,
    setRetryBanner,
  });

  const handlePresetClick = (presetQuery: string, type: MediaType) => {
    setSearchQuery(presetQuery);
    setSelectedType(type);
  };

  const handlePush = useCallback(
    (media: MediaMetadata) => {
      onPushToSamba(media);
      setPushedIds((prev) => ({ ...prev, [media.id]: true }));
      setTimeout(() => setPushedIds((prev) => ({ ...prev, [media.id]: false })), 3000);
    },
    [onPushToSamba]
  );

  const scrollRecent = (direction: 'left' | 'right') => {
    recentScrollRef.current?.scrollBy({ left: direction === 'left' ? -320 : 320, behavior: 'smooth' });
  };

  const handleResetAllFilters = () => {
    setActiveCategory('all');
    setSelectedGenres([]);
    setGenreSearchInput('');
    setYearRange([minLibraryYear, maxLibraryYear]);
    setMinRating(0);
    setSearchQuery('');
    setSelectedType('all');
    setOriginFilter('all');
    setSelectedPersonalTag('all');
    setMinPersonalRating(0);
    setActivePresetId(null);
  };

  const isAnyFilterActive =
    selectedType !== 'all' ||
    activeCategory !== 'all' ||
    selectedGenres.length > 0 ||
    yearRange[0] > minLibraryYear ||
    yearRange[1] < maxLibraryYear ||
    minRating > 0 ||
    selectedPersonalTag !== 'all' ||
    minPersonalRating > 0 ||
    rawSearchInput.trim().length > 0 ||
    originFilter !== 'all';

  return (
    <div className="space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,audio/*,.mkv,.mp4,.m4v,.avi,.mov,.wmv,.webm,.flv,.ts,.m2ts,.mts,.vob,.ogv,.3gp,.flac,.mp3,.m4a,.m4b,.wav,.ogg,.opus,.aac,.alac,.aiff,.iso,.img,.epub,.pdf,.cbz,.cbr"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={diagnosticFileInputRef}
        id="diagnostic-import-file-input"
        type="file"
        multiple
        className="hidden"
        onChange={handleDiagnosticFileInputChange}
      />

      <MediaSearchModals
        isCategorizerModalOpen={isCategorizerModalOpen}
        onCloseCategorizerModal={handleCloseCategorizerModal}
        categorizerInitialQuery={categorizerInitialQuery}
        categorizerInitialType={categorizerInitialType}
        mediaLibrary={mediaLibrary}
        sambaTree={sambaTree}
        onOpenApiDebugger={onOpenApiDebugger}
        onOpenClassifierModal={onOpenClassifierModal}
        onImportMediaBatch={onImportMediaBatch}
        onSaveFromCategorizer={handleSaveFromCategorizer}
        onPlayMedia={onPlayMedia}
        onOpenInNfoStudio={onOpenInNfoStudio}
        onManualMatchFromCategorizer={handleManualMatchFromCategorizer}
        showAffinityBreakdownModal={showAffinityBreakdownModal}
        onCloseAffinityBreakdownModal={() => setShowAffinityBreakdownModal(false)}
        topAffinityGenres={topAffinityGenres}
        totalWatchEventsCount={totalWatchEventsCount}
        isBulkSubtitlesModalOpen={isBulkSubtitlesModalOpen}
        onCloseBulkSubtitlesModal={() => setIsBulkSubtitlesModalOpen(false)}
        watchedItemsMap={watchedItemsMap}
        selectedUniverseModal={selectedUniverseModal}
        onCloseUniverseModal={() => setSelectedUniverseModal(null)}
        onOpenDetails={onOpenDetails}
      />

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
          if (onTriggerLocalImport) onTriggerLocalImport();
          else fileInputRef.current?.click();
        }}
        isDiagnosticImportArmed={isDiagnosticImportArmed}
        onTriggerDiagnosticImport={() => {
          setIsDiagnosticImportArmed(true);
          diagnosticFileInputRef.current?.click();
        }}
        onDiagnosticDragOver={handleDiagnosticDragOver}
        onDiagnosticDrop={handleDiagnosticDrop}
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
        <MediaSearchRetryBanner
          message={retryBanner.message}
          onRetry={() => retryBanner.retryAction()}
          onDismiss={() => setRetryBanner(null)}
        />
      )}

      <ContinueWatchingShelf
        items={continueWatchingItems}
        onResume={(media, ep) => onPlayMedia?.(media, ep)}
        onOpenDetails={onOpenDetails}
        onDismiss={(historyId) =>
          setDismissedContinueIds((prev) => {
            const next = new Set(prev);
            next.add(historyId);
            return next;
          })
        }
      />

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
        posterVariants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
        posterTransition={POSTER_IMG_TRANSITION}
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

          <SavedFilterPresetsBar
            customPresets={customPresets}
            activePresetId={activePresetId}
            isAnyFilterActive={isAnyFilterActive}
            onApplyPreset={handleApplyFilterPreset}
            onSaveCurrentPreset={(name) =>
              saveCustomPreset(name, {
                selectedType,
                originFilter,
                activeCategory,
                selectedGenres,
                minRating,
                sortBy,
                searchQuery,
                yearMin: yearRange[0],
                yearMax: yearRange[1],
              })
            }
            onDeletePreset={deleteCustomPreset}
          />

          <MediaResultsHeaderBar
            totalCount={sortedAndFilteredMedia.length}
            activeCategory={activeCategory}
            selectedType={selectedType}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            sortBy={sortBy}
            onChangeSort={setSortBy}
            minRating={minRating}
            onChangeMinRating={setMinRating}
            availablePersonalTags={availablePersonalTags}
            selectedPersonalTag={selectedPersonalTag}
            onChangePersonalTag={setSelectedPersonalTag}
            minPersonalRating={minPersonalRating}
            onChangeMinPersonalRating={setMinPersonalRating}
            isIndexedQuerying={isIndexedQuerying}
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

          <MediaBulkActionsBar
            isSelectMode={isBulkSelectMode}
            selectedCount={bulkSelectedIds.size}
            visibleCount={sortedAndFilteredMedia.length}
            collections={customCollections}
            onToggleSelectMode={toggleSelectMode}
            onSelectAllVisible={selectAllVisible}
            onClearSelection={clearSelection}
            onBulkAddToWatchlist={bulkAddToWatchlist}
            onBulkMarkWatched={bulkMarkWatched}
            onBulkAddToCollection={bulkAddToCollection}
          />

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
            {isBulkSelectMode ? (
              <MediaBulkSelectGrid
                items={sortedAndFilteredMedia}
                selectedIds={bulkSelectedIds}
                onToggleItem={toggleItemSelection}
              />
            ) : (
              <VirtualizedMediaGrid
                items={sortedAndFilteredMedia}
                layoutKey={`${selectedType}-${originFilter}-${activeCategory}-${selectedGenres.join(',')}-${yearRange[0]}-${yearRange[1]}-${minRating}-${selectedPersonalTag}-${minPersonalRating}-${debouncedSearchQuery}-${sortBy}`}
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
                curationMap={curationMap}
                onSelectPersonalTag={(tag) => setSelectedPersonalTag((prev) => (prev === tag ? 'all' : tag))}
              />
            )}
          </MediaCollectionsGridPanel>
        </main>
      </div>
    </div>
  );
});
