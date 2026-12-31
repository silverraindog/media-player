import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ClassifierSettings,
  MediaCollection,
  MediaMetadata,
  MediaScanExtensionConfig,
  SambaConfig,
  SambaShareNode,
  SyncLog,
  TranscodeConfig,
} from '../types';
import type { MediaLibraryAction } from '../reducers/mediaLibraryReducer';
import { apiCall } from '../lib/api';
import { sqliteBatchWriter } from '../services/sqliteBatchWriter';
import { backgroundSyncService } from '../services/backgroundSyncService';
import { loadAppPersistenceState, saveAppPersistenceState } from '../utils/persistence';
import {
  checkMacVolume,
  detectFFmpegPath,
  getState,
  isTauriEnvironment,
  listMountedVolumes,
  saveState,
  VolumeMountInfo,
} from '../utils/tauriBridge';
import {
  buildVaultStatePatch,
  compactVaultMediaItem,
  compactVaultSnapshot,
  VaultStateSections,
} from '../utils/vaultStateDiff';
import {
  countSambaTreeNodesCapped,
  hydrateMediaRecord,
  mergeCollectionsFromSources,
  readStorageJson,
  type SqliteMediaRowInput,
  stripDeadBlobUrls,
} from '../utils/appSyncHelpers';
import { logger } from '../utils/loggerService';

export interface VaultStateApiResponse {
  hasSavedState?: boolean;
  state?: Partial<VaultStateSections> & {
    removedMediaIds?: string[];
  };
}

export interface DbMediaApiResponse {
  indexes?: string[];
  items?: Record<string, unknown>[];
}

export interface CollectionsApiResponse {
  success?: boolean;
  collections?: MediaCollection[];
}

export interface WatchlistApiResponse {
  success?: boolean;
  watchlist?: Array<{ media_id?: string }>;
}

export interface VaultStorageInfo {
  success?: boolean;
  [key: string]: unknown;
}

export interface VaultVersionInfo {
  version?: string;
  releaseTag?: string;
  [key: string]: unknown;
}

interface IdleCallbackCarrier {
  requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
  cancelIdleCallback?: (id: number) => void;
}

export interface UseVaultPersistenceArgs {
  mediaLibrary: MediaMetadata[];
  dispatchMediaLibrary: (action: MediaLibraryAction) => void;
  sambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  syncLogs: SyncLog[];
  setSyncLogs: React.Dispatch<React.SetStateAction<SyncLog[]>>;
  sambaConfig: SambaConfig;
  setSambaConfig: React.Dispatch<React.SetStateAction<SambaConfig>>;
  classifierSettings: ClassifierSettings;
  setClassifierSettings: React.Dispatch<React.SetStateAction<ClassifierSettings>>;
  mediaExtensionConfig: MediaScanExtensionConfig;
  setMediaExtensionConfig: React.Dispatch<React.SetStateAction<MediaScanExtensionConfig>>;
  transcodeConfig: TranscodeConfig;
  setTranscodeConfig: React.Dispatch<React.SetStateAction<TranscodeConfig>>;
  customCollections: MediaCollection[];
  setCustomCollections: React.Dispatch<React.SetStateAction<MediaCollection[]>>;
  removedMediaIds: string[];
  setRemovedMediaIds: React.Dispatch<React.SetStateAction<string[]>>;
  removedMediaIdsRef: React.MutableRefObject<string[]>;
  sambaConfigRef: React.MutableRefObject<SambaConfig>;
  mediaExtensionConfigRef: React.MutableRefObject<MediaScanExtensionConfig>;
  scanDepthLimitRef: React.MutableRefObject<number>;
  isSyncingRef: React.MutableRefObject<boolean>;
  sambaTreeRef: React.MutableRefObject<SambaShareNode[]>;
  mediaLibraryRef: React.MutableRefObject<MediaMetadata[]>;
  upsertMediaItemsRef: React.MutableRefObject<(incoming: MediaMetadata[]) => void>;
  setWatchlistCount: React.Dispatch<React.SetStateAction<number>>;
  setInitialWatchlistIds: React.Dispatch<React.SetStateAction<string[] | null>>;
  setStorageInfo: React.Dispatch<React.SetStateAction<VaultStorageInfo | null>>;
  setServerVersionInfo: React.Dispatch<React.SetStateAction<VaultVersionInfo>>;
  setSystemVolumes: React.Dispatch<React.SetStateAction<string[]>>;
  setMountedVolumeInfo: React.Dispatch<React.SetStateAction<VolumeMountInfo | null>>;
  setIsMountedInFinder: React.Dispatch<React.SetStateAction<boolean>>;
  setIsConnected: React.Dispatch<React.SetStateAction<boolean>>;
  ensureSqliteMediaIndexes: () => Promise<unknown>;
  appendSyncLog: (entry: Omit<SyncLog, 'id' | 'timestamp'>) => void;
  showToast: (msg: string) => void;
}

