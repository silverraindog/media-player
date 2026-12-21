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
  ParsedFileInfo,
  SambaConfig,
  SambaShareNode,
  SyncLog,
  TrackMetadata,
  TranscodeConfig,
} from './types';
import { Header } from './components/Header';
import { MenuBar } from './components/MenuBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineCacheBanner } from './components/OfflineCacheBanner';

// Lazy-load tabs and heavy modals/overlays so the initial entry bundle stays lean
const MediaSearch = lazy(() => import('./components/MediaSearch').then((m) => ({ default: m.MediaSearch })));
const CollectionsTab = lazy(() => import('./components/CollectionsTab').then((m) => ({ default: m.CollectionsTab })));
const MusicTab = lazy(() => import('./components/MusicTab').then((m) => ({ default: m.MusicTab })));
const WatchlistTab = lazy(() => import('./components/WatchlistTab').then((m) => ({ default: m.WatchlistTab })));
const WatchHistoryTab = lazy(() => import('./components/WatchHistoryTab').then((m) => ({ default: m.WatchHistoryTab })));
const SqliteVault = lazy(() => import('./components/SqliteVault').then((m) => ({ default: m.SqliteVault })));
const DeduplicationManagerTab = lazy(() => import('./components/DeduplicationManagerTab').then((m) => ({ default: m.DeduplicationManagerTab })));
const LibraryStatsTab = lazy(() => import('./components/LibraryStatsTab').then((m) => ({ default: m.LibraryStatsTab })));
const BatchFilenameCleaner = lazy(() => import('./components/BatchFilenameCleaner').then((m) => ({ default: m.BatchFilenameCleaner })));
const SambaExplorer = lazy(() => import('./components/SambaExplorer').then((m) => ({ default: m.SambaExplorer })));
const SambaMountHub = lazy(() => import('./components/SambaMountHub').then((m) => ({ default: m.SambaMountHub })));
const NfoStudio = lazy(() => import('./components/NfoStudio').then((m) => ({ default: m.NfoStudio })));
const ConsoleTab = lazy(() => import('./components/ConsoleTab').then((m) => ({ default: m.ConsoleTab })));
const SettingsTab = lazy(() => import('./components/SettingsTab').then((m) => ({ default: m.SettingsTab })));
const YouTubeTab = lazy(() => import('./components/YouTubeTab').then((m) => ({ default: m.YouTubeTab })));
const MediaDetailModal = lazy(() => import('./components/MediaDetailModal').then((m) => ({ default: m.MediaDetailModal })));
const MediaPlayerModal = lazy(() => import('./components/MediaPlayerModal').then((m) => ({ default: m.MediaPlayerModal })));
const ManualMatchModal = lazy(() => import('./components/ManualMatchModal').then((m) => ({ default: m.ManualMatchModal })));
const FolderClassifierModal = lazy(() => import('./components/FolderClassifierModal').then((m) => ({ default: m.FolderClassifierModal })));
const ApiDebuggerOverlay = lazy(() => import('./components/ApiDebuggerOverlay').then((m) => ({ default: m.ApiDebuggerOverlay })));
const FullDiskAccessOverlay = lazy(() => import('./components/FullDiskAccessOverlay').then((m) => ({ default: m.FullDiskAccessOverlay })));
const VaultStorageBackupModal = lazy(() => import('./components/VaultStorageBackupModal').then((m) => ({ default: m.VaultStorageBackupModal })));
const SyncProgressBar = lazy(() => import('./components/SyncProgressBar').then((m) => ({ default: m.SyncProgressBar })));

