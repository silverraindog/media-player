import React, { Profiler, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { generateId } from '../utils/idGenerator';
import { useDynamicRowHeight, useListRef } from 'react-window';
import { FileCode, Globe, ListFilter, Search, X } from 'lucide-react';
import { MediaMetadata, MediaType, SambaShareNode } from '../types';
import { resolveMediaWithFallback } from '../utils/clientMediaResolver';
import {
  fetchSecondaryMetadata,
  isMediaInUnsortedPath,
  isMediaMissingArtwork,
  isMediaMissingGenres,
  isMediaMissingSynopsis,
  nodeToMediaMetadata,
} from '../utils/mediaExtractor';
import { categorizeMediaWithRetry, type CategorizerDiagnosticLog } from '../utils/metadataCategorizer';
import { mainThreadProfiler } from '../utils/performanceProfiler';
import { createRafBatcher, createRafLatest } from '../utils/rafBatcher';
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
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [activeSourceItem, setActiveSourceItem] = useState<MediaMetadata | null>(null);
  const [showAllLibraryInUncat, setShowAllLibraryInUncat] = useState(false);

  const [query, setQuery] = useState(initialQuery);
  const [mediaType, setMediaType] = useState<MediaType | 'all'>(initialType);
  const [yearHint, setYearHint] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultData, setResultData] = useState<MediaMetadata | null>(null);
  const [detectedCategories, setDetectedCategories] = useState<string[]>([]);
  const [selectedPrimaryCategory, setSelectedPrimaryCategory] = useState<string>('Drama');
  const [isSaved, setIsSaved] = useState(false);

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

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
    if (initialType) setMediaType(initialType);
  }, [initialQuery, initialType]);

  const uncatListRef = useListRef(null);
  const modalProfilerOnRender = useMemo(
    () => mainThreadProfiler.createReactProfilerCallback('WebSearchCategorizerModal'),
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    const stopMonitor = mainThreadProfiler.startScopeMonitor('WebSearchCategorizerModal');
    const navTrace = mainThreadProfiler.traceNavigation('WebSearchCategorizerModal', 'open-modal', {
      libraryCount: mediaLibrary.length,
      sambaRootCount: sambaTree.length,
    });
    navTrace.endSync();
    return () => {
      stopMonitor();
    };
  }, [isOpen]);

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
    batchProcessing,
  });

  const sourceUncatList = showAllLibraryInUncat ? mediaLibrary : incompleteItems;

  useEffect(() => {
    if (!isOpen && activeTaskAbortRef.current) {
      activeTaskAbortRef.current.abort();
      activeTaskAbortRef.current = null;
    }
  }, [isOpen]);

  const handleImportUnsortedFromTree = () => {
    if (unimportedUnsorted.fileNodes.length === 0) return;
    const extracted: MediaMetadata[] = [];
    for (const entry of unimportedUnsorted.fileNodes) {
      const converted = nodeToMediaMetadata(entry.node, entry.parentPath);
      if (converted) {
        extracted.push({ ...converted, status: 'uncategorized' });
      }
    }
    if (extracted.length > 0) {
      if (onImportMediaBatch) {
        onImportMediaBatch(extracted);
      } else {
        extracted.forEach((item) => onSaveCategorizedMedia(item));
      }
      setBatchMessage(`Imported ${extracted.length} media item(s) from Unsorted / Staging folders for categorization.`);
      setUncatCategoryFilter('all');
      setUncatSubFilter('unsorted');
      setShowAllLibraryInUncat(false);
    }
  };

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

  const handleBatchCategorizeAll = async () => {
    if (batchTargetItems.length === 0 || batchProcessing) return;
    const scopeLabel = uncatCategoryLabel;
    const targetSnapshot = [...batchTargetItems];

    activeTaskAbortRef.current?.abort();
    const batchAbort = new AbortController();
    activeTaskAbortRef.current = batchAbort;

    setBatchProcessing(true);
    setBatchProgress({ current: 0, total: targetSnapshot.length });
    setBatchMessage(null);
    setBatchError(null);

    appendApiLog({
      method: 'BATCH_START',
      url: `categorize://${uncatCategoryFilter}`,
      requestBody: { categoryScope: uncatCategoryFilter, categoryLabel: scopeLabel, totalItems: targetSnapshot.length },
      status: 200,
      statusText: `Started (${scopeLabel})`,
      headers: {},
    });

    let completedCount = 0;
    let successCount = 0;
    let failedCount = 0;
    const CONCURRENCY = 3;

    const savesBatcher = createRafBatcher<MediaMetadata>(
      (chunk) => {
        React.startTransition(() => {
          if (onImportMediaBatch) onImportMediaBatch(chunk);
          else chunk.forEach((m) => onSaveCategorizedMedia(m));
        });
      },
      { maxPerFrame: 35, minIntervalMs: 120 }
    );

    const progressRaf = createRafLatest<{ current: number; total: number }>((next) => setBatchProgress(next), 100);

    const processItem = async (item: MediaMetadata) => {
      if (batchAbort.signal.aborted) return;
      try {
        let itemData = await categorizeMediaWithRetry(item.title, item.type, item.year, {
          maxRetries: 1,
          timeoutMs: 4000,
          signal: batchAbort.signal,
          onDiagnosticLog: appendApiLog,
        });

        if (batchAbort.signal.aborted) return;

        if (!itemData) {
          const fallbackResolved = await resolveMediaWithFallback(item.title, item.type, item.year, batchAbort.signal);
          if (batchAbort.signal.aborted) return;
          appendApiLog({
            method: 'CLIENT_RESOLVER',
            url: `fallback://${item.type}/${encodeURIComponent(item.title)}`,
            requestBody: { title: item.title, type: item.type, year: item.year },
            status: fallbackResolved ? 200 : 404,
            statusText: fallbackResolved ? `200 OK (${fallbackResolved.source || 'Client Fallback'})` : 'No Fallback Match',
            headers: { 'x-resolver': 'clientMediaResolver' },
            responseBody: fallbackResolved
              ? { title: fallbackResolved.title, type: fallbackResolved.type, genres: fallbackResolved.genres, source: fallbackResolved.source }
              : undefined,
            error: fallbackResolved ? undefined : `No metadata resolved for "${item.title}"`,
          });
          itemData = fallbackResolved;
        }

        if (itemData) {
          savesBatcher.push({
            ...item,
            ...itemData,
            id: item.id,
            title: item.title,
            folderPath: item.folderPath || itemData.recommendedFolderStructure,
            path: item.path || itemData.path,
            playbackUrl: item.playbackUrl || itemData.playbackUrl,
            collectionNames: item.collectionNames || itemData.collectionNames,
            status: 'categorized',
          });
          successCount++;
        } else {
          failedCount++;
        }
      } catch (e: any) {
        if (batchAbort.signal.aborted) return;
        failedCount++;
        console.warn(`Failed to auto-categorize ${item.title}:`, e);
        appendApiLog({
          method: 'BATCH_ITEM_ERROR',
          url: `categorize://${encodeURIComponent(item.title)}`,
          requestBody: { id: item.id, title: item.title, type: item.type },
          status: 500,
          statusText: 'Item Categorization Failed',
          headers: {},
          error: e?.message || String(e),
        });
      } finally {
        completedCount++;
        if (!batchAbort.signal.aborted) {
          progressRaf.schedule({ current: completedCount, total: targetSnapshot.length });
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    };

    let nextIndex = 0;
    const workerCount = Math.min(CONCURRENCY, targetSnapshot.length);
    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (!batchAbort.signal.aborted) {
          const idx = nextIndex++;
          if (idx >= targetSnapshot.length) break;
          await processItem(targetSnapshot[idx]);
        }
      })
    );

    if (batchAbort.signal.aborted) {
      savesBatcher.cancel();
      progressRaf.cancel();
    } else {
      savesBatcher.flushNow();
      progressRaf.flushNow();
    }

    if (activeTaskAbortRef.current === batchAbort) activeTaskAbortRef.current = null;

    if (!batchAbort.signal.aborted) {
      appendApiLog({
        method: 'BATCH_COMPLETE',
        url: `categorize://${uncatCategoryFilter}`,
        requestBody: { categoryScope: uncatCategoryFilter, categoryLabel: scopeLabel },
        status: successCount > 0 || failedCount === 0 ? 200 : 207,
        statusText: `Finished (${successCount}/${targetSnapshot.length} updated)`,
        headers: {},
        responseBody: { categoryScope: scopeLabel, updatedCount: successCount, failedCount, totalItems: targetSnapshot.length },
      });

      setBatchProcessing(false);
      if (failedCount > 0 && successCount === 0) {
        setBatchError(`Batch categorization failed for all ${failedCount} ${scopeLabel.toLowerCase()} item(s). Check backend connection or logs and retry.`);
      } else if (failedCount > 0) {
        setBatchError(`Categorized ${successCount} of ${targetSnapshot.length} item(s); ${failedCount} failed and can be retried.`);
      } else {
        setBatchMessage(`Batch categorization (${scopeLabel}) complete! Updated ${successCount} of ${targetSnapshot.length} item(s).`);
        setTimeout(() => setBatchMessage(null), 5000);
      }
    } else {
      setBatchProcessing(false);
    }
  };

  const handleSearchRef = useRef<(targetQuery?: string, targetType?: MediaType | 'all') => Promise<void>>(async () => {});

  const handleSearch = async (targetQuery?: string, targetType?: MediaType | 'all') => {
    const q = (targetQuery || query).trim();
    if (!q) {
      setErrorMsg('Please enter a movie or series title to categorize.');
      return;
    }

    activeTaskAbortRef.current?.abort();
    const searchAbort = new AbortController();
    activeTaskAbortRef.current = searchAbort;

    setIsSearching(true);
    setErrorMsg(null);
    setIsSaved(false);

    const effectiveType = targetType || mediaType;

    try {
      const parsedYear = yearHint ? parseInt(yearHint, 10) : undefined;
      let media: MediaMetadata | null = await categorizeMediaWithRetry(q, effectiveType, parsedYear, {
        maxRetries: 2,
        timeoutMs: 8000,
        signal: searchAbort.signal,
        onDiagnosticLog: appendApiLog,
      });
      if (searchAbort.signal.aborted) return;

      if (!media) {
        console.info(`[Media Resolver] Primary endpoint returned non-JSON / HTML / incomplete for "${q}". Activating secondary metadata fetcher (TVMaze)...`);
        try {
          const secondary = await fetchSecondaryMetadata(q, effectiveType, parsedYear, searchAbort.signal);
          if (searchAbort.signal.aborted) return;

          if (secondary) {
            media = secondary;
            appendApiLog({
              method: 'SECONDARY_FALLBACK',
              url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: yearHint || undefined },
              status: 200,
              statusText: '200 OK (TVMaze Secondary Fallback)',
              headers: { 'content-type': 'application/json', 'x-fallback-provider': 'TVMaze API' },
              responseBody: { success: true, source: secondary.source, title: secondary.title, type: secondary.type, genres: secondary.genres, year: secondary.year },
            });
          } else {
            appendApiLog({
              method: 'SECONDARY_FALLBACK',
              url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: yearHint || undefined },
              status: 404,
              statusText: 'No Secondary Match',
              headers: { 'x-fallback-provider': 'TVMaze / iTunes' },
              error: `Secondary metadata providers returned no match for "${q}". Falling back to client resolver.`,
            });
            const resolved = await resolveMediaWithFallback(q, effectiveType, parsedYear, searchAbort.signal);
            if (searchAbort.signal.aborted) return;
            appendApiLog({
              method: 'CLIENT_RESOLVER',
              url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: parsedYear },
              status: resolved ? 200 : 404,
              statusText: resolved ? `200 OK (${resolved.source || 'Client Resolver'})` : 'No Client Match',
              headers: { 'x-resolver': 'clientMediaResolver' },
              responseBody: resolved ? { title: resolved.title, type: resolved.type, genres: resolved.genres, source: resolved.source } : undefined,
              error: resolved ? undefined : `Client fallback resolver could not find metadata for "${q}".`,
            });
            if (resolved) media = resolved;
          }
        } catch (resolverErr: any) {
          if (searchAbort.signal.aborted) return;
          console.warn('Secondary / universal resolver warning:', resolverErr);
          appendApiLog({
            method: 'SECONDARY_FALLBACK',
            url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
            requestBody: { name: q, type: effectiveType, year: parsedYear },
            status: 500,
            statusText: 'Secondary Provider Error',
            headers: {},
            error: resolverErr?.message || String(resolverErr),
          });
          const resolved = await resolveMediaWithFallback(q, effectiveType, parsedYear, searchAbort.signal);
          if (searchAbort.signal.aborted) return;
          appendApiLog({
            method: 'CLIENT_RESOLVER',
            url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
            requestBody: { name: q, type: effectiveType, year: parsedYear },
            status: resolved ? 200 : 404,
            statusText: resolved ? `200 OK (${resolved.source || 'Client Resolver'})` : 'No Client Match',
            headers: { 'x-resolver': 'clientMediaResolver' },
            responseBody: resolved ? { title: resolved.title, type: resolved.type, genres: resolved.genres, source: resolved.source } : undefined,
            error: resolved ? undefined : `Client fallback resolver could not find metadata for "${q}".`,
          });
          if (resolved) media = resolved;
        }
      }

      if (searchAbort.signal.aborted) return;

      if (!media) {
        const local = mediaLibrary.find(
          (m) => m.title.toLowerCase() === q.toLowerCase() || m.title.toLowerCase().includes(q.toLowerCase())
        );
        if (local) {
          appendApiLog({
            method: 'LOCAL_MATCH',
            url: `library://${local.id}`,
            requestBody: { query: q, type: effectiveType },
            status: 200,
            statusText: '200 OK (Local Library Match)',
            headers: { 'x-source': 'mediaLibrary' },
            responseBody: { title: local.title, type: local.type, genres: local.genres, year: local.year },
          });
          setResultData(local);
          setDetectedCategories(local.genres || ['Drama']);
          setSelectedPrimaryCategory(local.genres?.[0] || 'Drama');
          return;
        }
        throw new Error('Unable to retrieve media details after retries and fallbacks.');
      }

      setResultData(media);
      setDetectedCategories(media.genres || ['Drama']);
      setSelectedPrimaryCategory(media.genres?.[0] || 'Drama');
    } catch (err: any) {
      if (searchAbort.signal.aborted) return;
      console.error('Web categorization search error:', err);
      try {
        const resolved = await resolveMediaWithFallback(
          q,
          effectiveType,
          yearHint ? parseInt(yearHint, 10) : undefined,
          searchAbort.signal
        );
        if (searchAbort.signal.aborted) return;
        if (resolved) {
          appendApiLog({
            method: 'CLIENT_RESOLVER',
            url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
            requestBody: { query: q, type: effectiveType },
            status: 200,
            statusText: `200 OK (Recovery: ${resolved.source || 'Client Resolver'})`,
            headers: { 'x-resolver': 'clientMediaResolver' },
            responseBody: { title: resolved.title, type: resolved.type, genres: resolved.genres },
          });
          setResultData(resolved);
          setDetectedCategories(resolved.genres || ['Drama']);
          setSelectedPrimaryCategory(resolved.genres?.[0] || 'Drama');
          return;
        }
      } catch (recoveryErr) {
        console.warn('[WebSearchCategorizerModal] Client fallback resolver error:', recoveryErr);
      }

      const local = mediaLibrary.find(
        (m) => m.title.toLowerCase() === q.toLowerCase() || m.title.toLowerCase().includes(q.toLowerCase())
      );
      if (local) {
        appendApiLog({
          method: 'LOCAL_MATCH',
          url: `library://${local.id}`,
          requestBody: { query: q, type: effectiveType },
          status: 200,
          statusText: '200 OK (Local Recovery Match)',
          headers: { 'x-source': 'mediaLibrary' },
          responseBody: { title: local.title, type: local.type, genres: local.genres },
        });
        setResultData(local);
        setDetectedCategories(local.genres || ['Drama']);
        setSelectedPrimaryCategory(local.genres?.[0] || 'Drama');
      } else {
        setErrorMsg(typeof err?.message === 'string' ? err.message : 'Failed to perform web categorization');
      }
    } finally {
      if (!searchAbort.signal.aborted) {
        setIsSearching(false);
      }
    }
  };

  const buildUpdatedMediaRecord = (baseResult: MediaMetadata): MediaMetadata => {
    const mergedGenres = Array.from(new Set([selectedPrimaryCategory, ...(baseResult.genres || [])].filter(Boolean)));
    if (activeSourceItem) {
      return {
        ...activeSourceItem,
        ...baseResult,
        id: activeSourceItem.id,
        folderPath: activeSourceItem.folderPath || baseResult.recommendedFolderStructure,
        path: activeSourceItem.path || baseResult.path,
        playbackUrl: activeSourceItem.playbackUrl || baseResult.playbackUrl,
        localBlobUrl: activeSourceItem.localBlobUrl,
        collectionNames: activeSourceItem.collectionNames || baseResult.collectionNames,
        genres: mergedGenres,
        status: 'categorized',
      };
    }
    return { ...baseResult, genres: mergedGenres, status: 'categorized' };
  };

  const handleSave = () => {
    if (!resultData) return;
    const updatedMedia = buildUpdatedMediaRecord(resultData);
    onSaveCategorizedMedia(updatedMedia);
    appendApiLog({
      method: 'POST',
      url: '/api/db/media/batch',
      requestBody: { id: updatedMedia.id, title: updatedMedia.title, media_type: updatedMedia.type },
      status: 200,
      statusText: 'Queued to SQLite & Vault State',
      headers: { 'x-persistence': 'unified-upsert' },
      responseBody: { success: true, id: updatedMedia.id, genres: updatedMedia.genres },
    });

    setActiveSourceItem(null);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  const handleCategorizeAndPlay = () => {
    if (!resultData) return;
    const updatedMedia = buildUpdatedMediaRecord(resultData);
    onSaveCategorizedMedia(updatedMedia);
    setActiveSourceItem(null);
    if (onPlayMedia) onPlayMedia(updatedMedia);
    onClose();
  };

  handleSearchRef.current = handleSearch;

  const handleSelectItemForWebCategorize = useCallback((item: MediaMetadata) => {
    setActiveSourceItem(item);
    setActiveTabFilter('search');
    setQuery(item.title);
    setMediaType(item.type);
    if (item.year) setYearHint(item.year.toString());
    void handleSearchRef.current(item.title, item.type);
  }, []);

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

  const handleSelectPreset = useCallback((preset: SearchPresetItem) => {
    setQuery(preset.name);
    setMediaType(preset.type as any);
    void handleSearchRef.current(preset.name, preset.type as any);
  }, []);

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
                  handleSearch();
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
