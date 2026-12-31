import React, { Suspense, lazy } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AppTab,
  ClassifierSettings,
  EpisodeMetadata,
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
} from '../../types';
import { ErrorBoundary } from '../ErrorBoundary';
import { isTauriEnvironment, VolumeMountInfo } from '../../utils/tauriBridge';
import { parsedFileToMediaMetadata } from '../../utils/mediaExtractor';

const MediaSearch = lazy(() => import('../MediaSearch').then((m) => ({ default: m.MediaSearch })));
const CollectionsTab = lazy(() => import('../CollectionsTab').then((m) => ({ default: m.CollectionsTab })));
const MusicTab = lazy(() => import('../MusicTab').then((m) => ({ default: m.MusicTab })));
const WatchlistTab = lazy(() => import('../WatchlistTab').then((m) => ({ default: m.WatchlistTab })));
const WatchHistoryTab = lazy(() => import('../WatchHistoryTab').then((m) => ({ default: m.WatchHistoryTab })));
const SqliteVault = lazy(() => import('../SqliteVault').then((m) => ({ default: m.SqliteVault })));
const DeduplicationManagerTab = lazy(() => import('../DeduplicationManagerTab').then((m) => ({ default: m.DeduplicationManagerTab })));
const LibraryStatsTab = lazy(() => import('../LibraryStatsTab').then((m) => ({ default: m.LibraryStatsTab })));
const BatchFilenameCleaner = lazy(() => import('../BatchFilenameCleaner').then((m) => ({ default: m.BatchFilenameCleaner })));
const SambaExplorer = lazy(() => import('../SambaExplorer').then((m) => ({ default: m.SambaExplorer })));
const SambaMountHub = lazy(() => import('../SambaMountHub').then((m) => ({ default: m.SambaMountHub })));
const NfoStudio = lazy(() => import('../NfoStudio').then((m) => ({ default: m.NfoStudio })));
const ConsoleTab = lazy(() => import('../ConsoleTab').then((m) => ({ default: m.ConsoleTab })));
const SettingsTab = lazy(() => import('../SettingsTab').then((m) => ({ default: m.SettingsTab })));
const YouTubeTab = lazy(() => import('../YouTubeTab').then((m) => ({ default: m.YouTubeTab })));

const TabLoadingFallback = (
  <div className="py-16 flex items-center justify-center text-xs text-slate-400 font-medium">
    Loading view...
  </div>
);