export function useVaultPersistence(args: UseVaultPersistenceArgs) {
  const {
    mediaLibrary,
    dispatchMediaLibrary,
    sambaTree,
    setSambaTree,
    syncLogs,
    setSyncLogs,
    sambaConfig,
    setSambaConfig,
    classifierSettings,
    setClassifierSettings,
    mediaExtensionConfig,
    setMediaExtensionConfig,
    transcodeConfig,
    setTranscodeConfig,
    customCollections,
    setCustomCollections,
    removedMediaIds,
    setRemovedMediaIds,
    removedMediaIdsRef,
    sambaConfigRef,
    mediaExtensionConfigRef,
    scanDepthLimitRef,
    isSyncingRef,
    sambaTreeRef,
    mediaLibraryRef,
    upsertMediaItemsRef,
    setWatchlistCount,
    setInitialWatchlistIds,
    setStorageInfo,
    setServerVersionInfo,
    setSystemVolumes,
    setMountedVolumeInfo,
    setIsMountedInFinder,
    setIsConnected,
    ensureSqliteMediaIndexes,
    appendSyncLog,
    showToast,
  } = args;

  const hasHydratedRef = useRef<boolean>(false);
  const skipNextVaultPersistRef = useRef<boolean>(false);
  const didMountSettingsPersistRef = useRef<boolean>(false);
  const latestVaultPayloadRef = useRef<VaultStateSections | null>(null);
  const lastPersistedSectionsRef = useRef<Record<string, unknown> | null>(null);
  const lastSavedLocalMediaRef = useRef<MediaMetadata[] | null>(null);
  const lastSavedLocalTreeRef = useRef<SambaShareNode[] | null>(null);
  const vaultPersistTimerRef = useRef<number | null>(null);
  const inFlightVaultFlushRef = useRef<Promise<void> | null>(null);
  const pendingVaultFlushPayloadRef = useRef<VaultStateSections | null>(null);

  // Hydrate persistent state from disk (~/.media-player/vault_state.json + SQLite media_items) on mount
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      const wasReset = localStorage.getItem('sambavault_db_reset') === 'true';

      try {
        const [vaultData, dbMediaData, colData, wlData, storageRes, versionRes] = await Promise.all([
          apiCall<VaultStateApiResponse>('/api/vault/state').catch((err) => {
            console.warn('[App] Failed loading vault state:', err);
            return null;
          }),
          apiCall<DbMediaApiResponse>('/api/db/media?ensureIndexes=1').catch((err) => {
            console.warn('[App] Failed loading SQLite media:', err);
            return null;
          }),
          apiCall<CollectionsApiResponse>('/api/collections').catch((err) => {
            console.warn('[App] Failed loading collections:', err);
            return null;
          }),
          apiCall<WatchlistApiResponse>('/api/db/watchlist').catch((err) => {
            console.warn('[App] Failed loading watchlist:', err);
            return null;
          }),
          fetch('/api/vault/storage-info').then((r) => (r.ok ? (r.json() as Promise<VaultStorageInfo>) : null)).catch((err) => {
            console.warn('[App] Failed loading vault storage info:', err);
            return null;
          }),
          fetch('/api/version').then((r) => (r.ok ? (r.json() as Promise<VaultVersionInfo>) : null)).catch((err) => {
            console.warn('[App] Failed loading app version:', err);
            return null;
          }),
        ]);

        if (dbMediaData && !Array.isArray(dbMediaData.indexes)) {
          ensureSqliteMediaIndexes().catch((err) => {
            console.warn('[App] Deferred ensureSqliteMediaIndexes error:', err);
          });
        }

        if (cancelled) return;

        let st = vaultData?.hasSavedState && vaultData.state ? vaultData.state : null;

        if (!st && isTauriEnvironment()) {
          try {
            const legacyState = await getState().catch((err) => {
              console.warn('[App] Tauri legacy getState failed:', err);
              return null;
            });
            if (legacyState && (Array.isArray(legacyState.mediaLibrary) || Array.isArray(legacyState.sambaTree))) {
              st = legacyState;
            }
          } catch (err) {
            console.warn('[App] Tauri legacy state recovery failed:', err);
          }
          if (!st) {
            try {
              const appDataState = await loadAppPersistenceState().catch((err) => {
                console.warn('[App] Tauri AppData persistence load failed:', err);
                return null;
              });
              if (appDataState && (Array.isArray(appDataState.mediaLibrary) || Array.isArray(appDataState.sambaTree))) {
                st = appDataState;
              }
            } catch (err) {
              console.warn('[App] Tauri AppData persistence recovery failed:', err);
            }
          }
        }

        if (Array.isArray(st?.removedMediaIds)) {
          const mergedRemoved = Array.from(new Set([...removedMediaIdsRef.current, ...st.removedMediaIds]));
          removedMediaIdsRef.current = mergedRemoved;
          setRemovedMediaIds(mergedRemoved);
          try {
            localStorage.setItem('sambavault_removed_media_ids', JSON.stringify(mergedRemoved));
          } catch (err) {
            console.warn('[App] Failed persisting removedMediaIds to localStorage:', err);
          }
        }
        const removedSet = new Set(removedMediaIdsRef.current);

        const diskLibraryRaw: MediaMetadata[] = Array.isArray(st?.mediaLibrary) ? st.mediaLibrary : [];
        const dbItemsRaw: SqliteMediaRowInput[] = Array.isArray(dbMediaData?.items)
          ? (dbMediaData.items as SqliteMediaRowInput[])
          : [];
        const dbHydratedItems = dbItemsRaw
          .map(hydrateMediaRecord)
          .filter((item): item is MediaMetadata => Boolean(item && item.id));
        const cachedWriterItems = sqliteBatchWriter.getCachedMedia();
        const localStored = readStorageJson<MediaMetadata[]>('sambavault_media_library_v2', []);

        const mergedMap = new Map<string, MediaMetadata>();
        const addMerged = (item: MediaMetadata) => {
          if (!item || !item.id || removedSet.has(item.id)) return;
          if (!mergedMap.has(item.id)) {
            mergedMap.set(item.id, stripDeadBlobUrls(item));
          }
        };

        diskLibraryRaw.forEach(addMerged);
        dbHydratedItems.forEach(addMerged);
        cachedWriterItems.forEach(addMerged);
        let curatedCatalog: MediaMetadata[] | null = null;
        const getCuratedCatalog = async (): Promise<MediaMetadata[]> => {
          if (!curatedCatalog) {
            const mod = await import('../data/curatedMedia');
            curatedCatalog = mod.CURATED_MEDIA_DATABASE;
          }
          return curatedCatalog;
        };

        if (localStored.length > 0) {
          const curatedIds =
            mergedMap.size > 0
              ? new Set((await getCuratedCatalog()).map((m) => m.id))
              : new Set<string>();
          localStored.forEach((item) => {
            if (!item || !item.id || removedSet.has(item.id)) return;
            const isImportedOrCustom =
              !curatedIds.has(item.id) ||
              item.id.startsWith('imported-') ||
              item.id.startsWith('batch-imported-') ||
              item.id.startsWith('folder-');
            if (isImportedOrCustom || mergedMap.size === 0) {
              addMerged(item);
            }
          });
        }

        if (mergedMap.size > 0) {
          const mergedList = Array.from(mergedMap.values());
          dispatchMediaLibrary({ type: 'HYDRATE', items: mergedList });
          if (wasReset) {
            try {
              localStorage.removeItem('sambavault_db_reset');
            } catch (err) {
              console.warn('[App] Failed clearing sambavault_db_reset flag:', err);
            }
          }
        } else if (wasReset) {
          dispatchMediaLibrary({ type: 'HYDRATE', items: [] });
        } else {
          dispatchMediaLibrary({ type: 'HYDRATE', items: await getCuratedCatalog() });
        }

        if (st) {
          if (Array.isArray(st.sambaTree) && st.sambaTree.length > 0) setSambaTree(st.sambaTree);
          if (Array.isArray(st.syncLogs) && st.syncLogs.length > 0) setSyncLogs(st.syncLogs);
          if (st.sambaConfig) setSambaConfig((prev) => ({ ...prev, ...st.sambaConfig }));
          if (st.classifierSettings) setClassifierSettings(st.classifierSettings);
          if (st.mediaExtensionConfig) setMediaExtensionConfig(st.mediaExtensionConfig);
          if (st.transcodeConfig) setTranscodeConfig(st.transcodeConfig);
        }

        const apiCols: MediaCollection[] =
          colData?.success && Array.isArray(colData.collections) ? colData.collections : [];
        const diskCols: MediaCollection[] = Array.isArray(st?.customCollections) ? st.customCollections : [];
        if (apiCols.length > 0 || diskCols.length > 0) {
          const mergedCols = mergeCollectionsFromSources(apiCols, diskCols);
          setCustomCollections(mergedCols);
          try {
            localStorage.setItem('media_vault_collections_cache', JSON.stringify(mergedCols));
          } catch (err) {
            console.warn('[App] Failed caching merged collections in localStorage:', err);
          }
        }

        if (wlData?.success && Array.isArray(wlData.watchlist)) {
          setWatchlistCount(wlData.watchlist.length);
          setInitialWatchlistIds(
            wlData.watchlist.map((w) => w.media_id).filter((id): id is string => Boolean(id))
          );
        } else {
          setInitialWatchlistIds([]);
        }

        if (storageRes?.success) {
          setStorageInfo(storageRes);
        }

        if (versionRes && (versionRes.version || versionRes.releaseTag)) {
          setServerVersionInfo(versionRes);
        }
      } catch (err) {
        console.warn('[App] Hydration warning:', err);
        if (!cancelled) {
          setInitialWatchlistIds((prev) => prev ?? []);
        }
      } finally {
        if (!cancelled) {
          skipNextVaultPersistRef.current = true;
          hasHydratedRef.current = true;

          backgroundSyncService.start(
            {
              sambaConfig: sambaConfigRef.current,
              extensionConfig: mediaExtensionConfigRef.current,
              maxDepth: scanDepthLimitRef.current,
              intervalMs: 60_000,
              paused: isSyncingRef.current,
              sambaTree: sambaTreeRef.current,
              mediaLibrary: mediaLibraryRef.current,
            },
            {
              onNewMediaDiscovered: (discoveredItems, _rawEntries, resolvedPath) => {
                if (discoveredItems.length === 0) return;
                upsertMediaItemsRef.current(discoveredItems);
                appendSyncLog({
                  type: 'metadata_created',
                  title: 'Background Sync',
                  details: `Discovered ${discoveredItems.length} new media file(s) in ${resolvedPath}`,
                  status: 'success',
                });
              },
              onSyncError: (error) => {
                logger.warn(`[BackgroundSync] ${error}`, 'Sync');
              },
            }
          );
        }
      }

      const runDeferredDiagnostics = async () => {
        if (cancelled) return;
        try {
          if (isTauriEnvironment()) {
            const [vols, volInfo] = await Promise.all([
              listMountedVolumes().catch(() => []),
              checkMacVolume(sambaConfig.share || 'media').catch(() => null),
            ]);
            if (!cancelled) {
              setSystemVolumes(vols);
              if (volInfo) {
                setMountedVolumeInfo(volInfo);
                setIsMountedInFinder(Boolean(volInfo.isMounted));
                if (volInfo.isMounted) setIsConnected(true);
              }
            }
          }
          detectFFmpegPath().catch((err) => {
            console.warn('[App] FFmpeg deferred path detection error:', err);
          });
        } catch (err) {
          console.warn('[App] Deferred startup diagnostics failed:', err);
        }
      };

      if (typeof window !== 'undefined') {
        const idleWin = window as unknown as IdleCallbackCarrier;
        if (typeof idleWin.requestIdleCallback === 'function') {
          window.setTimeout(() => {
            if (!cancelled) {
              idleWin.requestIdleCallback?.(runDeferredDiagnostics, { timeout: 3000 });
            }
          }, 1200);
        } else {
          globalThis.setTimeout(runDeferredDiagnostics, 1800);
        }
      }
    };

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist mediaLibrary snapshot asynchronously in idle time
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    let idleHandle: number | null = null;
    const timer = window.setTimeout(() => {
      const writeLib = () => {
        try {
          if (lastSavedLocalMediaRef.current === mediaLibrary) return;
          if (mediaLibrary.length > 2000) {
            lastSavedLocalMediaRef.current = mediaLibrary;
            return;
          }
          localStorage.setItem(
            'sambavault_media_library_v2',
            JSON.stringify(mediaLibrary.map((item) => compactVaultMediaItem(item)))
          );
          lastSavedLocalMediaRef.current = mediaLibrary;
        } catch (err) {
          console.warn('[App] Failed persisting media library to localStorage:', err);
        }
      };
      const idleWin = typeof window !== 'undefined' ? (window as unknown as IdleCallbackCarrier) : null;
      if (typeof idleWin?.requestIdleCallback === 'function') {
        idleHandle = idleWin.requestIdleCallback(writeLib, { timeout: 3000 });
      } else {
        writeLib();
      }
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      const idleWin = typeof window !== 'undefined' ? (window as unknown as IdleCallbackCarrier) : null;
      if (idleHandle !== null && typeof idleWin?.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleHandle);
      }
    };
  }, [mediaLibrary]);

  useEffect(() => {
    if (!didMountSettingsPersistRef.current) return;
    try {
      localStorage.setItem('sambavault_samba_config', JSON.stringify(sambaConfig));
    } catch (err) {
      console.warn('[App] Failed persisting sambaConfig to localStorage:', err);
    }
  }, [sambaConfig]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    let idleHandle: number | null = null;
    const timer = window.setTimeout(() => {
      const writeTree = () => {
        try {
          if (lastSavedLocalTreeRef.current === sambaTree) return;
          if (countSambaTreeNodesCapped(sambaTree, 2500) > 2500) {
            lastSavedLocalTreeRef.current = sambaTree;
            return;
          }
          localStorage.setItem('samba_vault_tree', JSON.stringify(sambaTree));
          lastSavedLocalTreeRef.current = sambaTree;
        } catch (err) {
          console.warn('[App] Failed persisting sambaTree to localStorage:', err);
        }
      };
      const idleWin = typeof window !== 'undefined' ? (window as unknown as IdleCallbackCarrier) : null;
      if (typeof idleWin?.requestIdleCallback === 'function') {
        idleHandle = idleWin.requestIdleCallback(writeTree, { timeout: 3000 });
      } else {
        writeTree();
      }
    }, 2500);
    return () => {
      window.clearTimeout(timer);
      const idleWin = typeof window !== 'undefined' ? (window as unknown as IdleCallbackCarrier) : null;
      if (idleHandle !== null && typeof idleWin?.cancelIdleCallback === 'function') {
        idleWin.cancelIdleCallback(idleHandle);
      }
    };
  }, [sambaTree]);

  useEffect(() => {
    if (!didMountSettingsPersistRef.current) return;
    try {
      localStorage.setItem('sambavault_classifier_settings', JSON.stringify(classifierSettings));
    } catch (err) {
      console.warn('[App] Failed persisting classifierSettings to localStorage:', err);
    }
  }, [classifierSettings]);

  useEffect(() => {
    if (!didMountSettingsPersistRef.current) return;
    try {
      localStorage.setItem('sambavault_extension_config', JSON.stringify(mediaExtensionConfig));
    } catch (err) {
      console.warn('[App] Failed persisting mediaExtensionConfig to localStorage:', err);
    }
  }, [mediaExtensionConfig]);

  useEffect(() => {
    if (!didMountSettingsPersistRef.current) {
      didMountSettingsPersistRef.current = true;
      return;
    }
    try {
      localStorage.setItem('sambavault_transcode_config', JSON.stringify(transcodeConfig));
    } catch (err) {
      console.warn('[App] Failed persisting transcodeConfig to localStorage:', err);
    }
  }, [transcodeConfig]);

  const buildChangedVaultDiff = useCallback((payload: VaultStateSections | null | undefined) => {
    return buildVaultStatePatch(payload, lastPersistedSectionsRef.current);
  }, []);

  const recordPersistedVaultSnapshot = useCallback((payload: VaultStateSections | null | undefined) => {
    if (!payload) return;
    lastPersistedSectionsRef.current = {
      ...payload,
      removedMediaIds: Array.isArray(payload.removedMediaIds) ? [...payload.removedMediaIds] : [],
    };
  }, []);

  const flushVaultPayloadToDisk = useCallback(
    async (payload: VaultStateSections | null | undefined) => {
      if (!payload) return;

      if (inFlightVaultFlushRef.current) {
        pendingVaultFlushPayloadRef.current = payload;
        await inFlightVaultFlushRef.current;
        return;
      }

      const runFlush = async (initialPayload: VaultStateSections) => {
        let nextPayload: VaultStateSections | null = initialPayload;
        while (nextPayload) {
          const targetPayload = nextPayload;
          pendingVaultFlushPayloadRef.current = null;

          const patch = buildChangedVaultDiff(targetPayload);
          if (patch) {
            const ok = await apiCall('/api/vault/state', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patch),
            })
              .then(() => true)
              .catch((err) => {
                console.warn('[App] Failed flushing vault state PATCH to disk:', err);
                return false;
              });

            if (ok) {
              recordPersistedVaultSnapshot(targetPayload);
            }

            if (isTauriEnvironment()) {
              const compacted = compactVaultSnapshot(targetPayload);
              saveState(compacted).catch((err) => {
                console.warn('[App] Tauri saveState failed:', err);
              });
              saveAppPersistenceState(compacted).catch((err) => {
                console.warn('[App] Tauri saveAppPersistenceState failed:', err);
              });
            }
          }

          nextPayload = pendingVaultFlushPayloadRef.current;
        }
      };

      const flushPromise = runFlush(payload).finally(() => {
        if (inFlightVaultFlushRef.current === flushPromise) {
          inFlightVaultFlushRef.current = null;
        }
      });

      inFlightVaultFlushRef.current = flushPromise;
      await flushPromise;
    },
    [buildChangedVaultDiff, recordPersistedVaultSnapshot]
  );

  const vaultPayload = useMemo(
    () => ({
      mediaLibrary,
      sambaTree,
      syncLogs,
      sambaConfig,
      classifierSettings,
      mediaExtensionConfig,
      transcodeConfig,
      customCollections,
      removedMediaIds,
    }),
    [
      mediaLibrary,
      sambaTree,
      syncLogs,
      sambaConfig,
      classifierSettings,
      mediaExtensionConfig,
      transcodeConfig,
      customCollections,
      removedMediaIds,
    ]
  );

  useEffect(() => {
    latestVaultPayloadRef.current = vaultPayload;

    if (!hasHydratedRef.current) return;
    if (skipNextVaultPersistRef.current) {
      skipNextVaultPersistRef.current = false;
      recordPersistedVaultSnapshot(vaultPayload);
      lastSavedLocalMediaRef.current = vaultPayload.mediaLibrary;
      return;
    }

    if (vaultPersistTimerRef.current) {
      window.clearTimeout(vaultPersistTimerRef.current);
    }
    vaultPersistTimerRef.current = window.setTimeout(() => {
      flushVaultPayloadToDisk(latestVaultPayloadRef.current).catch((err) => {
        console.warn('[App] Auto-persist vault state failed:', err);
      });
    }, 1000);

    return () => {
      if (vaultPersistTimerRef.current) {
        window.clearTimeout(vaultPersistTimerRef.current);
      }
    };
  }, [vaultPayload, flushVaultPayloadToDisk, recordPersistedVaultSnapshot]);

  useEffect(() => {
    const handleBeforeExitFlush = () => {
      if (!hasHydratedRef.current || !latestVaultPayloadRef.current) return;
      const payload = latestVaultPayloadRef.current;
      if (lastSavedLocalMediaRef.current !== payload.mediaLibrary && (payload.mediaLibrary?.length || 0) <= 2000) {
        try {
          localStorage.setItem('sambavault_media_library_v2', JSON.stringify(payload.mediaLibrary || []));
          lastSavedLocalMediaRef.current = (payload.mediaLibrary || []) as MediaMetadata[];
        } catch (err) {
          console.warn('[App] Before-unload localStorage persist failed:', err);
        }
      }
      if (vaultPersistTimerRef.current) {
        window.clearTimeout(vaultPersistTimerRef.current);
        vaultPersistTimerRef.current = null;
      }
      const patch = buildChangedVaultDiff(payload);
      if (!patch) return;
      if (isTauriEnvironment()) {
        flushVaultPayloadToDisk(payload).catch((err) => {
          console.warn('[App] Before-unload Tauri vault flush failed:', err);
        });
      } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try {
          const blob = new Blob([JSON.stringify(patch)], { type: 'application/json' });
          if (navigator.sendBeacon('/api/vault/state', blob)) {
            recordPersistedVaultSnapshot(payload);
          }
        } catch (err) {
          console.warn('[App] Before-unload sendBeacon failed:', err);
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeExitFlush);
    window.addEventListener('pagehide', handleBeforeExitFlush);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeExitFlush);
      window.removeEventListener('pagehide', handleBeforeExitFlush);
    };
  }, [buildChangedVaultDiff, flushVaultPayloadToDisk, recordPersistedVaultSnapshot]);

  const persistVaultSnapshot = useCallback(async () => {
    try {
      await flushVaultPayloadToDisk(latestVaultPayloadRef.current);
      showToast('Vault state saved to disk.');
    } catch (err) {
      console.warn('[App] Failed persisting vault snapshot:', err);
    }
  }, [flushVaultPayloadToDisk, showToast]);

  return {
    hasHydratedRef,
    latestVaultPayloadRef,
    persistVaultSnapshot,
  };
}
