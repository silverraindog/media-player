import { useState, useEffect, useMemo } from 'react';
import { globalSearchIndexer, type SmartSearchSuggestion, type IndexerTelemetry } from '../../utils/globalSearchIndexer';
import { buildUnifiedCollections } from '../../utils/collections';
import type { MediaCollection, MediaMetadata, MediaType, SambaShareNode } from '../../types';
import {
  buildFilterPreset,
  loadSavedFilterPresets,
  saveFilterPresets,
  type LibraryFilterPreset,
} from '../../utils/mediaCurationHelpers';

interface IdleCallbackWindow {
  requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  cancelIdleCallback?: (id: number) => void;
}

interface UseMediaSearchSmartStateArgs {
  mediaLibrary: MediaMetadata[];
  safeMediaLibrary: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  customCollections: MediaCollection[];
  debouncedSearchQuery: string;
  selectedType: 'all' | MediaType | 'collections';
  onIndexedDbSearch?: (mediaType?: string, query?: string) => Promise<MediaMetadata[]>;
}

export function useMediaSearchSmartState({
  mediaLibrary,
  safeMediaLibrary,
  sambaTree,
  customCollections,
  debouncedSearchQuery,
  selectedType,
  onIndexedDbSearch,
}: UseMediaSearchSmartStateArgs) {
  const [collectionsComputeReady, setCollectionsComputeReady] = useState(() => selectedType === 'collections');
  const [smartSuggestions, setSmartSuggestions] = useState<SmartSearchSuggestion[]>([]);
  const [isSmartSearching, setIsSmartSearching] = useState(false);
  const [indexerTelemetry, setIndexerTelemetry] = useState<IndexerTelemetry>(
    globalSearchIndexer.getTelemetry()
  );
  const [customPresets, setCustomPresets] = useState<LibraryFilterPreset[]>(() =>
    loadSavedFilterPresets()
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  useEffect(() => {
    globalSearchIndexer.scheduleBackgroundIndexing(mediaLibrary, sambaTree);
  }, [mediaLibrary, sambaTree]);

  useEffect(() => {
    return globalSearchIndexer.subscribe(() => {
      setIndexerTelemetry(globalSearchIndexer.getTelemetry());
    });
  }, []);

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

    const timer = window.setTimeout(async () => {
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
        if (!isCancelled) console.warn('Smart search non-fatal error:', err);
      } finally {
        if (!isCancelled) setIsSmartSearching(false);
      }
    }, 100);

    return () => {
      isCancelled = true;
      searchAbort.abort();
      window.clearTimeout(timer);
    };
  }, [debouncedSearchQuery, selectedType, onIndexedDbSearch]);

  useEffect(() => {
    if (selectedType === 'collections') {
      setCollectionsComputeReady(true);
    }
  }, [selectedType]);

  useEffect(() => {
    if (collectionsComputeReady) return;
    let idleId: number | null = null;
    const timerId = window.setTimeout(() => {
      const enable = () => setCollectionsComputeReady(true);
      const idleWin = window as unknown as IdleCallbackWindow;
      if (typeof idleWin.requestIdleCallback === 'function') {
        idleId = idleWin.requestIdleCallback(enable, { timeout: 1500 });
      } else {
        enable();
      }
    }, 250);
    return () => {
      window.clearTimeout(timerId);
      const idleWin = window as unknown as IdleCallbackWindow;
      if (idleId !== null && typeof idleWin.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleId);
      }
    };
  }, [collectionsComputeReady]);

  const universeCollections = useMemo(() => {
    if (!collectionsComputeReady) return [];
    return buildUnifiedCollections(safeMediaLibrary, customCollections, sambaTree);
  }, [collectionsComputeReady, safeMediaLibrary, customCollections, sambaTree]);

  const saveCustomPreset = (
    name: string,
    state: Omit<LibraryFilterPreset, 'id' | 'name' | 'builtIn'>
  ) => {
    const created = buildFilterPreset(name, state);
    const next = [created, ...customPresets].slice(0, 20);
    setCustomPresets(next);
    setActivePresetId(created.id);
    saveFilterPresets(next);
  };

  const deleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveFilterPresets(next);
    if (activePresetId === id) setActivePresetId(null);
  };

  return {
    smartSuggestions,
    isSmartSearching,
    indexerTelemetry,
    universeCollections,
    customPresets,
    activePresetId,
    setActivePresetId,
    saveCustomPreset,
    deleteCustomPreset,
  };
}