interface AppTabRouterProps {
  activeTab: AppTab;
  mediaLibrary: MediaMetadata[];
  sambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  customCollections: MediaCollection[];
  sambaConfig: SambaConfig;
  setSambaConfig: React.Dispatch<React.SetStateAction<SambaConfig>>;
  syncLogs: SyncLog[];
  setSyncLogs: React.Dispatch<React.SetStateAction<SyncLog[]>>;
  classifierSettings: ClassifierSettings;
  setClassifierSettings: React.Dispatch<React.SetStateAction<ClassifierSettings>>;
  mediaExtensionConfig: MediaScanExtensionConfig;
  setMediaExtensionConfig: React.Dispatch<React.SetStateAction<MediaScanExtensionConfig>>;
  scanDepthLimit: number;
  setScanDepthLimit: React.Dispatch<React.SetStateAction<number>>;
  transcodeConfig: TranscodeConfig;
  setTranscodeConfig: React.Dispatch<React.SetStateAction<TranscodeConfig>>;
  serverVersionInfo: any;
  isConnected: boolean;
  isTestingConnection: boolean;
  connectionDetails: any;
  isMountedInFinder: boolean;
  mountedVolumeInfo: VolumeMountInfo | null;
  systemVolumes: string[];
  isSyncing: boolean;
  isQuickSyncing: boolean;
  lastScanSummary: any;
  selectedScanRootPath: string;
  selectedSearchMediaType: 'all' | MediaType | 'collections';
  setSelectedSearchMediaType: (t: 'all' | MediaType | 'collections') => void;
  initialWatchlistIds: string[] | null;
  setWatchlistCount: (n: number) => void;
  nfoTargetMedia: MediaMetadata | null;
  handlePushSingleMedia: (m: MediaMetadata) => void;
  handlePushToSamba: (m: MediaMetadata, customXml?: string) => Promise<void>;
  handleOpenDetails: (m: MediaMetadata) => void;
  handleOpenInNfoStudio: (m: MediaMetadata) => void;
  handlePlayMedia: (m: MediaMetadata, ep?: EpisodeMetadata, track?: TrackMetadata) => void;
  handlePlayMusicTrack: (m: MediaMetadata, track?: TrackMetadata) => void;
  handlePlayMediaDefault: (m: MediaMetadata) => void;
  handleImportFiles: (filesOrPaths: File[] | string[]) => Promise<void>;
  handleTriggerLocalImport: () => void;
  handleScanRootSamba: () => any;
  handleScanSambaVolume: (path?: string) => any;
  handleQuickSync: () => any;
  handleTestSambaConnection: (cfg?: SambaConfig) => any;
  handleOpenManualMatchFromChild: (rawPathOrName?: string, mediaType?: MediaType) => void;
  handleSaveCategorizedMedia: (m: MediaMetadata) => void;
  handleImportMediaBatch: (items: MediaMetadata[]) => void;
  handleOpenApiDebugger: () => void;
  handleOpenClassifier: () => void;
  handleOpenCollectionsTab: () => void;
  handleNavigateToSearchAll: () => void;
  handleNavigateToSearchTab: () => void;
  handleNavigateToVaultTab: () => void;
  handleNavigateToStatsTab: () => void;
  handleOpenHistoryDetails: (mediaId: string) => void;
  handleResumeFromHistory: (historyItem: import('../../types').WatchHistoryItem) => void;
  handleCreateCollection: (col: MediaCollection) => Promise<void>;
  handleUpdateCollection: (col: MediaCollection) => Promise<void>;
  handleDeleteCollection: (id: string) => Promise<void>;
  handleRemoveSingleMediaItem: (id: string) => void;
  removeMediaItemsByIds: (ids: string[]) => void;
  handlePopulateFromSambaTree: () => void;
  handleDismissLastScanSummary: () => void;
  handleClearThumbnailCache: () => Promise<void>;
  handleExportLibraryBackup: () => void;
  handleOpenBackupModal?: () => void;
  queryIndexedSqliteMedia: (mediaType?: string, query?: string) => Promise<MediaMetadata[]>;
  upsertMediaItems: (items: MediaMetadata[]) => void;
  showToast: (msg: string) => void;
}

