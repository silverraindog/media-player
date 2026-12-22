import React, { useState, type MutableRefObject } from 'react';
import type { MediaMetadata, MediaType } from '../../types';
import { resolveMediaWithFallback } from '../../utils/clientMediaResolver';
import { nodeToMediaMetadata } from '../../utils/mediaExtractor';
import { categorizeMediaWithRetry, type CategorizerDiagnosticLog } from '../../utils/metadataCategorizer';
import { createRafBatcher, createRafLatest } from '../../utils/rafBatcher';
import type { UncatCategoryFilter, UncatSubFilter } from './CategorizerRows';
import type { useDefectSummary } from './useDefectSummary';

type UnimportedUnsortedResult = ReturnType<typeof useDefectSummary>['unimportedUnsorted'];

interface UseBatchCategorizerParams {
  activeTaskAbortRef: MutableRefObject<AbortController | null>;
  uncatCategoryFilter: UncatCategoryFilter;
  uncatCategoryLabel: string;
  batchTargetItems: MediaMetadata[];
  unimportedUnsorted: UnimportedUnsortedResult;
  onSaveCategorizedMedia: (media: MediaMetadata) => void;
  onImportMediaBatch?: (items: MediaMetadata[]) => void;
  appendApiLog: (entry: CategorizerDiagnosticLog) => void;
  setUncatCategoryFilter: (cat: UncatCategoryFilter) => void;
  setUncatSubFilter: (sub: UncatSubFilter) => void;
  setShowAllLibraryInUncat: (show: boolean) => void;
}

export function useBatchCategorizer({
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
}: UseBatchCategorizerParams) {
  const [batchProcessing, setBatchProcessing] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });
  const [batchMessage, setBatchMessage] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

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
        let itemData = await categorizeMediaWithRetry(item.title, item.type as MediaType, item.year, {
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
      } catch (e: unknown) {
        if (batchAbort.signal.aborted) return;
        failedCount++;
        const errMsg = e instanceof Error ? e.message : String(e);
        console.warn(`Failed to auto-categorize ${item.title}:`, e);
        appendApiLog({
          method: 'BATCH_ITEM_ERROR',
          url: `categorize://${encodeURIComponent(item.title)}`,
          requestBody: { id: item.id, title: item.title, type: item.type },
          status: 500,
          statusText: 'Item Categorization Failed',
          headers: {},
          error: errMsg,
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
        setBatchError(
          `Batch categorization failed for all ${failedCount} ${scopeLabel.toLowerCase()} item(s). Check backend connection or logs and retry.`
        );
      } else if (failedCount > 0) {
        setBatchError(`Categorized ${successCount} of ${targetSnapshot.length} item(s); ${failedCount} failed and can be retried.`);
      } else {
        setBatchMessage(
          `Batch categorization (${scopeLabel}) complete! Updated ${successCount} of ${targetSnapshot.length} item(s).`
        );
        setTimeout(() => setBatchMessage(null), 5000);
      }
    } else {
      setBatchProcessing(false);
    }
  };

  return {
    batchProcessing,
    batchProgress,
    batchMessage,
    batchError,
    setBatchError,
    handleImportUnsortedFromTree,
    handleBatchCategorizeAll,
  };
}
