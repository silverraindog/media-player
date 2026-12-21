import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MediaMetadata, SambaShareNode } from '../../types';
import {
  findUnimportedUnsortedNodesAsync,
  isMediaImportedOrUnverified,
  isMediaInUnsortedPath,
  isMediaMissingArtwork,
  isMediaMissingGenres,
  isMediaMissingSynopsis,
  type UnimportedUnsortedEntry,
} from '../../utils/mediaExtractor';
import { mainThreadProfiler } from '../../utils/performanceProfiler';
import { createRafLatest } from '../../utils/rafBatcher';
import { metadataSearchWorkerClient } from '../../services/metadataSearchWorkerClient';
import type { MediaDefectFlags } from './CategorizerRows';

export interface DefectSummaryState {
  flagsById: Map<string, MediaDefectFlags>;
  incompleteItems: MediaMetadata[];
  unsortedPathCount: number;
  missingSynopsisCount: number;
  missingArtworkCount: number;
  missingGenresCount: number;
}

const EMPTY_DEFECT_SUMMARY: DefectSummaryState = {
  flagsById: new Map<string, MediaDefectFlags>(),
  incompleteItems: [],
  unsortedPathCount: 0,
  missingSynopsisCount: 0,
  missingArtworkCount: 0,
  missingGenresCount: 0,
};

export function useDefectSummary(params: {
  isOpen: boolean;
  activeTabFilter: 'search' | 'uncategorized';
  mediaLibrary: MediaMetadata[];
  sambaTree: SambaShareNode[];
  batchProcessing: boolean;
}) {
  const { isOpen, activeTabFilter, mediaLibrary, sambaTree, batchProcessing } = params;
  const useWorkerDefects = isOpen && mediaLibrary.length > 250 && metadataSearchWorkerClient.isSupported();
  const [workerDefectSummary, setWorkerDefectSummary] = useState<DefectSummaryState>(EMPTY_DEFECT_SUMMARY);
  const [unimportedUnsorted, setUnimportedUnsorted] = useState<{
    folderPaths: string[];
    fileNodes: UnimportedUnsortedEntry[];
  }>({ folderPaths: [], fileNodes: [] });

  const syncDefectSummary = useMemo((): DefectSummaryState => {
    if (!isOpen || mediaLibrary.length === 0 || useWorkerDefects) {
      return EMPTY_DEFECT_SUMMARY;
    }

    return mainThreadProfiler.profileSyncTask(
      'WebSearchCategorizerModal',
      'classifyLibrary',
      () => {
        const flagsMap = new Map<string, MediaDefectFlags>();
        const incomplete: MediaMetadata[] = [];
        let unsorted = 0;
        let missingSynCount = 0;
        let missingArtCount = 0;
        let missingGenCount = 0;

        for (let i = 0; i < mediaLibrary.length; i++) {
          const m = mediaLibrary[i];
          const missingSyn = isMediaMissingSynopsis(m);
          const missingArt = isMediaMissingArtwork(m);
          const missingGen = isMediaMissingGenres(m);
          const inUnsorted = isMediaInUnsortedPath(m);
          const isUncategorized =
            missingSyn ||
            missingArt ||
            missingGen ||
            (inUnsorted && m.status !== 'categorized') ||
            (isMediaImportedOrUnverified(m) && m.status !== 'categorized');

          flagsMap.set(m.id, {
            inUnsorted,
            missingSyn,
            missingArt,
            missingGen,
            isUncategorized,
          });

          if (isUncategorized) {
            incomplete.push(m);
            if (inUnsorted) unsorted++;
            if (missingSyn) missingSynCount++;
            if (missingArt) missingArtCount++;
            if (missingGen) missingGenCount++;
          }
        }

        return {
          flagsById: flagsMap,
          incompleteItems: incomplete,
          unsortedPathCount: unsorted,
          missingSynopsisCount: missingSynCount,
          missingArtworkCount: missingArtCount,
          missingGenresCount: missingGenCount,
        };
      },
      { itemCount: mediaLibrary.length }
    );
  }, [isOpen, mediaLibrary, useWorkerDefects]);

  useEffect(() => {
    if (!useWorkerDefects) {
      return;
    }
    const controller = new AbortController();
    const byId = new Map<string, MediaMetadata>();
    for (let i = 0; i < mediaLibrary.length; i++) {
      byId.set(mediaLibrary[i].id, mediaLibrary[i]);
    }

    const flagsMap = new Map<string, MediaDefectFlags>();
    const incomplete: MediaMetadata[] = [];
    let unsorted = 0;
    let missingSynCount = 0;
    let missingArtCount = 0;
    let missingGenCount = 0;

    const commitRaf = createRafLatest<DefectSummaryState>((snapshot) => {
      React.startTransition(() => {
        setWorkerDefectSummary(snapshot);
      });
    }, 100);

    void metadataSearchWorkerClient
      .classifyDefectsChunked(
        mediaLibrary,
        (chunkFlags) => {
          if (controller.signal.aborted) return;
          for (let i = 0; i < chunkFlags.length; i++) {
            const f = chunkFlags[i];
            flagsMap.set(f.id, {
              inUnsorted: f.inUnsorted,
              missingSyn: f.missingSyn,
              missingArt: f.missingArt,
              missingGen: f.missingGen,
              isUncategorized: f.isUncategorized,
            });
            if (f.isUncategorized) {
              const item = byId.get(f.id);
              if (item) {
                incomplete.push(item);
                if (f.inUnsorted) unsorted++;
                if (f.missingSyn) missingSynCount++;
                if (f.missingArt) missingArtCount++;
                if (f.missingGen) missingGenCount++;
              }
            }
          }
          commitRaf.schedule({
            flagsById: new Map(flagsMap),
            incompleteItems: incomplete.slice(),
            unsortedPathCount: unsorted,
            missingSynopsisCount: missingSynCount,
            missingArtworkCount: missingArtCount,
            missingGenresCount: missingGenCount,
          });
        },
        controller.signal,
        250
      )
      .then((completed) => {
        if (!controller.signal.aborted && completed) {
          commitRaf.flushNow();
        }
      });

    return () => {
      controller.abort();
      commitRaf.cancel();
    };
  }, [useWorkerDefects, mediaLibrary]);

  const mediaLibraryRef = useRef(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;
  const mediaLibraryLength = mediaLibrary.length;

  useEffect(() => {
    if (!isOpen || activeTabFilter !== 'uncategorized' || !Array.isArray(sambaTree) || sambaTree.length === 0) {
      if (!isOpen) {
        setUnimportedUnsorted((prev) =>
          prev.folderPaths.length === 0 && prev.fileNodes.length === 0
            ? prev
            : { folderPaths: [], fileNodes: [] }
        );
      }
      return;
    }
    if (batchProcessing) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      findUnimportedUnsortedNodesAsync(sambaTree, mediaLibraryRef.current, undefined, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setUnimportedUnsorted(result);
          }
        })
        .catch((err) => {
          console.warn('[useDefectSummary] Unimported unsorted scan error:', err);
        });
    }, 600);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, activeTabFilter, sambaTree, mediaLibraryLength, batchProcessing]);

  const summary = useWorkerDefects ? workerDefectSummary : syncDefectSummary;

  return {
    ...summary,
    unimportedUnsorted,
  };
}