export const AppTabRouter: React.FC<AppTabRouterProps> = (props) => {
  const { activeTab } = props;
  const prefersReducedMotion = useReducedMotion();

  return (
    <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: 'easeOut' }}
        >
      {activeTab === 'search' && (
        <ErrorBoundary tabName="Search & Metadata">
          <Suspense fallback={TabLoadingFallback}>
            <MediaSearch
              mediaLibrary={props.mediaLibrary}
              sambaTree={props.sambaTree}
              customCollections={props.customCollections}
              onPushToSamba={props.handlePushSingleMedia}
              onOpenDetails={props.handleOpenDetails}
              onOpenInNfoStudio={props.handleOpenInNfoStudio}
              onPlayMedia={props.handlePlayMedia}
              sambaConfig={props.sambaConfig}
              onImportFiles={props.handleImportFiles}
              onTriggerLocalImport={props.handleTriggerLocalImport}
              onSyncFromSamba={props.handleScanRootSamba}
              onOpenManualMatch={props.handleOpenManualMatchFromChild}
              onSaveCategorizedMedia={props.handleSaveCategorizedMedia}
              onImportMediaBatch={props.handleImportMediaBatch}
              isSyncing={props.isSyncing}
              scanRootPath={props.selectedScanRootPath}
              selectedMediaType={props.selectedSearchMediaType}
              onSelectMediaType={props.setSelectedSearchMediaType}
              onOpenApiDebugger={props.handleOpenApiDebugger}
              onOpenClassifierModal={props.handleOpenClassifier}
              onOpenCollectionsTab={props.handleOpenCollectionsTab}
              enableVirtualization={true}
              onIndexedDbSearch={props.queryIndexedSqliteMedia}
              initialWatchlistIds={props.initialWatchlistIds}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'collections' && (
        <ErrorBoundary tabName="Collections">
          <Suspense fallback={TabLoadingFallback}>
            <CollectionsTab
              mediaLibrary={props.mediaLibrary}
              sambaTree={props.sambaTree}
              customCollections={props.customCollections}
              onCreateCollection={props.handleCreateCollection}
              onUpdateCollection={props.handleUpdateCollection}
              onDeleteCollection={props.handleDeleteCollection}
              onPlayMedia={props.handlePlayMedia}
              onOpenDetails={props.handleOpenDetails}
              onPushToSamba={props.handlePushSingleMedia}
              onNavigateToSearch={props.handleNavigateToSearchAll}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'music' && (
        <ErrorBoundary tabName="Music & Audio Vault">
          <Suspense fallback={TabLoadingFallback}>
            <MusicTab
              mediaLibrary={props.mediaLibrary}
              onPlayMedia={props.handlePlayMusicTrack}
              onOpenDetails={props.handleOpenDetails}
              sambaConfig={props.sambaConfig}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'watchlist' && (
        <ErrorBoundary tabName="Watchlist">
          <Suspense fallback={TabLoadingFallback}>
            <WatchlistTab
              onPlayMedia={props.handlePlayMediaDefault}
              onOpenDetails={props.handleOpenDetails}
              onPushToSamba={props.handlePushSingleMedia}
              onNavigateToSearch={props.handleNavigateToSearchTab}
              sambaConfig={props.sambaConfig}
              allMediaLibrary={props.mediaLibrary}
              onOpenInNfoStudio={props.handleOpenInNfoStudio}
              onWatchlistCountChange={props.setWatchlistCount}
              customCollections={props.customCollections}
              onAddItemsToCollection={async (collectionId, items) => {
                const target = props.customCollections.find((c) => c.id === collectionId);
                if (!target) return;
                const nextIds = Array.from(new Set([...target.itemIds, ...items.map((m) => m.id)]));
                await props.handleUpdateCollection({
                  ...target,
                  itemIds: nextIds,
                  updatedAt: new Date().toISOString(),
                });
              }}
              onShowToast={props.showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'history' && (
        <ErrorBoundary tabName="Watch History">
          <Suspense fallback={TabLoadingFallback}>
            <WatchHistoryTab
              onOpenDetails={props.handleOpenHistoryDetails}
              onResumeMedia={props.handleResumeFromHistory}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'sqlite-vault' && (
        <ErrorBoundary tabName="SQLite Vault">
          <Suspense fallback={TabLoadingFallback}>
            <SqliteVault
              onOpenDetails={props.handleOpenDetails}
              onNavigateToStats={props.handleNavigateToStatsTab}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'dedup' && (
        <ErrorBoundary tabName="Deduplication Manager">
          <Suspense fallback={TabLoadingFallback}>
            <DeduplicationManagerTab
              mediaLibrary={props.mediaLibrary}
              customCollections={props.customCollections}
              onRemoveItem={props.handleRemoveSingleMediaItem}
              onUpsertMediaItems={props.upsertMediaItems}
              onUpdateCollection={props.handleUpdateCollection}
              onOpenDetails={props.handleOpenDetails}
              onOpenInNfoStudio={props.handleOpenInNfoStudio}
              showToast={props.showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'stats' && (
        <ErrorBoundary tabName="Library Stats">
          <Suspense fallback={TabLoadingFallback}>
            <LibraryStatsTab
              onNavigateToVault={props.handleNavigateToVaultTab}
              onOpenDetails={props.handleOpenDetails}
              mediaLibrary={props.mediaLibrary}
              onUpdateMedia={props.handleImportMediaBatch}
              showToast={props.showToast}
              sambaTree={props.sambaTree}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'cleaner' && (
        <ErrorBoundary tabName="Batch File Cleaner">
          <Suspense fallback={TabLoadingFallback}>
            <BatchFilenameCleaner
              sambaConfig={props.sambaConfig}
              onBatchPushToSamba={(items: ParsedFileInfo[]) => {
                const metas = items.map(parsedFileToMediaMetadata);
                props.upsertMediaItems(metas);
                props.showToast(`Queued ${items.length} cleaned file(s) for Samba push.`);
              }}
              onAddToLibrary={(items: ParsedFileInfo[]) => {
                const metas = items.map(parsedFileToMediaMetadata);
                props.upsertMediaItems(metas);
                props.showToast(`Added ${metas.length} item(s) to Media Library.`);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'explorer' && (
        <ErrorBoundary tabName="Samba Share Browser">
          <Suspense fallback={TabLoadingFallback}>
            <SambaExplorer
              sambaConfig={props.sambaConfig}
              setSambaConfig={props.setSambaConfig}
              sambaTree={props.sambaTree}
              setSambaTree={props.setSambaTree}
              syncLogs={props.syncLogs}
              setSyncLogs={props.setSyncLogs}
              onOpenDetails={props.handleOpenDetails}
              onOpenInNfoStudio={props.handleOpenInNfoStudio}
              onRefreshSamba={() => props.handleTestSambaConnection()}
              onSyncSamba={props.handleScanSambaVolume}
              onQuickSync={props.handleQuickSync}
              isQuickSyncing={props.isQuickSyncing}
              onOpenClassifierModal={props.handleOpenClassifier}
              onPopulateMediaLibrary={props.handlePopulateFromSambaTree}
              isSyncing={props.isSyncing}
              isMountedInFinder={props.isMountedInFinder}
              mountedVolumeInfo={props.mountedVolumeInfo}
              extensionConfig={props.mediaExtensionConfig}
              onUpdateExtensionConfig={props.setMediaExtensionConfig}
              depthLimit={props.scanDepthLimit}
              onUpdateDepthLimit={props.setScanDepthLimit}
              lastScanSummary={props.lastScanSummary}
              onDismissLastScanSummary={props.handleDismissLastScanSummary}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'samba-mount' && (
        <ErrorBoundary tabName="Cross-Platform Mount">
          <Suspense fallback={TabLoadingFallback}>
            <SambaMountHub
              sambaConfig={props.sambaConfig}
              setSambaConfig={props.setSambaConfig}
              isConnected={props.isConnected}
              onTestConnection={() => props.handleTestSambaConnection()}
              isTesting={props.isTestingConnection}
              connectionDetails={props.connectionDetails}
              isMountedInFinder={props.isMountedInFinder}
              mountedVolumeInfo={props.mountedVolumeInfo}
              systemVolumes={props.systemVolumes}
              isDesktopApp={isTauriEnvironment()}
              onSyncPath={props.handleScanSambaVolume}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'nfo-studio' && (
        <ErrorBoundary tabName="NFO / XML Studio">
          <Suspense fallback={TabLoadingFallback}>
            <NfoStudio
              initialMedia={props.nfoTargetMedia}
              mediaLibrary={props.mediaLibrary}
              sambaConfig={props.sambaConfig}
              onPushNfoToSamba={(media, xml) => props.handlePushToSamba(media, xml)}
              onShowToast={props.showToast}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activeTab === 'console' && (
        <ErrorBoundary tabName="Console Logs">
          <Suspense fallback={TabLoadingFallback}>
            <ConsoleTab
              onRetryFailedFiles={async () => props.handleScanSambaVolume()}
              onTriggerSync={async () => props.handleScanSambaVolume()}
              sambaConfig={props.sambaConfig}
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
              classifierSettings={props.classifierSettings}
              onUpdateClassifierSettings={props.setClassifierSettings}
              sambaConfig={props.sambaConfig}
              onUpdateSambaConfig={props.setSambaConfig}
              onClearThumbnailCache={props.handleClearThumbnailCache}
              onExportLibraryBackup={props.handleExportLibraryBackup}
              onOpenBackupRestore={props.handleOpenBackupModal}
              onManualTriggerSync={props.handleScanRootSamba}
              scanDepthLimit={props.scanDepthLimit}
              onUpdateScanDepthLimit={props.setScanDepthLimit}
              transcodeConfig={props.transcodeConfig}
              onUpdateTranscodeConfig={props.setTranscodeConfig}
              serverVersionInfo={props.serverVersionInfo}
              mediaLibrary={props.mediaLibrary}
              sambaTree={props.sambaTree}
              customCollections={props.customCollections}
              onRemoveMediaItemsByIds={props.removeMediaItemsByIds}
            />
          </Suspense>
        </ErrorBoundary>
      )}
        </motion.div>
      </AnimatePresence>
    </main>
  );
};
