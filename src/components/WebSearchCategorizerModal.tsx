import React, { Profiler, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { generateId } from '../utils/idGenerator';
import { useDynamicRowHeight, useListRef } from 'react-window';
import { FileCode, Globe, ListFilter, Search, X } from 'lucide-react';
import { MediaMetadata, MediaType, SambaShareNode } from '../types';
import {
  isMediaInUnsortedPath,
  isMediaMissingArtwork,
  isMediaMissingGenres,
  isMediaMissingSynopsis,
} from '../utils/mediaExtractor';
import { type CategorizerDiagnosticLog } from '../utils/metadataCategorizer';
import { mainThreadProfiler } from '../utils/performanceProfiler';
import { createRafLatest } from '../utils/rafBatcher';
import {
  POPULAR_SEARCH_PRESETS,
  type UncategorizedRowExtraProps,
  type UncatCategoryFilter,
  type UncatSubFilter,
  type UncatNavItem,
  type UncatNavCellExtraProps,
  type SearchPresetItem,
  type PresetNavCellExtraProps,
  type ApiLogItemEntry,
  type ApiLogRowExtraProps,
} from './categorizer/CategorizerRows';
import { CategorizerLogsDrawer } from './categorizer/CategorizerPanels';
import { useDefectSummary } from './categorizer/useDefectSummary';
import { useBatchCategorizer } from './categorizer/useBatchCategorizer';
import { useWebCategorizerSearch } from './categorizer/useWebCategorizerSearch';
import { UncategorizedMediaPanel } from './categorizer/UncategorizedMediaPanel';
import { SearchCategorizePanel } from './categorizer/SearchCategorizePanel';

interface WebSearchCategorizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveCategorizedMedia: (media: MediaMetadata) => void;
  onImportMediaBatch?: (items: MediaMetadata[]) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  onOpenManualMatch?: (media: MediaMetadata) => void;
  onOpenApiDebugger?: () => void;
  onOpenClassifierModal?: () => void;
  initialQuery?: string;
  initialType?: MediaType | 'all';
  mediaLibrary?: MediaMetadata[];
  sambaTree?: SambaShareNode[];
}

