import React, { useState, useEffect, useCallback, useMemo, useReducer, useRef, Suspense, lazy } from 'react';
import {
  AppTab,
  ClassifierSettings,
  EpisodeMetadata,
  FolderScanClassification,
  MediaCollection,
  MediaMetadata,
  MediaScanExtensionConfig,
  MediaType,
  SambaConfig,
  SambaShareNode,
  SyncLog,
  TrackMetadata,
  TranscodeConfig,
} from './types';
import { Header } from './components/Header';
import { MenuBar } from './components/MenuBar';
import { OfflineCacheBanner } from './components/OfflineCacheBanner';
import { AppTabRouter } from './components/app/AppTabRouter';
import { AppOverlays } from './components/app/AppOverlays';
import {
  DEFAULT_CLASSIFIER_SETTINGS,
  classifyAllDiscoveredPaths,
} from './utils/folderClassifier';
import {
  DEFAULT_MEDIA_SCAN_CONFIG,
  extractAllMediaFromSambaTreeAsync,
} from './utils/mediaExtractor';
import { VolumeMountInfo } from './utils/tauriBridge';
import { apiCall } from './lib/api';
import { sqliteBatchWriter } from './services/sqliteBatchWriter';
import { FullDiskAccessStatus } from './utils/permissionsManager';
import { mediaLibraryReducer } from './reducers/mediaLibraryReducer';
import { createMediaLibrarySelectors } from './selectors/mediaLibrarySelectors';
import { backgroundSyncService } from './services/backgroundSyncService';
import { metadataSearchWorkerClient } from './services/metadataSearchWorkerClient';
import { mediaScannerWorkerPool } from './workers/mediaScannerWorkerPool';
import {
  DEFAULT_SAMBA_CONFIG,
  DEFAULT_TRANSCODE_CONFIG,
  readStorageJson,
  hydrateMediaRecord,
  buildImportedMediaItemsFromInputs,
} from './utils/appSyncHelpers';
import { useVaultPersistence } from './hooks/useVaultPersistence';
import { useSambaScan } from './hooks/useSambaScan';
import { useCollectionsCrud } from './hooks/useCollectionsCrud';
import { generateId } from './utils/idGenerator';
import { APP_VERSION, APP_RELEASE_TAG } from './version';
import type { MiniPlayerState } from './components/player/AudioMiniPlayerBar';
import { resolveEpisodeFromHistory } from './utils/playbackResumeHelpers';
import type { WatchHistoryItem } from './types';

const SyncProgressBar = lazy(() => import('./components/SyncProgressBar').then((m) => ({ default: m.SyncProgressBar })));

