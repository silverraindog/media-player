import React, { useState } from 'react';
import type { MediaMetadata } from '../../types';
import { createRafBatcher } from '../../utils/rafBatcher';
import { resolveMediaWithFallback } from '../../utils/clientMediaResolver';
import { categorizeMediaWithRetry } from '../../utils/metadataCategorizer';
import { isMediaUncategorized } from '../../utils/mediaExtractor';
import { metadataSearchWorkerClient } from '../../services/metadataSearchWorkerClient';

export interface MediaRetryBannerState {
  message: string;
  source: 'recent' | 'watchlist' | 'history' | 'batch' | 'uncategorized';
  retryAction: () => void;
}

interface UseMediaBatchCategorizeOptions {
  mediaLibrary: MediaMetadata[];
  onImportMediaBatch?: (items: MediaMetadata[]) => void;
  onSaveCategorizedMedia?: (media: MediaMetadata) => void;
  setRetryBanner: React.Dispatch<React.SetStateAction<MediaRetryBannerState | null>>;
}

export function useMediaBatchCategorize({
  mediaLibrary,
  onImportMediaBatch,
  onSaveCategorizedMedia,
  setRetryBanner,
}: UseMediaBatchCategorizeOptions) {
  const [isBatchCategorizing, setIsBatchCategorizing] = useState(false);
  const [isCategorizingUncategorized, setIsCategorizingUncategorized] = useState(false);
  const [batchCategorizeSuccess, setBatchCategorizeSuccess] = useState<string | null>(null);

  const flushChunk = (chunk: MediaMetadata[]) => {
    React.startTransition(() => {
      if (onImportMediaBatch) {
        onImportMediaBatch(chunk);
      } else if (onSaveCategorizedMedia) {
        chunk.forEach((item) => onSaveCategorizedMedia(item));
      }
    });
  };

  const handleBatchCategorizeAll = async () => {
    if (isBatchCategorizing) return;
    setIsBatchCategorizing(true);
    setBatchCategorizeSuccess(null);

    const batchFlusher = createRafBatcher<MediaMetadata>(flushChunk, {
      maxPerFrame: 40,
      minIntervalMs: 120,
    });

    try {
      if (mediaLibrary.length === 0) {
        setIsBatchCategorizing(false);
        return;
      }

      const titles = mediaLibrary.map((m) => ({ title: m.title, type: m.type }));
      const res = await fetch('/api/metadata/batch-categorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: titles }),
      });

      const contentType = res.headers.get('content-type') || '';

      if (contentType.includes('text/html') || !res.ok) {
        console.warn('[MediaSearch] Batch API failed or returned HTML. Engaging individual resolution fallback.');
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
    const batchFlusher = createRafBatcher<MediaMetadata>(flushChunk, {
      maxPerFrame: 40,
      minIntervalMs: 120,
    });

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

  return {
    isBatchCategorizing,
    isCategorizingUncategorized,
    batchCategorizeSuccess,
    handleBatchCategorizeAll,
    handleCategorizeUncategorized,
  };
}