export const WebSearchCategorizerModal: React.FC<WebSearchCategorizerModalProps> = React.memo(({
  isOpen,
  onClose,
  onSaveCategorizedMedia,
  onImportMediaBatch,
  onPlayMedia,
  onOpenInNfoStudio,
  onOpenManualMatch,
  onOpenApiDebugger,
  onOpenClassifierModal,
  initialQuery = '',
  initialType = 'all',
  mediaLibrary = [],
  sambaTree = [],
}) => {
  const [activeTabFilter, setActiveTabFilter] = useState<'search' | 'uncategorized'>('search');
  const [uncatCategoryFilter, setUncatCategoryFilter] = useState<UncatCategoryFilter>('all');
  const [uncatSubFilter, setUncatSubFilter] = useState<UncatSubFilter>('all');
  const [uncatSearchQuery, setUncatSearchQuery] = useState('');
  const deferredUncatSearchQuery = useDeferredValue(uncatSearchQuery);
  const [showAllLibraryInUncat, setShowAllLibraryInUncat] = useState(false);

  const [apiLogs, setApiLogs] = useState<ApiLogItemEntry[]>([]);
  const [showLogsPanel, setShowLogsPanel] = useState(false);
  const activeTaskAbortRef = useRef<AbortController | null>(null);
  const apiLogsBufferRef = useRef<ApiLogItemEntry[]>([]);
  const logFlushRafRef = useRef<ReturnType<typeof createRafLatest<ApiLogItemEntry[]>> | null>(null);
  const showLogsPanelRef = useRef(showLogsPanel);
  showLogsPanelRef.current = showLogsPanel;

  useEffect(() => {
    logFlushRafRef.current = createRafLatest<ApiLogItemEntry[]>((entries) => {
      setApiLogs(entries);
    }, 120);
    return () => {
      logFlushRafRef.current?.cancel();
      logFlushRafRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (showLogsPanel) {
      setApiLogs([...apiLogsBufferRef.current]);
    }
  }, [showLogsPanel]);

  const appendApiLog = useCallback((entry: CategorizerDiagnosticLog) => {
    const newEntry: ApiLogItemEntry = {
      id: generateId('cat'),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    apiLogsBufferRef.current = [newEntry, ...apiLogsBufferRef.current.slice(0, 49)];
    if (showLogsPanelRef.current) {
      logFlushRafRef.current?.schedule([...apiLogsBufferRef.current]);
    }
  }, []);

  const uncatListRef = useListRef(null);
  const modalProfilerOnRender = useMemo(
    () => mainThreadProfiler.createReactProfilerCallback('WebSearchCategorizerModal'),
    []
  );

  useEffect(() => {
    if (!isOpen) {
      if (activeTaskAbortRef.current) {
        activeTaskAbortRef.current.abort();
        activeTaskAbortRef.current = null;
      }
      return;
    }
    const stopMonitor = mainThreadProfiler.startScopeMonitor('WebSearchCategorizerModal');
    const navTrace = mainThreadProfiler.traceNavigation('WebSearchCategorizerModal', 'open-modal', {
      libraryCount: mediaLibrary.length,
      sambaRootCount: sambaTree.length,
    });
    navTrace.endSync();
    return () => {
      stopMonitor();
    };
  }, [isOpen, mediaLibrary.length, sambaTree.length]);

  const [batchRunningFlag, setBatchRunningFlag] = useState(false);

  const {
    flagsById,
    incompleteItems,
    unsortedPathCount,
    unimportedUnsorted,
  } = useDefectSummary({
    isOpen,
    activeTabFilter,
    mediaLibrary,
    sambaTree,
    batchProcessing: batchRunningFlag,
  });

  const sourceUncatList = showAllLibraryInUncat ? mediaLibrary : incompleteItems;

  const batchTargetItems = useMemo(() => {
    if (!isOpen) return [] as MediaMetadata[];
    if (uncatCategoryFilter === 'all') return incompleteItems;
    return incompleteItems.filter((item) => item.type === uncatCategoryFilter);
  }, [isOpen, incompleteItems, uncatCategoryFilter]);

  const uncatCategoryLabel =
    uncatCategoryFilter === 'movie'
      ? 'Movies'
      : uncatCategoryFilter === 'series'
      ? 'Series'
      : uncatCategoryFilter === 'album'
      ? 'Music'
      : 'All';

  const {
    batchProcessing,
    batchProgress,
    batchMessage,
    batchError,
    setBatchError,
    handleImportUnsortedFromTree,
    handleBatchCategorizeAll,
  } = useBatchCategorizer({
    activeTaskAbortRef,
    uncatCategoryFilter,
    uncatCategoryLabel,
    batchTargetItems,
    unimportedUnsorted,
    onSaveCategorizedMedia,
    onImportMediaBatch,
    appendApiLog,
    setUncatCategoryFilter,
    setUncatSubFilter,
    setShowAllLibraryInUncat,
  });

  useEffect(() => {
    setBatchRunningFlag(batchProcessing);
  }, [batchProcessing]);

  const {
    query,
    setQuery,
    mediaType,
    setMediaType,
    yearHint,
    setYearHint,
    isSearching,
    errorMsg,
    setErrorMsg,
    resultData,
    detectedCategories,
    selectedPrimaryCategory,
    setSelectedPrimaryCategory,
    isSaved,
    setActiveSourceItem,
    handleSearch,
    handleSearchRef,
    handleSave,
    handleCategorizeAndPlay,
  } = useWebCategorizerSearch({
    initialQuery,
    initialType,
    mediaLibrary,
    activeTaskAbortRef,
    appendApiLog,
    onSaveCategorizedMedia,
    onPlayMedia,
    onClose,
  });

  const {
    seriesIncompleteCount,
    movieIncompleteCount,
    albumIncompleteCount,
    categoryScopedCount,
    scopedUnsortedCount,
    scopedMissingGenCount,
    scopedMissingSynCount,
    scopedMissingArtCount,
  } = useMemo(() => {
    if (!isOpen || activeTabFilter !== 'uncategorized') {
      return {
        seriesIncompleteCount: 0,
        movieIncompleteCount: 0,
        albumIncompleteCount: 0,
        categoryScopedCount: 0,
        scopedUnsortedCount: 0,
        scopedMissingGenCount: 0,
        scopedMissingSynCount: 0,
        scopedMissingArtCount: 0,
      };
    }
    let series = 0;
    let movie = 0;
    let album = 0;
    let scopedTotal = 0;
    let unsorted = 0;
    let missingGen = 0;
    let missingSyn = 0;
    let missingArt = 0;

    for (let i = 0; i < sourceUncatList.length; i++) {
      const m = sourceUncatList[i];
      if (m.type === 'series') series++;
      else if (m.type === 'movie') movie++;
      else if (m.type === 'album') album++;

      if (uncatCategoryFilter === 'all' || m.type === uncatCategoryFilter) {
        scopedTotal++;
        const flags = flagsById.get(m.id);
        if (flags ? flags.inUnsorted : isMediaInUnsortedPath(m)) unsorted++;
        if (flags ? flags.missingGen : isMediaMissingGenres(m)) missingGen++;
        if (flags ? flags.missingSyn : isMediaMissingSynopsis(m)) missingSyn++;
        if (flags ? flags.missingArt : isMediaMissingArtwork(m)) missingArt++;
      }
    }

    return {
      seriesIncompleteCount: series,
      movieIncompleteCount: movie,
      albumIncompleteCount: album,
      categoryScopedCount: scopedTotal,
      scopedUnsortedCount: unsorted,
      scopedMissingGenCount: missingGen,
      scopedMissingSynCount: missingSyn,
      scopedMissingArtCount: missingArt,
    };
  }, [isOpen, activeTabFilter, sourceUncatList, uncatCategoryFilter, flagsById]);

  const filteredUncategorized = useMemo(() => {
    if (!isOpen || activeTabFilter !== 'uncategorized') return [] as MediaMetadata[];
    return mainThreadProfiler.profileSyncTask(
      'WebSearchCategorizerModal',
      'filterUncategorized',
      () => {
        const qLower = deferredUncatSearchQuery.trim().toLowerCase();

        return sourceUncatList.filter((item) => {
          if (uncatCategoryFilter !== 'all' && item.type !== uncatCategoryFilter) return false;
          if (qLower) {
            const matchText =
              item.title.toLowerCase().includes(qLower) ||
              (item.folderPath || '').toLowerCase().includes(qLower) ||
              (item.recommendedFolderStructure || '').toLowerCase().includes(qLower);
            if (!matchText) return false;
          }

          const flags = flagsById.get(item.id);
          if (uncatSubFilter === 'unsorted') return flags ? flags.inUnsorted : isMediaInUnsortedPath(item);
          if (uncatSubFilter === 'synopsis') return flags ? flags.missingSyn : isMediaMissingSynopsis(item);
          if (uncatSubFilter === 'artwork') return flags ? flags.missingArt : isMediaMissingArtwork(item);
          if (uncatSubFilter === 'genres') return flags ? flags.missingGen : isMediaMissingGenres(item);
          return true;
        });
      },
      { sourceCount: sourceUncatList.length, category: uncatCategoryFilter, filter: uncatSubFilter }
    );
  }, [isOpen, activeTabFilter, sourceUncatList, uncatCategoryFilter, deferredUncatSearchQuery, uncatSubFilter, flagsById]);

  const dynamicUncatRowHeight = useDynamicRowHeight({
    defaultRowHeight: 88,
    key: `${uncatCategoryFilter}-${uncatSubFilter}-${showAllLibraryInUncat}-${filteredUncategorized.length}`,
  });

  const getUncatRowKey = useCallback(
    (index: number, data: UncategorizedRowExtraProps) => data.items[index]?.id || `uncat-${index}`,
    []
  );

  const handleSwitchTab = useCallback(
    (nextTab: 'search' | 'uncategorized') => {
      const trace = mainThreadProfiler.traceNavigation(
        'WebSearchCategorizerModal',
        `switch-tab:${nextTab}`,
        { itemCount: incompleteItems.length }
      );
      setActiveTabFilter(nextTab);
      trace.endSync();
    },
    [incompleteItems.length]
  );

  const handleSelectUncatCategory = useCallback(
    (nextCategory: UncatCategoryFilter) => {
      const trace = mainThreadProfiler.traceNavigation('WebSearchCategorizerModal', `category-filter:${nextCategory}`);
      setUncatCategoryFilter(nextCategory);
      try {
        uncatListRef.current?.scrollToRow({ index: 0 });
      } catch (err) {
        console.warn('[WebSearchCategorizerModal] Failed scrolling uncategorized list on category change:', err);
      }
      trace.endSync();
    },
    [uncatListRef]
  );

  const handleSelectUncatFilter = useCallback(
    (nextFilter: UncatSubFilter) => {
      const trace = mainThreadProfiler.traceNavigation('WebSearchCategorizerModal', `sub-filter:${nextFilter}`);
      setUncatSubFilter(nextFilter);
      try {
        uncatListRef.current?.scrollToRow({ index: 0 });
      } catch (err) {
        console.warn('[WebSearchCategorizerModal] Failed scrolling uncategorized list on filter change:', err);
      }
      trace.endSync();
    },
    [uncatListRef]
  );

  const uncatNavItems: UncatNavItem[] = useMemo(
    () => [
      { id: 'all', label: 'All Issues', count: categoryScopedCount, activeClass: 'bg-amber-600 text-white', width: 112 },
      { id: 'unsorted', label: 'Unsorted Path', count: scopedUnsortedCount, activeClass: 'bg-orange-600 text-white', width: 132 },
      { id: 'genres', label: 'Needs Genres', count: scopedMissingGenCount, activeClass: 'bg-indigo-600 text-white', width: 134 },
      { id: 'synopsis', label: 'No Synopsis', count: scopedMissingSynCount, activeClass: 'bg-red-600 text-white', width: 124 },
      { id: 'artwork', label: 'No Artwork', count: scopedMissingArtCount, activeClass: 'bg-cyan-600 text-white', width: 118 },
    ],
    [categoryScopedCount, scopedUnsortedCount, scopedMissingGenCount, scopedMissingSynCount, scopedMissingArtCount]
  );

  const uncatNavCellProps: UncatNavCellExtraProps = useMemo(
    () => ({
      items: uncatNavItems,
      activeFilter: uncatSubFilter,
      onSelectFilter: handleSelectUncatFilter,
    }),
    [uncatNavItems, uncatSubFilter, handleSelectUncatFilter]
  );

  const getUncatNavColWidth = useCallback((index: number, data: UncatNavCellExtraProps) => data.items[index]?.width ?? 116, []);
  const getUncatNavColKey = useCallback(
    ({ columnIndex, data }: { columnIndex: number; data: UncatNavCellExtraProps; rowIndex: number }) =>
      data.items[columnIndex]?.id || `nav-${columnIndex}`,
    []
  );

  const handleSelectItemForWebCategorize = useCallback(
    (item: MediaMetadata) => {
      setActiveSourceItem(item);
      setActiveTabFilter('search');
      setQuery(item.title);
      setMediaType(item.type);
      if (item.year) setYearHint(item.year.toString());
      void handleSearchRef.current(item.title, item.type);
    },
    [setActiveSourceItem, setQuery, setMediaType, setYearHint, handleSearchRef]
  );

  const uncatRowProps: UncategorizedRowExtraProps = useMemo(
    () => ({
      items: filteredUncategorized,
      flagsById,
      hasManualMatch: Boolean(onOpenManualMatch),
      onSelectForWebCategorize: handleSelectItemForWebCategorize,
      onManualMatch: onOpenManualMatch,
    }),
    [filteredUncategorized, flagsById, onOpenManualMatch, handleSelectItemForWebCategorize]
  );

  const handleSelectPreset = useCallback(
    (preset: SearchPresetItem) => {
      const normalizedType: MediaType | 'all' =
        preset.type === 'movie' || preset.type === 'series' || preset.type === 'album' ? preset.type : 'all';
      setQuery(preset.name);
      setMediaType(normalizedType);
      void handleSearchRef.current(preset.name, normalizedType);
    },
    [setQuery, setMediaType, handleSearchRef]
  );

  const presetCellProps: PresetNavCellExtraProps = useMemo(
    () => ({ presets: POPULAR_SEARCH_PRESETS, onSelectPreset: handleSelectPreset }),
    [handleSelectPreset]
  );

  const getPresetColWidth = useCallback((index: number, data: PresetNavCellExtraProps) => {
    const p = data.presets[index];
    if (!p) return 150;
    return Math.min(260, Math.max(125, (p.name.length + p.category.length) * 7 + 44));
  }, []);

  const getPresetColKey = useCallback(
    ({ columnIndex, data }: { columnIndex: number; data: PresetNavCellExtraProps; rowIndex: number }) =>
      data.presets[columnIndex]?.name || `preset-${columnIndex}`,
    []
  );

  const apiLogRowProps: ApiLogRowExtraProps = useMemo(() => ({ logs: apiLogs }), [apiLogs]);
  const dynamicApiLogRowHeight = useDynamicRowHeight({
    defaultRowHeight: 120,
    key: `${showLogsPanel}-${apiLogs.length}`,
  });
  const getApiLogRowKey = useCallback(
    (index: number, data: ApiLogRowExtraProps) => data.logs[index]?.id || `apilog-${index}`,
    []
  );

  if (!isOpen) return null;

  return (
    <Profiler id="WebSearchCategorizerModal" onRender={modalProfilerOnRender}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 animate-in fade-in duration-150">
        <div className="relative w-full max-w-3xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
          {/* Modal Header */}
          <div className="flex items-center justify-between px-6 py-4 bg-slate-900 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-500 text-white shadow-md shadow-indigo-500/20">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <span>Web Search & Media Categorizer</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-indigo-950 border border-indigo-700/60 text-indigo-300">
                    AI Web Grounded
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Discover official genres, synopsis & Kodi/Plex file structures, or inspect uncategorized files.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLogsPanel(!showLogsPanel)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                  showLogsPanel
                    ? 'bg-amber-600 text-white border-amber-500'
                    : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border-slate-700'
                }`}
                title="Toggle API Diagnostic Logs & Response Headers"
              >
                <FileCode className="w-3.5 h-3.5 text-amber-400" />
                <span>Logs ({apiLogs.length})</span>
              </button>
              <button
                onClick={onClose}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Modal Top View Switcher Tabs */}
          <div className="flex items-center gap-2 px-6 pt-3 pb-2.5 bg-slate-900/90 border-b border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => handleSwitchTab('search')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTabFilter === 'search'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-950 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search & Categorize</span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('uncategorized')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTabFilter === 'uncategorized'
                  ? 'bg-amber-600 text-white shadow-xs ring-1 ring-amber-400/50'
                  : 'bg-slate-950 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5 text-amber-400" />
              <span>Uncategorized Media</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                  activeTabFilter === 'uncategorized'
                    ? 'bg-amber-950 text-amber-200'
                    : 'bg-amber-950/80 text-amber-400 border border-amber-800/60'
                }`}
              >
                {incompleteItems.length}
              </span>
            </button>
          </div>

          {/* Modal Body */}
          <div className="p-6 overflow-y-auto space-y-6">
            {activeTabFilter === 'uncategorized' && (
              <UncategorizedMediaPanel
                uncatCategoryFilter={uncatCategoryFilter}
                uncatCategoryLabel={uncatCategoryLabel}
                batchTargetItems={batchTargetItems}
                batchProcessing={batchProcessing}
                batchProgress={batchProgress}
                batchMessage={batchMessage}
                batchError={batchError}
                onDismissBatchError={() => setBatchError(null)}
                showLogsPanel={showLogsPanel}
                apiLogsCount={apiLogs.length}
                onToggleLogs={() => setShowLogsPanel((prev) => !prev)}
                onBatchCategorizeAll={handleBatchCategorizeAll}
                onSelectUncatCategory={handleSelectUncatCategory}
                sourceUncatListLength={sourceUncatList.length}
                movieIncompleteCount={movieIncompleteCount}
                seriesIncompleteCount={seriesIncompleteCount}
                albumIncompleteCount={albumIncompleteCount}
                uncatNavItems={uncatNavItems}
                getUncatNavColWidth={getUncatNavColWidth}
                getUncatNavColKey={getUncatNavColKey}
                uncatNavCellProps={uncatNavCellProps}
                uncatSearchQuery={uncatSearchQuery}
                onChangeUncatSearchQuery={setUncatSearchQuery}
                unimportedUnsorted={unimportedUnsorted}
                onImportUnsortedFromTree={handleImportUnsortedFromTree}
                onOpenClassifierModal={onOpenClassifierModal}
                onCloseModal={onClose}
                filteredUncategorized={filteredUncategorized}
                sambaTree={sambaTree}
                mediaLibraryCount={mediaLibrary.length}
                showAllLibraryInUncat={showAllLibraryInUncat}
                incompleteCount={incompleteItems.length}
                onShowAllLibraryInUncat={() => {
                  setUncatCategoryFilter('all');
                  setUncatSubFilter('all');
                  setUncatSearchQuery('');
                  setShowAllLibraryInUncat(true);
                }}
                onShowUncatOnly={() => setShowAllLibraryInUncat(false)}
                uncatListRef={uncatListRef}
                dynamicUncatRowHeight={dynamicUncatRowHeight}
                uncatRowProps={uncatRowProps}
                getUncatRowKey={getUncatRowKey}
              />
            )}

            {activeTabFilter === 'search' && (
              <SearchCategorizePanel
                incompleteCount={incompleteItems.length}
                unsortedPathCount={unsortedPathCount}
                unimportedUnsorted={unimportedUnsorted}
                onSwitchToUncategorized={() => handleSwitchTab('uncategorized')}
                query={query}
                onChangeQuery={setQuery}
                mediaType={mediaType}
                onChangeMediaType={setMediaType}
                yearHint={yearHint}
                onChangeYearHint={setYearHint}
                isSearching={isSearching}
                onSubmitSearch={() => {
                  setActiveSourceItem(null);
                  void handleSearch();
                }}
                getPresetColWidth={getPresetColWidth}
                getPresetColKey={getPresetColKey}
                presetCellProps={presetCellProps}
                errorMsg={errorMsg}
                onDismissError={() => setErrorMsg(null)}
                resultData={resultData}
                detectedCategories={detectedCategories}
                selectedPrimaryCategory={selectedPrimaryCategory}
                onSelectPrimaryCategory={setSelectedPrimaryCategory}
                isSaved={isSaved}
                onSave={handleSave}
                onPlayMedia={onPlayMedia}
                onCategorizeAndPlay={handleCategorizeAndPlay}
                onOpenInNfoStudio={onOpenInNfoStudio}
                onCloseModal={onClose}
              />
            )}
          </div>

          {showLogsPanel && (
            <CategorizerLogsDrawer
              apiLogs={apiLogs}
              dynamicApiLogRowHeight={dynamicApiLogRowHeight}
              apiLogRowProps={apiLogRowProps}
              getApiLogRowKey={getApiLogRowKey}
              onOpenApiDebugger={onOpenApiDebugger}
              onClearLogs={() => setApiLogs([])}
              onCloseLogs={() => setShowLogsPanel(false)}
            />
          )}
        </div>
      </div>
    </Profiler>
  );
});
