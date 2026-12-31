import { useState, useCallback } from 'react';
import type { MediaCollection, MediaMetadata } from '../../types';
import { resolveBackendUrl } from '../../lib/api';

interface UseMediaBulkActionsParams {
  visibleItems: MediaMetadata[];
  watchlistIds: Set<string>;
  watchedItemsMap: Record<string, { isCompleted?: boolean }>;
  customCollections: MediaCollection[];
  toggleWatchlist: (media: MediaMetadata) => void;
  toggleWatchedStatus: (media: MediaMetadata) => void;
}

export function useMediaBulkActions({
  visibleItems,
  watchlistIds,
  watchedItemsMap,
  customCollections,
  toggleWatchlist,
  toggleWatchedStatus,
}: UseMediaBulkActionsParams) {
  const [isBulkSelectMode, setIsBulkSelectMode] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<Set<string>>(() => new Set());

  const resetBulkSelection = useCallback(() => {
    setBulkSelectedIds(new Set());
    setIsBulkSelectMode(false);
  }, []);

  const toggleSelectMode = useCallback(() => {
    setIsBulkSelectMode((prev) => !prev);
    setBulkSelectedIds(new Set());
  }, []);

  const selectAllVisible = useCallback(() => {
    setBulkSelectedIds(new Set(visibleItems.map((m) => m.id)));
  }, [visibleItems]);

  const clearSelection = useCallback(() => {
    setBulkSelectedIds(new Set());
  }, []);

  const toggleItemSelection = useCallback((id: string) => {
    setBulkSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const bulkAddToWatchlist = useCallback(() => {
    const targets = visibleItems.filter((m) => bulkSelectedIds.has(m.id) && !watchlistIds.has(m.id));
    targets.forEach((m) => toggleWatchlist(m));
    resetBulkSelection();
  }, [visibleItems, bulkSelectedIds, watchlistIds, toggleWatchlist, resetBulkSelection]);

  const bulkMarkWatched = useCallback(() => {
    const targets = visibleItems.filter((m) => bulkSelectedIds.has(m.id));
    targets.forEach((m) => {
      const info = watchedItemsMap[m.id] || watchedItemsMap[m.title.toLowerCase()];
      if (!info?.isCompleted) toggleWatchedStatus(m);
    });
    resetBulkSelection();
  }, [visibleItems, bulkSelectedIds, watchedItemsMap, toggleWatchedStatus, resetBulkSelection]);

  const bulkAddToCollection = useCallback(
    (collectionId: string) => {
      const col = customCollections.find((c) => c.id === collectionId);
      if (!col) return;
      const mergedIds = Array.from(new Set([...(col.itemIds || []), ...bulkSelectedIds]));
      fetch(resolveBackendUrl(`/api/collections/${encodeURIComponent(collectionId)}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...col, itemIds: mergedIds }),
      }).catch(() => {});
      resetBulkSelection();
    },
    [customCollections, bulkSelectedIds, resetBulkSelection]
  );

  return {
    isBulkSelectMode,
    bulkSelectedIds,
    toggleSelectMode,
    selectAllVisible,
    clearSelection,
    toggleItemSelection,
    bulkAddToWatchlist,
    bulkMarkWatched,
    bulkAddToCollection,
  };
}
