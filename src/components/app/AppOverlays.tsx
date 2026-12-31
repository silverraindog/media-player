import React, { Suspense, lazy } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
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
} from '../../types';
import { ErrorBoundary } from '../ErrorBoundary';
import { FullDiskAccessStatus, checkFullDiskAccess, openMacOSSecurityPrivacy } from '../../utils/permissionsManager';
import { parseTitleAndYear, parsedFileToMediaMetadata } from '../../utils/mediaExtractor';
import { generateId } from '../../utils/idGenerator';
import { AudioMiniPlayerBar, type MiniPlayerState } from '../player/AudioMiniPlayerBar';

const MediaDetailModal = lazy(() => import('../MediaDetailModal').then((m) => ({ default: m.MediaDetailModal })));
const MediaPlayerModal = lazy(() => import('../MediaPlayerModal').then((m) => ({ default: m.MediaPlayerModal })));
const ManualMatchModal = lazy(() => import('../ManualMatchModal').then((m) => ({ default: m.ManualMatchModal })));
const FolderClassifierModal = lazy(() => import('../FolderClassifierModal').then((m) => ({ default: m.FolderClassifierModal })));
const ApiDebuggerOverlay = lazy(() => import('../ApiDebuggerOverlay').then((m) => ({ default: m.ApiDebuggerOverlay })));
const FullDiskAccessOverlay = lazy(() => import('../FullDiskAccessOverlay').then((m) => ({ default: m.FullDiskAccessOverlay })));
const VaultStorageBackupModal = lazy(() => import('../VaultStorageBackupModal').then((m) => ({ default: m.VaultStorageBackupModal })));
const CommandPaletteModal = lazy(() => import('../CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal })));
const AppShortcutsModal = lazy(() => import('./AppShortcutsModal').then((m) => ({ default: m.AppShortcutsModal })));

interface AppOverlaysProps {
  detailModalMedia: MediaMetadata | null;
  setDetailModalMedia: (m: MediaMetadata | null) => void;
  setNfoTargetMedia: (m: MediaMetadata | null) => void;
  setActiveTab: (tab: AppTab) => void;
  handlePushToSamba: (m: MediaMetadata) => void;
  handlePlayMedia: (m: MediaMetadata, ep?: EpisodeMetadata, track?: TrackMetadata) => void;
  upsertMediaItems: (items: MediaMetadata[]) => void;
  mediaLibrary: MediaMetadata[];
  sambaConfig: SambaConfig;
  setSambaConfig: (cfg: SambaConfig) => void;
  playerState: {
    isOpen: boolean;
    media: MediaMetadata | null;
    episode?: EpisodeMetadata;
    track?: TrackMetadata;
    initialSeekSeconds?: number;
  };
  setPlayerState: React.Dispatch<
    React.SetStateAction<{
      isOpen: boolean;
      media: MediaMetadata | null;
      episode?: EpisodeMetadata;
      track?: TrackMetadata;
      initialSeekSeconds?: number;
    }>
  >;
  miniPlayerState: MiniPlayerState | null;
  setMiniPlayerState: React.Dispatch<React.SetStateAction<MiniPlayerState | null>>;
  playerRecoveryError: string | null;
  setPlayerRecoveryError: (err: string | null) => void;
  playerMountKey: number;
  handleRetryStream: () => void;
  handleTestSambaConnection: (cfg?: SambaConfig) => void;
  transcodeConfig: TranscodeConfig;
  manualMatchState: { isOpen: boolean; rawPathOrName: string; mediaType?: MediaType };
  setManualMatchState: (s: { isOpen: boolean; rawPathOrName: string; mediaType?: MediaType }) => void;
  isClassifierModalOpen: boolean;
  setIsClassifierModalOpen: (v: boolean) => void;
  folderClassifications: FolderScanClassification[];
  classifierSettings: ClassifierSettings;
  setClassifierSettings: (s: ClassifierSettings) => void;
  isApiDebuggerOpen: boolean;
  setIsApiDebuggerOpen: (v: boolean) => void;
  isFullDiskOverlayOpen: boolean;
  setIsFullDiskOverlayOpen: (v: boolean) => void;
  fullDiskStatus: FullDiskAccessStatus | null;
  setFullDiskStatus: (s: FullDiskAccessStatus | null) => void;
  isBackupModalOpen: boolean;
  setIsBackupModalOpen: (v: boolean) => void;
  sambaTree: SambaShareNode[];
  setSambaTree: (t: SambaShareNode[]) => void;
  syncLogs: SyncLog[];
  setSyncLogs: (logs: SyncLog[]) => void;
  mediaExtensionConfig: MediaScanExtensionConfig;
  setMediaExtensionConfig: (cfg: MediaScanExtensionConfig) => void;
  storageInfo: any;
  dispatchMediaLibrary: (action: any) => void;
  customCollections: MediaCollection[];
  setCustomCollections: (cols: MediaCollection[]) => void;
  persistVaultSnapshot: () => Promise<void> | void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (v: boolean) => void;
  isShortcutsModalOpen: boolean;
  setIsShortcutsModalOpen: (v: boolean) => void;
  onScanSamba: () => void;
  onQuickSync: () => void;
  onTriggerLocalImport: () => void;
  onOpenManualMatch: () => void;
  onOpenApiDebugger: () => void;
  onExportLibraryBackup: () => void;
  showToast: (msg: string) => void;
  toastMessage: string | null;
}

export const AppOverlays: React.FC<AppOverlaysProps> = ({
  detailModalMedia,
  setDetailModalMedia,
  setNfoTargetMedia,
  setActiveTab,
  handlePushToSamba,
  handlePlayMedia,
  upsertMediaItems,
  mediaLibrary,
  sambaConfig,
  setSambaConfig,
  playerState,
  setPlayerState,
  miniPlayerState,
  setMiniPlayerState,
  playerRecoveryError,
  setPlayerRecoveryError,
  playerMountKey,
  handleRetryStream,
  handleTestSambaConnection,
  transcodeConfig,
  manualMatchState,
  setManualMatchState,
  isClassifierModalOpen,
  setIsClassifierModalOpen,
  folderClassifications,
  classifierSettings,
  setClassifierSettings,
  isApiDebuggerOpen,
  setIsApiDebuggerOpen,
  isFullDiskOverlayOpen,
  setIsFullDiskOverlayOpen,
  fullDiskStatus,
  setFullDiskStatus,
  isBackupModalOpen,
  setIsBackupModalOpen,
  sambaTree,
  setSambaTree,
  syncLogs,
  setSyncLogs,
  mediaExtensionConfig,
  setMediaExtensionConfig,
  storageInfo,
  dispatchMediaLibrary,
  customCollections,
  setCustomCollections,
  persistVaultSnapshot,
  isCommandPaletteOpen,
  setIsCommandPaletteOpen,
  isShortcutsModalOpen,
  setIsShortcutsModalOpen,
  onScanSamba,
  onQuickSync,
  onTriggerLocalImport,
  onOpenManualMatch,
  onOpenApiDebugger,
  onExportLibraryBackup,
  showToast,
  toastMessage,
}) => {
  return (
    <>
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
                initialSeekSeconds={playerState.initialSeekSeconds}
                onMinimizeToMiniPlayer={(payload) => {
                  setPlayerState({ isOpen: false, media: null });
                  setMiniPlayerState({
                    media: payload.media,
                    track: payload.track,
                    initialTimeSeconds: payload.currentSeconds,
                    sleepTimerMinutes: payload.sleepTimerMinutes,
                    sleepRemainingSeconds: payload.sleepRemainingSeconds,
                  });
                }}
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
            customCollections={customCollections}
            storageInfo={storageInfo}
            onRestoreState={(restored) => {
              if (Array.isArray(restored?.mediaLibrary)) {
                dispatchMediaLibrary({ type: 'SET_ALL', items: restored.mediaLibrary });
              }
              if (Array.isArray(restored?.sambaTree)) setSambaTree(restored.sambaTree);
              if (Array.isArray(restored?.customCollections)) setCustomCollections(restored.customCollections);
              if (Array.isArray(restored?.syncLogs)) setSyncLogs(restored.syncLogs);
              if (restored?.sambaConfig) setSambaConfig(restored.sambaConfig);
              if (restored?.classifierSettings) setClassifierSettings(restored.classifierSettings);
              if (restored?.mediaExtensionConfig) setMediaExtensionConfig(restored.mediaExtensionConfig);
            }}
            onForceSaveToDisk={async () => {
              await persistVaultSnapshot();
            }}
            showToast={showToast}
          />
        </Suspense>
      )}

      {isCommandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            isOpen={isCommandPaletteOpen}
            onClose={() => setIsCommandPaletteOpen(false)}
            mediaLibrary={mediaLibrary}
            customCollections={customCollections}
            onNavigateTab={setActiveTab}
            onPlayMedia={(m) => handlePlayMedia(m)}
            onPlayTrack={(album, track) => handlePlayMedia(album, undefined, track)}
            onOpenCollection={() => setActiveTab('collections')}
            onOpenDetails={(m) => setDetailModalMedia(m)}
            onOpenInNfoStudio={(m) => {
              setNfoTargetMedia(m);
              setActiveTab('nfo-studio');
            }}
            onScanSamba={onScanSamba}
            onQuickSync={onQuickSync}
            onTriggerLocalImport={onTriggerLocalImport}
            onOpenManualMatch={onOpenManualMatch}
            onOpenApiDebugger={onOpenApiDebugger}
            onExportLibraryBackup={onExportLibraryBackup}
            showToast={showToast}
          />
        </Suspense>
      )}

      {isShortcutsModalOpen && (
        <Suspense fallback={null}>
          <AppShortcutsModal
            isOpen={isShortcutsModalOpen}
            onClose={() => setIsShortcutsModalOpen(false)}
          />
        </Suspense>
      )}

      {!playerState.isOpen && miniPlayerState && (
        <AudioMiniPlayerBar
          miniPlayer={miniPlayerState}
          sambaConfig={sambaConfig}
          onTrackChange={(track) =>
            setMiniPlayerState((prev) =>
              prev ? { ...prev, track, initialTimeSeconds: 0 } : prev
            )
          }
          onExpand={(media, track, currentSeconds) => {
            setMiniPlayerState(null);
            setPlayerState({
              isOpen: true,
              media,
              track,
              initialSeekSeconds: currentSeconds,
            });
          }}
          onClose={() => setMiniPlayerState(null)}
        />
      )}

      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 border border-indigo-500/40 text-slate-100 text-xs font-medium px-4 py-2.5 rounded-lg shadow-xl">
          {toastMessage}
        </div>
      )}
    </>
  );
};