function initMediaLibrary(): MediaMetadata[] {
  return readStorageJson<MediaMetadata[]>('sambavault_media_library_v2', []);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('search');
  const [selectedSearchMediaType, setSelectedSearchMediaType] = useState<'all' | MediaType | 'collections'>('all');

  const [rawMediaLibrary, dispatchMediaLibrary] = useReducer(
    mediaLibraryReducer,
    undefined,
    initMediaLibrary
  );

  const [customCollections, setCustomCollections] = useState<MediaCollection[]>(() =>
    readStorageJson<MediaCollection[]>('media_vault_collections_cache', [])
  );

  const [sambaConfig, setSambaConfig] = useState<SambaConfig>(() =>
    readStorageJson<SambaConfig>('sambavault_samba_config', DEFAULT_SAMBA_CONFIG)
  );
  const [sambaTree, setSambaTree] = useState<SambaShareNode[]>(() =>
    readStorageJson<SambaShareNode[]>('samba_vault_tree', [])
  );
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>(() =>
    readStorageJson<SyncLog[]>('sambavault_sync_logs', [])
  );
  const [classifierSettings, setClassifierSettings] = useState<ClassifierSettings>(() =>
    readStorageJson<ClassifierSettings>('sambavault_classifier_settings', DEFAULT_CLASSIFIER_SETTINGS)
  );
  const [mediaExtensionConfig, setMediaExtensionConfig] = useState<MediaScanExtensionConfig>(() =>
    readStorageJson<MediaScanExtensionConfig>('sambavault_extension_config', DEFAULT_MEDIA_SCAN_CONFIG)
  );
  const [scanDepthLimit, setScanDepthLimit] = useState<number>(() => sambaConfig.depthLimit || 30);
  const [transcodeConfig, setTranscodeConfig] = useState<TranscodeConfig>(() =>
    readStorageJson<TranscodeConfig>('sambavault_transcode_config', DEFAULT_TRANSCODE_CONFIG)
  );

  const [isMountedInFinder, setIsMountedInFinder] = useState(false);
  const [mountedVolumeInfo, setMountedVolumeInfo] = useState<VolumeMountInfo | null>(null);
  const [systemVolumes, setSystemVolumes] = useState<string[]>([]);

  const [watchlistCount, setWatchlistCount] = useState<number>(0);
  const [initialWatchlistIds, setInitialWatchlistIds] = useState<string[] | null>(null);
  const [serverVersionInfo, setServerVersionInfo] = useState<any>({
    version: APP_VERSION,
    releaseTag: APP_RELEASE_TAG,
  });
  const [storageInfo, setStorageInfo] = useState<any>(null);

  const [detailModalMedia, setDetailModalMedia] = useState<MediaMetadata | null>(null);
  const [nfoTargetMedia, setNfoTargetMedia] = useState<MediaMetadata | null>(null);
  const [playerState, setPlayerState] = useState<{
    isOpen: boolean;
    media: MediaMetadata | null;
    episode?: EpisodeMetadata;
    track?: TrackMetadata;
    initialSeekSeconds?: number;
  }>({ isOpen: false, media: null });
  const [miniPlayerState, setMiniPlayerState] = useState<MiniPlayerState | null>(null);

  const [playerRecoveryError, setPlayerRecoveryError] = useState<string | null>(null);
  const [playerMountKey, setPlayerMountKey] = useState<number>(1);

  const [manualMatchState, setManualMatchState] = useState<{
    isOpen: boolean;
    rawPathOrName: string;
    mediaType?: MediaType;
  }>({ isOpen: false, rawPathOrName: '' });

  const [isClassifierModalOpen, setIsClassifierModalOpen] = useState(false);
  const [folderClassifications, setFolderClassifications] = useState<FolderScanClassification[]>([]);
  const [isApiDebuggerOpen, setIsApiDebuggerOpen] = useState(false);
  const [isFullDiskOverlayOpen, setIsFullDiskOverlayOpen] = useState(false);
  const [fullDiskStatus, setFullDiskStatus] = useState<FullDiskAccessStatus | null>(null);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [removedMediaIds, setRemovedMediaIds] = useState<string[]>(() =>
    readStorageJson<string[]>('sambavault_removed_media_ids', [])
  );
  const removedMediaIdsRef = useRef<string[]>(removedMediaIds);
  removedMediaIdsRef.current = removedMediaIds;

  const mediaLibrarySelectors = useMemo(() => createMediaLibrarySelectors(), []);
  const mediaLibrarySelectorState = useMemo(
    () => ({
      mediaLibrary: rawMediaLibrary,
      removedMediaIds,
      sambaConfig,
    }),
    [rawMediaLibrary, removedMediaIds, sambaConfig]
  );
  const mediaLibrary = mediaLibrarySelectors.selectMediaLibrary(mediaLibrarySelectorState);
  const mediaByIdMap = mediaLibrarySelectors.selectMediaByIdMap(mediaLibrarySelectorState);
  const selectedScanRootPath = mediaLibrarySelectors.selectScanRootPath(mediaLibrarySelectorState);

  const sambaConfigRef = useRef(sambaConfig);
  sambaConfigRef.current = sambaConfig;
  const mediaExtensionConfigRef = useRef(mediaExtensionConfig);
  mediaExtensionConfigRef.current = mediaExtensionConfig;
  const scanDepthLimitRef = useRef(scanDepthLimit);
  scanDepthLimitRef.current = scanDepthLimit;
  const isSyncingRef = useRef(false);
  const sambaTreeRef = useRef(sambaTree);
  sambaTreeRef.current = sambaTree;
  const mediaLibraryRef = useRef(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;
  const upsertMediaItemsRef = useRef<(incoming: MediaMetadata[]) => void>(() => {});

  const localImportInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const createdBlobUrlsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  }, []);

  const appendSyncLog = useCallback((entry: Omit<SyncLog, 'id' | 'timestamp'>) => {
    const logItem: SyncLog = {
      id: generateId('log'),
      timestamp: new Date().toLocaleTimeString(),
      ...entry,
    };
    setSyncLogs((prev) => [logItem, ...prev].slice(0, 200));
  }, []);

  const ensureSqliteMediaIndexes = useCallback(async () => {
    try {
      const res = await apiCall<any>('/api/db/schema/ensure-indexes', {
        method: 'POST',
      });
      if (res?.success) return res;
    } catch (err) {
      console.warn('[App] Failed to ensure SQLite media indexes:', err);
    }
    return null;
  }, []);

  const queryIndexedSqliteMedia = useCallback(async (mediaType?: string, query?: string): Promise<MediaMetadata[]> => {
    const params = new URLSearchParams();
    if (mediaType && mediaType !== 'all' && mediaType !== 'collections') {
      params.set('type', mediaType);
    }
    if (query && query.trim()) {
      params.set('search', query.trim());
    }
    params.set('limit', '200');
    try {
      const data = await apiCall<any>(`/api/db/media?${params.toString()}`);
      const rows = Array.isArray(data?.items) ? data.items : [];
      const removedSet = new Set(removedMediaIdsRef.current);
      const hydrated = rows
        .map(hydrateMediaRecord)
        .filter((item): item is MediaMetadata => Boolean(item && item.id && !removedSet.has(item.id)));
      if (hydrated.length > 0) {
        dispatchMediaLibrary({ type: 'UPSERT_ITEMS', items: hydrated });
      }
      return hydrated;
    } catch (err) {
      console.warn('[App] Failed querying indexed SQLite media:', err);
      return [];
    }
  }, []);

  useEffect(() => {
    const activeBlobUrls = new Set<string>();
    for (const item of mediaLibrary) {
      if (typeof item.localBlobUrl === 'string' && item.localBlobUrl.startsWith('blob:')) {
        activeBlobUrls.add(item.localBlobUrl);
      }
      if (typeof item.playbackUrl === 'string' && item.playbackUrl.startsWith('blob:')) {
        activeBlobUrls.add(item.playbackUrl);
      }
      if (Array.isArray(item.seasons)) {
        for (const season of item.seasons) {
          if (Array.isArray(season.episodes)) {
            for (const ep of season.episodes) {
              if (typeof ep.playbackUrl === 'string' && ep.playbackUrl.startsWith('blob:')) {
                activeBlobUrls.add(ep.playbackUrl);
              }
            }
          }
        }
      }
      if (Array.isArray(item.tracks)) {
        for (const tr of item.tracks) {
          if (typeof tr.playbackUrl === 'string' && tr.playbackUrl.startsWith('blob:')) {
            activeBlobUrls.add(tr.playbackUrl);
          }
        }
      }
    }

    for (const blobUrl of Array.from(createdBlobUrlsRef.current)) {
      if (!activeBlobUrls.has(blobUrl)) {
        URL.revokeObjectURL(blobUrl);
        createdBlobUrlsRef.current.delete(blobUrl);
      }
    }
  }, [mediaLibrary]);

  useEffect(() => {
    return () => {
      for (const blobUrl of createdBlobUrlsRef.current) {
        URL.revokeObjectURL(blobUrl);
      }
      createdBlobUrlsRef.current.clear();
      mediaScannerWorkerPool.terminateAll();
      backgroundSyncService.stop();
      metadataSearchWorkerClient.terminate();
    };
  }, []);

  useEffect(() => {
    if (!playerState.isOpen) return;

    const handleGlobalPlayerError = (event: ErrorEvent) => {
      const msg = event?.message || 'Unexpected media player runtime error.';
      if (/video|audio|stream|media|hls|matroska|decode|source/i.test(msg)) {
        console.error('[StreamRecovery] Global stream error intercepted:', msg);
        setPlayerRecoveryError(msg);
      }
    };

    const handleCustomPlayerError = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (!detail || detail.fatal === false) return;
      const msg = detail.message || 'Stream playback encountered a fatal interruption.';
      console.error('[StreamRecovery] Player error event intercepted:', detail);
      setPlayerRecoveryError(msg);
    };

    window.addEventListener('error', handleGlobalPlayerError);
    window.addEventListener('sambavault-player-error', handleCustomPlayerError);
    return () => {
      window.removeEventListener('error', handleGlobalPlayerError);
      window.removeEventListener('sambavault-player-error', handleCustomPlayerError);
    };
  }, [playerState.isOpen]);

  const handleRetryStream = useCallback(() => {
    setPlayerRecoveryError(null);
    setPlayerMountKey((k) => k + 1);
    showToast('Re-initializing media player stream...');
  }, [showToast]);

  const {
    handleCreateCollection,
    handleUpdateCollection,
    handleDeleteCollection,
  } = useCollectionsCrud(setCustomCollections, showToast);

  const upsertMediaItems = useCallback(
    (incoming: MediaMetadata[]) => {
      if (!Array.isArray(incoming) || incoming.length === 0) return;

      try {
        localStorage.removeItem('sambavault_db_reset');
      } catch (err) {
        console.warn('[App] Failed clearing sambavault_db_reset flag:', err);
      }

      const incomingIds = new Set(incoming.map((i) => i.id));
      if (removedMediaIdsRef.current.length > 0) {
        const nextRemoved = removedMediaIdsRef.current.filter((id) => !incomingIds.has(id));
        if (nextRemoved.length !== removedMediaIdsRef.current.length) {
          removedMediaIdsRef.current = nextRemoved;
          setRemovedMediaIds(nextRemoved);
          try {
            localStorage.setItem('sambavault_removed_media_ids', JSON.stringify(nextRemoved));
          } catch (err) {
            console.warn('[App] Failed updating removedMediaIds in localStorage:', err);
          }
        }
      }

      dispatchMediaLibrary({ type: 'UPSERT_ITEMS', items: incoming });

      sqliteBatchWriter.updateCache(incoming);
      apiCall('/api/db/media/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: incoming }),
      })
        .then(() => {
          if (incoming.length >= 10) {
            ensureSqliteMediaIndexes().catch((err) => {
              console.warn('[App] Post-batch ensureSqliteMediaIndexes error:', err);
            });
          }
        })
        .catch((err) => {
          console.warn('[App] Batch upsert to SQLite failed:', err);
        });
    },
    [ensureSqliteMediaIndexes]
  );
  upsertMediaItemsRef.current = upsertMediaItems;

  const removeMediaItemsByIds = useCallback((ids: string[]) => {
    if (!Array.isArray(ids) || ids.length === 0) return;
    const mergedRemoved = Array.from(new Set([...removedMediaIdsRef.current, ...ids]));
    removedMediaIdsRef.current = mergedRemoved;
    setRemovedMediaIds(mergedRemoved);
    try {
      localStorage.setItem('sambavault_removed_media_ids', JSON.stringify(mergedRemoved));
    } catch (err) {
      console.warn('[App] Failed saving removedMediaIds to localStorage:', err);
    }
    dispatchMediaLibrary({ type: 'REMOVE_BY_IDS', ids });
    sqliteBatchWriter.removeFromCache(ids);
  }, []);

  const handleRemoveSingleMediaItem = useCallback(
    (id: string) => {
      removeMediaItemsByIds([id]);
      apiCall(`/api/db/media/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch((err) => {
        console.warn('[App] Failed deleting media item from SQLite:', id, err);
      });
      showToast('Duplicate item removed from library.');
    },
    [removeMediaItemsByIds, showToast]
  );

  const handleImportFiles = useCallback(
    async (filesOrPaths: File[] | string[]) => {
      if (!filesOrPaths || filesOrPaths.length === 0) return;

      const importedItems = await buildImportedMediaItemsFromInputs(filesOrPaths, (url) => {
        createdBlobUrlsRef.current.add(url);
      });

      upsertMediaItems(importedItems);
      appendSyncLog({
        type: 'metadata_created',
        title: 'Local Media Imported',
        details: `Imported ${importedItems.length} item(s) into Media Vault.`,
        status: 'success',
      });
      showToast(`Imported ${importedItems.length} media item${importedItems.length === 1 ? '' : 's'}.`);
    },
    [upsertMediaItems, appendSyncLog, showToast]
  );

  const {
    isConnected,
    setIsConnected,
    isTestingConnection,
    connectionDetails,
    isSyncing,
    isQuickSyncing,
    syncProgress,
    lastScanSummary,
    setLastScanSummary,
    handleTestSambaConnection,
    handleScanSambaVolume,
    handleQuickSync,
  } = useSambaScan({
    sambaConfig,
    sambaConfigRef,
    mediaExtensionConfigRef,
    scanDepthLimitRef,
    isSyncingRef,
    setSambaTree,
    upsertMediaItems,
    appendSyncLog,
    showToast,
  });
  isSyncingRef.current = isSyncing;

  const {
    hasHydratedRef,
    latestVaultPayloadRef,
    persistVaultSnapshot,
  } = useVaultPersistence({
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
  });

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    backgroundSyncService.updateConfig({
      sambaConfig,
      extensionConfig: mediaExtensionConfig,
      maxDepth: scanDepthLimit,
      paused: isSyncing,
    });
  }, [hasHydratedRef, sambaConfig, mediaExtensionConfig, scanDepthLimit, isSyncing]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    backgroundSyncService.seedKnownPaths(sambaTree, mediaLibrary);
  }, [hasHydratedRef, sambaTree, mediaLibrary]);

  const handlePushToSamba = useCallback(
    async (media: MediaMetadata, customXml?: string) => {
      const nfoXml =
        customXml ||
        media.nfoContent ||
        (await import('./utils/nfoGenerator')).generateMetadataFile(media);
      const targetFolder = media.recommendedFolderStructure || media.folderPath || `Media/${media.title}`;
      try {
        await fetch('/api/samba/push-metadata', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            media,
            nfoContent: nfoXml,
            targetFolder,
            sambaConfig: sambaConfigRef.current,
          }),
        }).catch((err) => {
          console.warn('[App] Failed pushing NFO metadata to Samba:', err);
          return null;
        });
      } finally {
        appendSyncLog({
          type: 'samba_pushed',
          title: `Pushed ${media.title}`,
          details: `Metadata & NFO synced to ${targetFolder}`,
          status: 'success',
        });
        showToast(`Pushed metadata for "${media.title}" to Samba.`);
      }
    },
    [appendSyncLog, showToast]
  );

  const handleOpenClassifier = useCallback(() => {
    const paths: string[] = [];
    const walk = (nodes: SambaShareNode[]) => {
      for (const n of nodes) {
        if (n.path) paths.push(n.path);
        if (n.children && n.children.length > 0) walk(n.children);
      }
    };
    walk(sambaTree);
    const discovered = classifyAllDiscoveredPaths(
      paths,
      classifierSettings.rules,
      classifierSettings.confidenceThreshold
    );
    setFolderClassifications(discovered);
    setIsClassifierModalOpen(true);
  }, [sambaTree, classifierSettings]);

  const handlePlayMedia = useCallback(
    (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata, initialSeekSeconds?: number) => {
      setMiniPlayerState(null);
      setPlayerRecoveryError(null);
      setPlayerMountKey((k) => k + 1);
      setPlayerState({
        isOpen: true,
        media,
        episode,
        track,
        initialSeekSeconds,
      });
    },
    []
  );

  const handleExportLibraryBackup = useCallback(() => {
    const currentPayload = latestVaultPayloadRef.current;
    const payload = {
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      mediaLibrary: currentPayload?.mediaLibrary ?? mediaLibrary,
      customCollections: currentPayload?.customCollections ?? customCollections,
      sambaConfig: currentPayload?.sambaConfig ?? sambaConfig,
      classifierSettings: currentPayload?.classifierSettings ?? classifierSettings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sambavault-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported Media Vault backup JSON.');
  }, [showToast]);

  const handleClearThumbnailCache = useCallback(async () => {
    try {
      const res = await fetch('/api/thumbnails/cache', { method: 'DELETE' });
      if (!res.ok) {
        console.warn('[App] Clear thumbnail cache HTTP error:', res.status);
      }
      showToast('Thumbnail cache cleared.');
    } catch (err) {
      console.warn('[App] Clear thumbnail cache failed:', err);
    }
  }, [showToast]);

  const handleSelectViewMediaType = useCallback((type: 'all' | MediaType | 'collections') => {
    setSelectedSearchMediaType(type);
  }, []);

  const handlePushSingleMedia = useCallback((m: MediaMetadata) => handlePushToSamba(m), [handlePushToSamba]);
  const handleOpenDetails = useCallback((m: MediaMetadata) => setDetailModalMedia(m), []);
  const handleOpenInNfoStudio = useCallback((m: MediaMetadata) => {
    setNfoTargetMedia(m);
    setActiveTab('nfo-studio');
  }, []);
  const handleTriggerLocalImport = useCallback(() => localImportInputRef.current?.click(), []);
  const handleScanRootSamba = useCallback(() => handleScanSambaVolume(), [handleScanSambaVolume]);
  const handleOpenManualMatchFromChild = useCallback((rawPathOrName?: string, mediaType?: MediaType) => {
    setManualMatchState({ isOpen: true, rawPathOrName: rawPathOrName || '', mediaType });
  }, []);
  const handleSaveCategorizedMedia = useCallback((m: MediaMetadata) => upsertMediaItems([m]), [upsertMediaItems]);
  const handleImportMediaBatch = useCallback((items: MediaMetadata[]) => upsertMediaItems(items), [upsertMediaItems]);
  const handleOpenApiDebugger = useCallback(() => setIsApiDebuggerOpen(true), []);
  const handleToggleCommandPalette = useCallback(() => setIsCommandPaletteOpen((prev) => !prev), []);
  const handleOpenCollectionsTab = useCallback(() => setActiveTab('collections'), []);
  const handleNavigateToSearchAll = useCallback(() => {
    setSelectedSearchMediaType('all');
    setActiveTab('search');
  }, []);
  const handleNavigateToSearchTab = useCallback(() => setActiveTab('search'), []);
  const handleNavigateToVaultTab = useCallback(() => setActiveTab('sqlite-vault'), []);
  const handleNavigateToStatsTab = useCallback(() => setActiveTab('stats'), []);
  const handlePlayMusicTrack = useCallback((m: MediaMetadata, track?: TrackMetadata) => handlePlayMedia(m, undefined, track), [handlePlayMedia]);
  const handlePlayMediaDefault = useCallback((m: MediaMetadata) => handlePlayMedia(m), [handlePlayMedia]);
  const handleOpenHistoryDetails = useCallback(
    (mediaId: string) => {
      const found = mediaByIdMap.get(mediaId);
      if (found) setDetailModalMedia(found);
    },
    [mediaByIdMap]
  );
  const handleResumeFromHistory = useCallback(
    (historyItem: WatchHistoryItem) => {
      const targetId = historyItem.media_id || historyItem.series_id || '';
      const found = mediaByIdMap.get(targetId);
      if (!found) {
        showToast(`Could not locate "${historyItem.title}" in your library.`);
        return;
      }
      const episode = resolveEpisodeFromHistory(found, historyItem);
      const seekPos =
        !historyItem.is_completed &&
        typeof historyItem.playback_position_seconds === 'number' &&
        historyItem.playback_position_seconds >= 10
          ? historyItem.playback_position_seconds
          : undefined;
      handlePlayMedia(found, episode, undefined, seekPos);
    },
    [mediaByIdMap, handlePlayMedia, showToast]
  );
  const handlePopulateFromSambaTree = useCallback(() => {
    extractAllMediaFromSambaTreeAsync(sambaTree)
      .then((items) => {
        if (items.length > 0) upsertMediaItems(items);
      })
      .catch((err) => {
        console.warn('[App] Failed extracting media from Samba tree:', err);
      });
  }, [sambaTree, upsertMediaItems]);
  const handleDismissLastScanSummary = useCallback(() => setLastScanSummary(null), []);
  const handleOpenQuickMountTab = useCallback(() => setActiveTab('samba-mount'), []);
  const handleOpenEmptyManualMatch = useCallback(() => setManualMatchState({ isOpen: true, rawPathOrName: '' }), []);
  const handleRefreshSambaStatus = useCallback(() => handleTestSambaConnection(), [handleTestSambaConnection]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <input
        ref={localImportInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []) as File[];
          if (files.length > 0) {
            handleImportFiles(files);
          }
          e.target.value = '';
        }}
      />

      <MenuBar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onSelectViewMediaType={handleSelectViewMediaType}
        selectedMediaType={selectedSearchMediaType}
        sambaConfig={sambaConfig}
        isConnected={isConnected}
        onScanSamba={handleScanRootSamba}
        onQuickSync={handleQuickSync}
        isQuickSyncing={isQuickSyncing}
        onOpenClassifierModal={handleOpenClassifier}
        onOpenQuickMount={handleOpenQuickMountTab}
        onOpenManualMatch={handleOpenEmptyManualMatch}
        onClearThumbnailCache={handleClearThumbnailCache}
        onTriggerLocalImport={handleTriggerLocalImport}
        onExportLibraryBackup={handleExportLibraryBackup}
        onRefreshStatus={handleRefreshSambaStatus}
        onOpenApiDebugger={handleOpenApiDebugger}
        onOpenCommandPalette={handleToggleCommandPalette}
      />

      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        sambaConfig={sambaConfig}
        setSambaConfig={setSambaConfig}
        isConnected={isConnected}
        onOpenQuickMount={handleOpenQuickMountTab}
        onQuickSync={handleQuickSync}
        isQuickSyncing={isQuickSyncing}
        watchlistCount={watchlistCount}
        onOpenApiDebugger={handleOpenApiDebugger}
        serverVersionInfo={serverVersionInfo}
        syncProgress={syncProgress}
      />

      <OfflineCacheBanner />

      {syncProgress.isActive && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-4">
          <Suspense fallback={null}>
            <SyncProgressBar progress={syncProgress} />
          </Suspense>
        </div>
      )}

      <AppTabRouter
        activeTab={activeTab}
        mediaLibrary={mediaLibrary}
        sambaTree={sambaTree}
        setSambaTree={setSambaTree}
        customCollections={customCollections}
        sambaConfig={sambaConfig}
        setSambaConfig={setSambaConfig}
        syncLogs={syncLogs}
        setSyncLogs={setSyncLogs}
        classifierSettings={classifierSettings}
        setClassifierSettings={setClassifierSettings}
        mediaExtensionConfig={mediaExtensionConfig}
        setMediaExtensionConfig={setMediaExtensionConfig}
        scanDepthLimit={scanDepthLimit}
        setScanDepthLimit={setScanDepthLimit}
        transcodeConfig={transcodeConfig}
        setTranscodeConfig={setTranscodeConfig}
        serverVersionInfo={serverVersionInfo}
        isConnected={isConnected}
        isTestingConnection={isTestingConnection}
        connectionDetails={connectionDetails}
        isMountedInFinder={isMountedInFinder}
        mountedVolumeInfo={mountedVolumeInfo}
        systemVolumes={systemVolumes}
        isSyncing={isSyncing}
        isQuickSyncing={isQuickSyncing}
        lastScanSummary={lastScanSummary}
        selectedScanRootPath={selectedScanRootPath}
        selectedSearchMediaType={selectedSearchMediaType}
        setSelectedSearchMediaType={setSelectedSearchMediaType}
        initialWatchlistIds={initialWatchlistIds}
        setWatchlistCount={setWatchlistCount}
        nfoTargetMedia={nfoTargetMedia}
        handlePushSingleMedia={handlePushSingleMedia}
        handlePushToSamba={handlePushToSamba}
        handleOpenDetails={handleOpenDetails}
        handleOpenInNfoStudio={handleOpenInNfoStudio}
        handlePlayMedia={handlePlayMedia}
        handlePlayMusicTrack={handlePlayMusicTrack}
        handlePlayMediaDefault={handlePlayMediaDefault}
        handleImportFiles={handleImportFiles}
        handleTriggerLocalImport={handleTriggerLocalImport}
        handleScanRootSamba={handleScanRootSamba}
        handleScanSambaVolume={handleScanSambaVolume}
        handleQuickSync={handleQuickSync}
        handleTestSambaConnection={handleTestSambaConnection}
        handleOpenManualMatchFromChild={handleOpenManualMatchFromChild}
        handleSaveCategorizedMedia={handleSaveCategorizedMedia}
        handleImportMediaBatch={handleImportMediaBatch}
        handleOpenApiDebugger={handleOpenApiDebugger}
        handleOpenClassifier={handleOpenClassifier}
        handleOpenCollectionsTab={handleOpenCollectionsTab}
        handleNavigateToSearchAll={handleNavigateToSearchAll}
        handleNavigateToSearchTab={handleNavigateToSearchTab}
        handleNavigateToVaultTab={handleNavigateToVaultTab}
        handleNavigateToStatsTab={handleNavigateToStatsTab}
        handleOpenHistoryDetails={handleOpenHistoryDetails}
        handleResumeFromHistory={handleResumeFromHistory}
        handleCreateCollection={handleCreateCollection}
        handleUpdateCollection={handleUpdateCollection}
        handleDeleteCollection={handleDeleteCollection}
        handleRemoveSingleMediaItem={handleRemoveSingleMediaItem}
        removeMediaItemsByIds={removeMediaItemsByIds}
        handlePopulateFromSambaTree={handlePopulateFromSambaTree}
        handleDismissLastScanSummary={handleDismissLastScanSummary}
        handleClearThumbnailCache={handleClearThumbnailCache}
        handleExportLibraryBackup={handleExportLibraryBackup}
        queryIndexedSqliteMedia={queryIndexedSqliteMedia}
        upsertMediaItems={upsertMediaItems}
        showToast={showToast}
      />

      <AppOverlays
        detailModalMedia={detailModalMedia}
        setDetailModalMedia={setDetailModalMedia}
        setNfoTargetMedia={setNfoTargetMedia}
        setActiveTab={setActiveTab}
        handlePushToSamba={handlePushToSamba}
        handlePlayMedia={handlePlayMedia}
        upsertMediaItems={upsertMediaItems}
        mediaLibrary={mediaLibrary}
        sambaConfig={sambaConfig}
        setSambaConfig={setSambaConfig}
        playerState={playerState}
        setPlayerState={setPlayerState}
        miniPlayerState={miniPlayerState}
        setMiniPlayerState={setMiniPlayerState}
        playerRecoveryError={playerRecoveryError}
        setPlayerRecoveryError={setPlayerRecoveryError}
        playerMountKey={playerMountKey}
        handleRetryStream={handleRetryStream}
        handleTestSambaConnection={handleTestSambaConnection}
        transcodeConfig={transcodeConfig}
        manualMatchState={manualMatchState}
        setManualMatchState={setManualMatchState}
        isClassifierModalOpen={isClassifierModalOpen}
        setIsClassifierModalOpen={setIsClassifierModalOpen}
        folderClassifications={folderClassifications}
        classifierSettings={classifierSettings}
        setClassifierSettings={setClassifierSettings}
        isApiDebuggerOpen={isApiDebuggerOpen}
        setIsApiDebuggerOpen={setIsApiDebuggerOpen}
        isFullDiskOverlayOpen={isFullDiskOverlayOpen}
        setIsFullDiskOverlayOpen={setIsFullDiskOverlayOpen}
        fullDiskStatus={fullDiskStatus}
        setFullDiskStatus={setFullDiskStatus}
        isBackupModalOpen={isBackupModalOpen}
        setIsBackupModalOpen={setIsBackupModalOpen}
        sambaTree={sambaTree}
        setSambaTree={setSambaTree}
        syncLogs={syncLogs}
        mediaExtensionConfig={mediaExtensionConfig}
        storageInfo={storageInfo}
        dispatchMediaLibrary={dispatchMediaLibrary}
        customCollections={customCollections}
        setCustomCollections={setCustomCollections}
        persistVaultSnapshot={persistVaultSnapshot}
        isCommandPaletteOpen={isCommandPaletteOpen}
        setIsCommandPaletteOpen={setIsCommandPaletteOpen}
        onScanSamba={handleScanRootSamba}
        onQuickSync={handleQuickSync}
        onTriggerLocalImport={handleTriggerLocalImport}
        onOpenManualMatch={handleOpenEmptyManualMatch}
        onOpenApiDebugger={handleOpenApiDebugger}
        onExportLibraryBackup={handleExportLibraryBackup}
        showToast={showToast}
        toastMessage={toastMessage}
      />
    </div>
  );
}