const TabLoadingFallback = (
  <div className="py-16 flex items-center justify-center text-xs text-slate-400 font-medium">
    Loading view...
  </div>
);
import {
  DEFAULT_CLASSIFIER_SETTINGS,
  classifyAllDiscoveredPaths,
} from './utils/folderClassifier';
import {
  DEFAULT_MEDIA_SCAN_CONFIG,
  extractAllMediaFromSambaTreeAsync,
  parseTitleAndYear,
  parsedFileToMediaMetadata,
} from './utils/mediaExtractor';
import {
  isTauriEnvironment,
  VolumeMountInfo,
} from './utils/tauriBridge';
import { apiCall } from './lib/api';
import { sqliteBatchWriter } from './services/sqliteBatchWriter';
import { checkFullDiskAccess, FullDiskAccessStatus, openMacOSSecurityPrivacy } from './utils/permissionsManager';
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
import { AlertTriangle, RotateCw } from 'lucide-react';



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

  // Modals & Overlays
  const [detailModalMedia, setDetailModalMedia] = useState<MediaMetadata | null>(null);
  const [nfoTargetMedia, setNfoTargetMedia] = useState<MediaMetadata | null>(null);
  const [playerState, setPlayerState] = useState<{
    isOpen: boolean;
    media: MediaMetadata | null;
    episode?: EpisodeMetadata;
    track?: TrackMetadata;
  }>({ isOpen: false, media: null });

  // Centralized Stream Recovery Monitor (User Request #5)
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

  // Extracted hooks (vault persistence, collections CRUD, Samba scanning) are wired below
  // once upsertMediaItems / removeMediaItemsByIds are declared.

  // Revoke any blob: URLs created during file imports once they are no longer referenced by mediaLibrary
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

  // Background sync effects are wired below after useVaultPersistence and useSambaScan initialize.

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

  // Global Stream Recovery monitor: catches unhandled playback/stream errors & CustomEvents while player is open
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

  // Save/merge media into library, SQLite vault, and persistent disk snapshot
  const upsertMediaItems = useCallback(
    (incoming: MediaMetadata[]) => {
      if (!Array.isArray(incoming) || incoming.length === 0) return;

      // Clear DB reset flag once user imports or adds new media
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

  // Import local files / folder drops preserving webkitRelativePath for collection auto-grouping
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
    (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => {
      setPlayerRecoveryError(null);
      setPlayerMountKey((k) => k + 1);
      setPlayerState({
        isOpen: true,
        media,
        episode,
        track,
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

  // Memoized callbacks to keep MediaSearch, CollectionsTab, MusicTab, LibraryStatsTab, and DeduplicationManagerTab props stable
  const handlePushSingleMedia = useCallback(
    (m: MediaMetadata) => handlePushToSamba(m),
    [handlePushToSamba]
  );

  const handleOpenDetails = useCallback((m: MediaMetadata) => {
    setDetailModalMedia(m);
  }, []);

  const handleOpenInNfoStudio = useCallback((m: MediaMetadata) => {
    setNfoTargetMedia(m);
    setActiveTab('nfo-studio');
  }, []);

  const handleTriggerLocalImport = useCallback(() => {
    localImportInputRef.current?.click();
  }, []);

  const handleScanRootSamba = useCallback(() => {
    return handleScanSambaVolume();
  }, [handleScanSambaVolume]);

  const handleOpenManualMatchFromChild = useCallback((rawPathOrName?: string, mediaType?: MediaType) => {
    setManualMatchState({ isOpen: true, rawPathOrName: rawPathOrName || '', mediaType });
  }, []);

  const handleSaveCategorizedMedia = useCallback(
    (m: MediaMetadata) => upsertMediaItems([m]),
    [upsertMediaItems]
  );

  const handleImportMediaBatch = useCallback(
    (items: MediaMetadata[]) => upsertMediaItems(items),
    [upsertMediaItems]
  );

  const handleOpenApiDebugger = useCallback(() => {
    setIsApiDebuggerOpen(true);
  }, []);

  const handleOpenCollectionsTab = useCallback(() => {
    setActiveTab('collections');
  }, []);

  const handleNavigateToSearchAll = useCallback(() => {
    setSelectedSearchMediaType('all');
    setActiveTab('search');
  }, []);

  const handleNavigateToSearchTab = useCallback(() => {
    setActiveTab('search');
  }, []);

  const handleNavigateToVaultTab = useCallback(() => {
    setActiveTab('sqlite-vault');
  }, []);

  const handleNavigateToStatsTab = useCallback(() => {
    setActiveTab('stats');
  }, []);

  const handlePlayMusicTrack = useCallback(
    (m: MediaMetadata, track?: TrackMetadata) => handlePlayMedia(m, undefined, track),
    [handlePlayMedia]
  );

  const handlePlayMediaDefault = useCallback(
    (m: MediaMetadata) => handlePlayMedia(m),
    [handlePlayMedia]
  );

  const handleOpenHistoryDetails = useCallback(
    (mediaId: string) => {
      const found = mediaByIdMap.get(mediaId);
      if (found) setDetailModalMedia(found);
    },
    [mediaByIdMap]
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

  const handleDismissLastScanSummary = useCallback(() => {
    setLastScanSummary(null);
  }, []);

  const handleOpenQuickMountTab = useCallback(() => {
    setActiveTab('samba-mount');
  }, []);

  const handleOpenEmptyManualMatch = useCallback(() => {
    setManualMatchState({ isOpen: true, rawPathOrName: '' });
  }, []);

  const handleRefreshSambaStatus = useCallback(() => {
    handleTestSambaConnection();
  }, [handleTestSambaConnection]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Hidden local file input for menu / toolbar import trigger */}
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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'search' && (
          <ErrorBoundary tabName="Search & Metadata">
            <Suspense fallback={TabLoadingFallback}>
              <MediaSearch
                mediaLibrary={mediaLibrary}
                sambaTree={sambaTree}
                customCollections={customCollections}
                onPushToSamba={handlePushSingleMedia}
                onOpenDetails={handleOpenDetails}
                onOpenInNfoStudio={handleOpenInNfoStudio}
                onPlayMedia={handlePlayMedia}
                sambaConfig={sambaConfig}
                onImportFiles={handleImportFiles}
                onTriggerLocalImport={handleTriggerLocalImport}
                onSyncFromSamba={handleScanRootSamba}
                onOpenManualMatch={handleOpenManualMatchFromChild}
                onSaveCategorizedMedia={handleSaveCategorizedMedia}
                onImportMediaBatch={handleImportMediaBatch}
                isSyncing={isSyncing}
                scanRootPath={selectedScanRootPath}
                selectedMediaType={selectedSearchMediaType}
                onSelectMediaType={setSelectedSearchMediaType}
                onOpenApiDebugger={handleOpenApiDebugger}
                onOpenClassifierModal={handleOpenClassifier}
                onOpenCollectionsTab={handleOpenCollectionsTab}
                enableVirtualization={true}
                onIndexedDbSearch={queryIndexedSqliteMedia}
                initialWatchlistIds={initialWatchlistIds}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'collections' && (
          <ErrorBoundary tabName="Collections">
            <Suspense fallback={TabLoadingFallback}>
              <CollectionsTab
                mediaLibrary={mediaLibrary}
                sambaTree={sambaTree}
                customCollections={customCollections}
                onCreateCollection={handleCreateCollection}
                onUpdateCollection={handleUpdateCollection}
                onDeleteCollection={handleDeleteCollection}
                onPlayMedia={handlePlayMedia}
                onOpenDetails={handleOpenDetails}
                onPushToSamba={handlePushSingleMedia}
                onNavigateToSearch={handleNavigateToSearchAll}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'music' && (
          <ErrorBoundary tabName="Music & Audio Vault">
            <Suspense fallback={TabLoadingFallback}>
              <MusicTab
                mediaLibrary={mediaLibrary}
                onPlayMedia={handlePlayMusicTrack}
                onOpenDetails={handleOpenDetails}
                sambaConfig={sambaConfig}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'watchlist' && (
          <ErrorBoundary tabName="Watchlist">
            <Suspense fallback={TabLoadingFallback}>
              <WatchlistTab
                onPlayMedia={handlePlayMediaDefault}
                onOpenDetails={handleOpenDetails}
                onPushToSamba={handlePushSingleMedia}
                onNavigateToSearch={handleNavigateToSearchTab}
                sambaConfig={sambaConfig}
                allMediaLibrary={mediaLibrary}
                onOpenInNfoStudio={handleOpenInNfoStudio}
                onWatchlistCountChange={setWatchlistCount}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'history' && (
          <ErrorBoundary tabName="Watch History">
            <Suspense fallback={TabLoadingFallback}>
              <WatchHistoryTab
                onOpenDetails={handleOpenHistoryDetails}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'sqlite-vault' && (
          <ErrorBoundary tabName="SQLite Vault">
            <Suspense fallback={TabLoadingFallback}>
              <SqliteVault
                onOpenDetails={handleOpenDetails}
                onNavigateToStats={handleNavigateToStatsTab}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'dedup' && (
          <ErrorBoundary tabName="Deduplication Manager">
            <Suspense fallback={TabLoadingFallback}>
              <DeduplicationManagerTab
                mediaLibrary={mediaLibrary}
                onRemoveItem={handleRemoveSingleMediaItem}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'stats' && (
          <ErrorBoundary tabName="Library Stats">
            <Suspense fallback={TabLoadingFallback}>
              <LibraryStatsTab
                onNavigateToVault={handleNavigateToVaultTab}
                onOpenDetails={handleOpenDetails}
                mediaLibrary={mediaLibrary}
                onUpdateMedia={handleImportMediaBatch}
                showToast={showToast}
                sambaTree={sambaTree}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'cleaner' && (
          <ErrorBoundary tabName="Batch File Cleaner">
            <Suspense fallback={TabLoadingFallback}>
              <BatchFilenameCleaner
                sambaConfig={sambaConfig}
                onBatchPushToSamba={(items: ParsedFileInfo[]) => {
                  const metas = items.map(parsedFileToMediaMetadata);
                  upsertMediaItems(metas);
                  showToast(`Queued ${items.length} cleaned file(s) for Samba push.`);
                }}
                onAddToLibrary={(items: ParsedFileInfo[]) => {
                  const metas = items.map(parsedFileToMediaMetadata);
                  upsertMediaItems(metas);
                  showToast(`Added ${metas.length} item(s) to Media Library.`);
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'explorer' && (
          <ErrorBoundary tabName="Samba Share Browser">
            <Suspense fallback={TabLoadingFallback}>
              <SambaExplorer
                sambaConfig={sambaConfig}
                setSambaConfig={setSambaConfig}
                sambaTree={sambaTree}
                setSambaTree={setSambaTree}
                syncLogs={syncLogs}
                setSyncLogs={setSyncLogs}
                onOpenDetails={handleOpenDetails}
                onOpenInNfoStudio={handleOpenInNfoStudio}
                onRefreshSamba={() => handleTestSambaConnection()}
                onSyncSamba={handleScanSambaVolume}
                onQuickSync={handleQuickSync}
                isQuickSyncing={isQuickSyncing}
                onOpenClassifierModal={handleOpenClassifier}
                onPopulateMediaLibrary={handlePopulateFromSambaTree}
                isSyncing={isSyncing}
                isMountedInFinder={isMountedInFinder}
                mountedVolumeInfo={mountedVolumeInfo}
                extensionConfig={mediaExtensionConfig}
                onUpdateExtensionConfig={setMediaExtensionConfig}
                depthLimit={scanDepthLimit}
                onUpdateDepthLimit={setScanDepthLimit}
                lastScanSummary={lastScanSummary}
                onDismissLastScanSummary={handleDismissLastScanSummary}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'samba-mount' && (
          <ErrorBoundary tabName="Cross-Platform Mount">
            <Suspense fallback={TabLoadingFallback}>
              <SambaMountHub
                sambaConfig={sambaConfig}
                setSambaConfig={setSambaConfig}
                isConnected={isConnected}
                onTestConnection={() => handleTestSambaConnection()}
                isTesting={isTestingConnection}
                connectionDetails={connectionDetails}
                isMountedInFinder={isMountedInFinder}
                mountedVolumeInfo={mountedVolumeInfo}
                systemVolumes={systemVolumes}
                isDesktopApp={isTauriEnvironment()}
                onSyncPath={handleScanSambaVolume}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'nfo-studio' && (
          <ErrorBoundary tabName="NFO / XML Studio">
            <Suspense fallback={TabLoadingFallback}>
              <NfoStudio
                initialMedia={nfoTargetMedia}
                sambaConfig={sambaConfig}
                onPushNfoToSamba={(media, xml) => handlePushToSamba(media, xml)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'console' && (
          <ErrorBoundary tabName="Console Logs">
            <Suspense fallback={TabLoadingFallback}>
              <ConsoleTab
                onRetryFailedFiles={async () => handleScanSambaVolume()}
                onTriggerSync={async () => handleScanSambaVolume()}
                sambaConfig={sambaConfig}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'youtube' && (
          <ErrorBoundary tabName="YouTube Feed">
            <Suspense fallback={TabLoadingFallback}>
              <YouTubeTab />
            </Suspense>
          </ErrorBoundary>
        )}

        {activeTab === 'settings' && (
          <ErrorBoundary tabName="Settings">
            <Suspense fallback={TabLoadingFallback}>
              <SettingsTab
                classifierSettings={classifierSettings}
                onUpdateClassifierSettings={setClassifierSettings}
                sambaConfig={sambaConfig}
                onUpdateSambaConfig={setSambaConfig}
                onClearThumbnailCache={handleClearThumbnailCache}
                onExportLibraryBackup={handleExportLibraryBackup}
                onManualTriggerSync={handleScanRootSamba}
                scanDepthLimit={scanDepthLimit}
                onUpdateScanDepthLimit={setScanDepthLimit}
                transcodeConfig={transcodeConfig}
                onUpdateTranscodeConfig={setTranscodeConfig}
                serverVersionInfo={serverVersionInfo}
                mediaLibrary={mediaLibrary}
                sambaTree={sambaTree}
                customCollections={customCollections}
                onRemoveMediaItemsByIds={removeMediaItemsByIds}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      {/* Media Detail Modal */}
      {detailModalMedia && (
        <Suspense fallback={null}>
          <MediaDetailModal
            media={detailModalMedia}
            onClose={() => setDetailModalMedia(null)}
            onPushToSamba={(m) => handlePushToSamba(m)}
            onOpenInNfoStudio={(m) => {
              setDetailModalMedia(null);
              setNfoTargetMedia(m);
              setActiveTab('nfo-studio');
            }}
            onPlayMedia={(m, ep, track) => {
              setDetailModalMedia(null);
              handlePlayMedia(m, ep, track);
            }}
            onUpdateMedia={(updated) => {
              upsertMediaItems([updated]);
              setDetailModalMedia(updated);
            }}
            onOpenManualMatcher={(m) => {
              setDetailModalMedia(null);
              setManualMatchState({ isOpen: true, rawPathOrName: m.title, mediaType: m.type });
            }}
            sambaConfig={sambaConfig}
            mediaLibrary={mediaLibrary}
            onSelectMedia={(m) => setDetailModalMedia(m)}
          />
        </Suspense>
      )}

      {/* Media Player Modal wrapped in Centralized Stream Recovery Monitor */}
      {playerState.isOpen && playerState.media && (
        playerRecoveryError ? (
          <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-white">Stream Recovery Active</h3>
                <p className="text-xs text-slate-400">
                  The media player encountered a stream interruption and reset to prevent a blank screen.
                </p>
                <p className="text-[11px] font-mono text-amber-300 bg-slate-950 border border-slate-800 rounded-lg p-2 break-words">
                  {playerRecoveryError}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                <button
                  id="stream-recovery-retry-btn"
                  onClick={handleRetryStream}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Retry Stream</span>
                </button>
                <button
                  onClick={() => {
                    setPlayerRecoveryError(null);
                    setPlayerState({ isOpen: false, media: null });
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                >
                  Close Player
                </button>
              </div>
            </div>
          </div>
        ) : (
          <ErrorBoundary
            key={`player-boundary-${playerMountKey}`}
            tabName="Media Player"
            fallback={
              <div className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4">
                <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-xl p-6 text-center space-y-4">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                  <h3 className="text-base font-bold text-white">Player Stream Reset</h3>
                  <p className="text-xs text-slate-400">
                    The playback session was reset after a render error. Click Retry Stream to re-initialize.
                  </p>
                  <div className="flex items-center justify-center gap-2.5">
                    <button
                      onClick={handleRetryStream}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Retry Stream</span>
                    </button>
                    <button
                      onClick={() => setPlayerState({ isOpen: false, media: null })}
                      className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            }
          >
            <Suspense fallback={null}>
              <MediaPlayerModal
                key={`player-${playerState.media.id}-${playerMountKey}`}
                isOpen={playerState.isOpen}
                media={playerState.media}
                initialEpisode={playerState.episode}
                initialTrack={playerState.track}
                onClose={() => {
                  setPlayerRecoveryError(null);
                  setPlayerState({ isOpen: false, media: null });
                }}
                sambaConfig={sambaConfig}
                mediaLibrary={mediaLibrary}
                onSelectMedia={(m) => setPlayerState((prev) => ({ ...prev, media: m }))}
                onNavigateToMountHub={() => {
                  setPlayerState({ isOpen: false, media: null });
                  setActiveTab('samba-mount');
                }}
                onTestConnection={(cfg) => handleTestSambaConnection(cfg)}
                transcodeConfig={transcodeConfig}
              />
            </Suspense>
          </ErrorBoundary>
        )
      )}

      {/* Manual Match Modal (lazy-mounted when open) */}
      {manualMatchState.isOpen && (
        <Suspense fallback={null}>
          <ManualMatchModal
            isOpen={manualMatchState.isOpen}
            onClose={() => setManualMatchState({ isOpen: false, rawPathOrName: '' })}
            rawPathOrName={manualMatchState.rawPathOrName}
            initialMediaType={manualMatchState.mediaType}
            onSaveMatchedMedia={(matched) => {
              upsertMediaItems([matched]);
              showToast(`Saved matched metadata for "${matched.title}".`);
            }}
          />
        </Suspense>
      )}

      {/* Folder Classifier Modal (lazy-mounted when open) */}
      {isClassifierModalOpen && (
        <Suspense fallback={null}>
          <FolderClassifierModal
            isOpen={isClassifierModalOpen}
            onClose={() => setIsClassifierModalOpen(false)}
            folderClassifications={folderClassifications}
            onConfirmImport={(updated, nextSettings) => {
              setClassifierSettings(nextSettings);
              const chosen = updated.filter((c) => c.selectedForImport && c.targetType !== 'ignore');
              if (chosen.length > 0) {
                const items = chosen.map((c) => {
                  const parsed = parseTitleAndYear(c.folderName);
                  return parsedFileToMediaMetadata({
                    id: generateId('folder'),
                    originalFilename: c.sampleFiles[0] || c.folderName,
                    detectedType: c.targetType as MediaType,
                    detectedTitle: parsed.title,
                    detectedYear: parsed.year,
                    cleanFormattedFilename: c.folderName,
                    cleanFolderPath: c.relativePath,
                    status: 'matched',
                  });
                });
                upsertMediaItems(items);
                showToast(`Imported ${items.length} classified folder(s).`);
              }
              setIsClassifierModalOpen(false);
            }}
            settings={classifierSettings}
            onUpdateSettings={setClassifierSettings}
            sambaConfig={sambaConfig}
          />
        </Suspense>
      )}

      {/* API Debugger & Disk Access & Vault Backup Overlays (lazy-mounted when open) */}
      {isApiDebuggerOpen && (
        <Suspense fallback={null}>
          <ApiDebuggerOverlay
            isOpen={isApiDebuggerOpen}
            onClose={() => setIsApiDebuggerOpen(false)}
          />
        </Suspense>
      )}

      {isFullDiskOverlayOpen && (
        <Suspense fallback={null}>
          <FullDiskAccessOverlay
            isOpen={isFullDiskOverlayOpen}
            onClose={() => setIsFullDiskOverlayOpen(false)}
            status={fullDiskStatus}
            onRecheck={async () => {
              const st = await checkFullDiskAccess(true);
              setFullDiskStatus(st);
              return Boolean(st?.hasFullDiskAccess);
            }}
            onOpenSettings={async () => {
              await openMacOSSecurityPrivacy();
            }}
          />
        </Suspense>
      )}

      {isBackupModalOpen && (
        <Suspense fallback={null}>
          <VaultStorageBackupModal
            isOpen={isBackupModalOpen}
            onClose={() => setIsBackupModalOpen(false)}
            sambaTree={sambaTree}
            syncLogs={syncLogs}
            sambaConfig={sambaConfig}
            classifierSettings={classifierSettings}
            mediaExtensionConfig={mediaExtensionConfig}
            mediaLibrary={mediaLibrary}
            storageInfo={storageInfo}
            onRestoreState={(restored) => {
              if (Array.isArray(restored?.mediaLibrary)) {
                dispatchMediaLibrary({ type: 'SET_ALL', items: restored.mediaLibrary });
              }
              if (Array.isArray(restored?.sambaTree)) setSambaTree(restored.sambaTree);
              if (Array.isArray(restored?.customCollections)) setCustomCollections(restored.customCollections);
              if (restored?.sambaConfig) setSambaConfig(restored.sambaConfig);
              showToast('Vault backup restored.');
            }}
            onForceSaveToDisk={persistVaultSnapshot}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* Subtle Toast Banner */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 border border-indigo-500/40 text-slate-100 text-xs font-medium px-4 py-2.5 rounded-lg shadow-xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
