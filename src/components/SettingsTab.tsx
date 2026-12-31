import React, { useState, useEffect } from 'react';
import {
  Settings,
  Zap,
  Sparkles,
  Database,
  RefreshCw,
  ShieldCheck,
  ExternalLink,
  Activity,
} from 'lucide-react';
import {
  SyncScheduleConfig,
  ClassifierSettings,
  SambaConfig,
  TranscodeConfig,
  TranscodePreset,
  MediaMetadata,
  SambaShareNode,
  MediaCollection,
} from '../types';
import { APP_VERSION } from '../version';
import { syncScheduler } from '../utils/syncScheduler';
import { PermissionDiagnostics } from './PermissionDiagnostics';
import { PermissionHelpModal } from './PermissionHelpModal';
import { logger } from '../utils/loggerService';
import { permissionsManager, FullDiskAccessStatus } from '../utils/permissionsManager';
import { sqliteBatchWriter } from '../services/sqliteBatchWriter';
import { localDbFallback } from '../utils/localDatabaseFallback';
import { FfmpegHardwareDiagnosticsCard } from './FfmpegHardwareDiagnosticsCard';
import { HwAccelSettingsCard } from './HwAccelSettingsCard';
import { PresetManager } from './PresetManager';
import { NetworkConnectionDiagnosticsCard } from './NetworkConnectionDiagnosticsCard';
import { FfmpegTranscodeLogsCard } from './FfmpegTranscodeLogsCard';
import { SyncScheduleSection } from './settings/SyncScheduleSection';
import { LibraryIntegritySection } from './settings/LibraryIntegritySection';
import { ReleaseTrackerSection } from './settings/ReleaseTrackerSection';
import { SettingsSambaStorageSection } from './settings/SettingsSambaStorageSection';
import { SettingsVaultToolsGrid } from './settings/SettingsVaultToolsGrid';

interface SettingsTabProps {
  classifierSettings: ClassifierSettings;
  onUpdateClassifierSettings: (settings: ClassifierSettings) => void;
  sambaConfig: SambaConfig;
  onUpdateSambaConfig?: (config: SambaConfig | ((prev: SambaConfig) => SambaConfig)) => void;
  onClearThumbnailCache: () => void;
  onExportLibraryBackup: () => void;
  onOpenBackupRestore?: () => void;
  onManualTriggerSync?: () => Promise<void>;
  scanDepthLimit?: number;
  onUpdateScanDepthLimit?: (depth: number) => void;
  transcodeConfig: TranscodeConfig;
  onUpdateTranscodeConfig: (config: TranscodeConfig) => void;
  serverVersionInfo?: Record<string, unknown>;
  mediaLibrary?: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  customCollections?: MediaCollection[];
  onRemoveMediaItemsByIds?: (ids: string[]) => void;
}

interface IndexedDbWithDatabases {
  databases?: () => Promise<Array<{ name?: string }>>;
}

interface TauriCarrier {
  __TAURI__?: unknown;
}

export function validateTranscodePreset(preset: unknown): preset is TranscodePreset {
  if (!preset || typeof preset !== 'object') return false;
  const candidate = preset as Record<string, unknown>;
  const hasId = typeof candidate.id === 'string' && candidate.id.trim().length > 0;
  const hasName = typeof candidate.name === 'string' && candidate.name.trim().length > 0;
  const hasResolution = typeof candidate.resolution === 'string' && candidate.resolution.length > 0;
  return hasId && hasName && hasResolution;
}

export const SettingsTab: React.FC<SettingsTabProps> = React.memo(({
  classifierSettings,
  onUpdateClassifierSettings,
  sambaConfig,
  onUpdateSambaConfig,
  onClearThumbnailCache,
  onExportLibraryBackup,
  onOpenBackupRestore,
  onManualTriggerSync,
  scanDepthLimit = 30,
  onUpdateScanDepthLimit,
  transcodeConfig,
  onUpdateTranscodeConfig,
  serverVersionInfo,
  mediaLibrary = [],
  sambaTree = [],
  customCollections = [],
  onRemoveMediaItemsByIds,
}) => {
  const safeTranscodeConfig: TranscodeConfig = React.useMemo(() => {
    if (!transcodeConfig || typeof transcodeConfig !== 'object') {
      return {
        codec: 'h264',
        resolution: '1080p',
        maxCacheSizeGb: 50,
        hwAccel: { enabled: true, nvenc: false, videotoolbox: false, vaapi: false },
        presets: [],
      };
    }
    const rawPresets = Array.isArray(transcodeConfig.presets) ? transcodeConfig.presets : [];
    const validPresets = rawPresets.filter(validateTranscodePreset);

    return {
      ...transcodeConfig,
      codec: transcodeConfig.codec || 'h264',
      resolution: transcodeConfig.resolution || '1080p',
      maxCacheSizeGb: transcodeConfig.maxCacheSizeGb ?? 50,
      hwAccel: {
        enabled: true,
        nvenc: false,
        videotoolbox: false,
        vaapi: false,
        ...(transcodeConfig.hwAccel || {}),
      },
      presets: validPresets,
    };
  }, [transcodeConfig]);

  const [scheduleConfig, setScheduleConfig] = useState<SyncScheduleConfig>(() => syncScheduler.getConfig());
  const [isSyncRunning, setIsSyncRunning] = useState(false);
  const [mountMappingsCount, setMountMappingsCount] = useState<number>(0);
  const [clearedMappingsToast, setClearedMappingsToast] = useState(false);

  // SQLite Database Reset State
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const handleDatabaseReset = async () => {
    if (confirmDeleteText !== 'DELETE') return;
    setIsResetting(true);
    logger.info('User initiated global SQLite database reset with typed confirmation.', 'Database');
    try {
      // 1. Clear frontend SQLite batch writer queue & in-memory cache
      sqliteBatchWriter.clear();

      // 2. Clear frontend fallback database cache
      localDbFallback.clearAll();

      // 3. Clear all browser localStorage keys associated with media, trees, and vault states
      if (typeof window !== 'undefined' && window.localStorage) {
        const keysToRemove = [
          'sambavault_media_library_v2',
          'sambavault_persistent_vault_state',
          'samba_vault_tree',
          'samba_vault_last_scan_summary',
          'samba_vault_last_scan_errors',
          'media_vault_watchlist_cache',
          'sambavault_sqlite_persistent_cache',
          'sambavault_saved_state',
          'samba_vault_mount_mappings',
          'samba_path_debug_logs',
        ];
        keysToRemove.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch (err) {
            console.warn('[SettingsTab] Failed removing localStorage key:', k, err);
          }
        });
      }

      // 4. Clear all IndexedDB databases across the app
      if (typeof window !== 'undefined' && window.indexedDB) {
        try {
          const idb = window.indexedDB as unknown as IndexedDbWithDatabases;
          if (typeof idb.databases === 'function') {
            const dbs = await idb.databases();
            if (Array.isArray(dbs)) {
              dbs.forEach((db) => {
                if (db.name) {
                  try {
                    window.indexedDB.deleteDatabase(db.name);
                  } catch (dbErr) {
                    console.warn('[SettingsTab] Failed deleting IndexedDB:', db.name, dbErr);
                  }
                }
              });
            }
          } else {
            ['sambavault_db', 'media_vault_db', 'sqljs', 'sqlite3', 'media_vault_cache'].forEach((dbName) => {
              try {
                window.indexedDB.deleteDatabase(dbName);
              } catch (dbErr) {
                console.warn('[SettingsTab] Failed deleting IndexedDB:', dbName, dbErr);
              }
            });
          }
        } catch (idbErr) {
          console.warn('[SettingsTab] IndexedDB enumeration/cleanup failed:', idbErr);
        }
      }

      // 5. Send backend reset command (both Tauri native IPC and Node/Express server DELETE endpoint)
      const isTauri = typeof window !== 'undefined' && '__TAURI_IPC__' in window;
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/tauri');
          await invoke('reset_database');
          await invoke('save_vault_state', { stateJson: JSON.stringify({ mediaLibrary: [], sambaTree: [] }) }).catch((saveErr) => {
            console.warn('[SettingsTab] Failed clearing Tauri vault state after reset:', saveErr);
          });
        } catch (e) {
          console.warn('Tauri reset invoke error:', e);
        }
      }

      // Call dedicated DELETE endpoint on Express backend
      try {
        const response = await fetch('/api/db/reset', {
          method: 'DELETE',
        });
        if (!response.ok && !isTauri) {
          // Fallback to POST if DELETE not supported
          const fallbackRes = await fetch('/api/db/reset', { method: 'POST' });
          if (!fallbackRes.ok && !isTauri) {
            throw new Error('Server API failed to reset database.');
          }
        }
      } catch (err) {
        if (!isTauri) throw err;
      }

      logger.info('Database reset completed successfully. Reloading state...', 'Database');
      setIsConfirmingReset(false);
      setConfirmDeleteText('');
      
      // Reload app state to clean up local React memory/UI
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      console.error('Failed to reset database:', e);
      logger.error(`Database reset failed: ${message}`, 'Database');
      setIsConfirmingReset(false);
    } finally {
      setIsResetting(false);
    }
  };

  // macOS Full Disk Access State
  const [fdaStatus, setFdaStatus] = useState<FullDiskAccessStatus | null>(() => permissionsManager.getCachedStatus());
  const [isCheckingFda, setIsCheckingFda] = useState(false);
  const [isOpeningSettings, setIsOpeningSettings] = useState(false);
  const [fdaActionMessage, setFdaActionMessage] = useState<string | null>(null);
  const [fdaToast, setFdaToast] = useState<{ type: 'success' | 'error' | 'warning' | 'info'; message: string } | null>(null);
  const [isPollingFda, setIsPollingFda] = useState(false);
  const [copiedSettingsPath, setCopiedSettingsPath] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);

  const fdaPollIntervalRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    permissionsManager.checkFullDiskAccess().then(setFdaStatus);
    const unsub = permissionsManager.subscribe(setFdaStatus);
    return () => {
      unsub();
      if (fdaPollIntervalRef.current) {
        clearInterval(fdaPollIntervalRef.current);
        fdaPollIntervalRef.current = null;
      }
    };
  }, []);

  const handleRequestFullDiskAccess = async () => {
    setIsOpeningSettings(true);
    setIsPollingFda(true);
    setFdaActionMessage(null);
    setFdaToast({
      type: 'info',
      message: 'Requesting macOS Full Disk Access permission & registering app in System Settings...',
    });

    try {
      const res = await permissionsManager.requestAndRegisterFullDiskAccess();
      if (!res.success) {
        setFdaToast({
          type: 'error',
          message: `Permission request failed: ${res.message}`,
        });
        setFdaActionMessage(res.message);
        setIsPollingFda(false);
      } else {
        setFdaActionMessage(res.message);
        setFdaToast({
          type: 'info',
          message: 'Opened macOS System Settings > Full Disk Access. Toggle switch to ON for SambaVault. Live verifying access...',
        });

        // Live polling every 1s for 15s to detect when user flips toggle in System Settings
        if (fdaPollIntervalRef.current) {
          clearInterval(fdaPollIntervalRef.current);
        }
        let pollCount = 0;
        fdaPollIntervalRef.current = setInterval(async () => {
          if (typeof document !== 'undefined' && document.hidden) return;
          pollCount++;
          const status = await permissionsManager.checkFullDiskAccess(true);
          setFdaStatus(status);
          if (status.hasFullDiskAccess) {
            if (fdaPollIntervalRef.current) {
              clearInterval(fdaPollIntervalRef.current);
              fdaPollIntervalRef.current = null;
            }
            setIsPollingFda(false);
            setFdaToast({
              type: 'success',
              message: '✓ Full Disk Access successfully allowed and verified!',
            });
            setFdaActionMessage('✓ Full Disk Access successfully allowed and verified!');
          } else if (pollCount >= 15) {
            if (fdaPollIntervalRef.current) {
              clearInterval(fdaPollIntervalRef.current);
              fdaPollIntervalRef.current = null;
            }
            setIsPollingFda(false);
            setFdaToast({
              type: 'warning',
              message: 'Permission is still pending. Ensure the toggle switch for SambaVault is set to ON in System Settings.',
            });
          }
        }, 1000);
      }
    } catch (e: unknown) {
      const errorMsg = `Permission request error: ${e instanceof Error ? e.message : String(e)}`;
      setFdaToast({
        type: 'error',
        message: errorMsg,
      });
      setFdaActionMessage(errorMsg);
      setIsPollingFda(false);
    } finally {
      setIsOpeningSettings(false);
    }
  };

  const handleOpenSecuritySettings = handleRequestFullDiskAccess;

  const handleVerifyFdaPermission = async () => {
    setIsCheckingFda(true);
    setFdaActionMessage(null);
    setFdaToast(null);
    try {
      const status = await permissionsManager.checkFullDiskAccess(true);
      setFdaStatus(status);
      if (status.hasFullDiskAccess) {
        setFdaToast({
          type: 'success',
          message: '✓ Full Disk Access successfully verified!',
        });
        setFdaActionMessage('✓ Full Disk Access successfully verified!');
      } else {
        setFdaToast({
          type: 'warning',
          message: '⚠️ Full Disk Access is still pending. Ensure SambaVault is enabled in System Settings > Privacy & Security > Full Disk Access.',
        });
        setFdaActionMessage('⚠️ Full Disk Access is still pending. Ensure SambaVault is enabled in System Settings > Privacy & Security > Full Disk Access.');
      }
    } catch (e: unknown) {
      const errorMsg = `Permission verification error: ${e instanceof Error ? e.message : String(e)}`;
      setFdaToast({
        type: 'error',
        message: errorMsg,
      });
      setFdaActionMessage(errorMsg);
    } finally {
      setIsCheckingFda(false);
      setTimeout(() => setFdaActionMessage(null), 6000);
    }
  };

  const handleCopySettingsPath = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSettingsPath(true);
    setTimeout(() => setCopiedSettingsPath(false), 2500);
  };

  // Load mount mappings count
  useEffect(() => {
    try {
      const saved = localStorage.getItem('samba_vault_mount_mappings');
      if (saved) {
        const parsed = JSON.parse(saved);
        setMountMappingsCount(Object.keys(parsed).length);
      }
    } catch {
      setMountMappingsCount(0);
    }
  }, []);

  const handleTriggerSyncNow = async () => {
    setIsSyncRunning(true);
    try {
      if (onManualTriggerSync) {
        await onManualTriggerSync();
      } else {
        await syncScheduler.triggerSyncNow('manual_button');
      }
      setScheduleConfig(syncScheduler.getConfig());
    } catch (err: unknown) {
      console.error('Trigger sync failed:', err);
    } finally {
      setIsSyncRunning(false);
    }
  };

  const handleClearMountMappings = () => {
    localStorage.removeItem('samba_vault_mount_mappings');
    setMountMappingsCount(0);
    setClearedMappingsToast(true);
    logger.info('Cleared persistent samba_vault_mount_mappings local storage table.', 'Mount');
    setTimeout(() => setClearedMappingsToast(false), 2500);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-300">
      {/* Top Banner Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
            <Settings className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-xl font-bold text-white tracking-tight">SambaVault Settings & Schedule</h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 font-semibold">
                v{APP_VERSION} Config
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Configure background sync cron schedules, AI classifier rules, storage options, and system diagnostics.
            </p>
          </div>
        </div>

        <button
          onClick={handleTriggerSyncNow}
          disabled={isSyncRunning}
          className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold rounded-xl shadow-lg transition cursor-pointer flex items-center gap-2 active:scale-95 disabled:opacity-50"
        >
          <Zap className={`w-4 h-4 text-amber-300 fill-amber-300 ${isSyncRunning ? 'animate-spin' : ''}`} />
          <span>{isSyncRunning ? 'Syncing Samba Storage...' : 'Sync Samba Now'}</span>
        </button>
      </div>

      {/* SECTION 0: BASIC macOS PERMISSIONS STATUS INDICATOR */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3.5">
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-white">System Permissions: Ready</h4>
              <span className="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-600/40 text-[10px] font-bold">
                ACTIVE
              </span>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl">
              SambaVault accesses mounted shares under <code className="text-cyan-300 font-mono">/Volumes</code>. If you experience folder access issues on macOS, manually visit System Settings &gt; Privacy &amp; Security &gt; Full Disk Access to grant permissions.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <PermissionDiagnostics />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={async () => {
                try {
                  let resText = '';
                  const carrier =
                    typeof window !== 'undefined' ? (window as unknown as TauriCarrier) : null;
                  if (carrier?.__TAURI__) {
                    const { invoke } = await import('@tauri-apps/api/tauri');
                    resText = await invoke<string>('diagnostic_check_full_disk_access');
                  } else {
                    resText = 'Web Environment: Local permissions ready.';
                  }
                  setFdaToast({
                    type: 'success',
                    message: resText,
                  });
                } catch (e: unknown) {
                  const errMsg = e instanceof Error ? e.message : String(e);
                  console.error('FDA Diagnostic error:', errMsg);
                  setFdaToast({
                    type: 'error',
                    message: `FDA Diagnostic check failed: ${errMsg}`,
                  });
                  setIsHelpModalOpen(true);
                }
              }}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow shrink-0"
            >
              <Activity className="w-3.5 h-3.5 text-indigo-400" />
              <span>Run FDA Diagnostic</span>
            </button>
            <PermissionHelpModal
              isOpen={isHelpModalOpen}
              onClose={() => setIsHelpModalOpen(false)}
              diagnosticError={fdaToast?.type === 'error' ? fdaToast.message : undefined}
            />
            <button
              type="button"
              onClick={handleOpenSecuritySettings}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
              <span>Open System Settings</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: BACKGROUND SYNC SCHEDULE (CRON) */}
      <SyncScheduleSection
        scheduleConfig={scheduleConfig}
        onScheduleConfigChange={setScheduleConfig}
      />

      {/* SECTION 2: AI & FOLDER CLASSIFIER RULES */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
          <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Folder Classifier & Regex Automation</h3>
            <p className="text-xs text-slate-400">
              Configure confidence thresholds and regex categorization rules for ambiguous network folders.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Transcoding Settings */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
            <h4 className="text-xs font-bold text-white flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              Transcode Service
            </h4>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-[10px] uppercase font-bold text-slate-500">Output Codec</label>
                <select
                  value={transcodeConfig?.codec || 'h264'}
                  onChange={(e) =>
                    onUpdateTranscodeConfig({
                      ...transcodeConfig,
                      codec: e.target.value as TranscodeConfig['codec'],
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-xs text-white"
                >
                  <option value="h264">H.264 (Compatible)</option>
                  <option value="hevc">HEVC (Efficient)</option>
                  <option value="av1">AV1 (Next-Gen)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase font-bold text-slate-500">Target Resolution</label>
                <select
                  value={transcodeConfig?.resolution || '1080p'}
                  onChange={(e) =>
                    onUpdateTranscodeConfig({
                      ...transcodeConfig,
                      resolution: e.target.value as TranscodeConfig['resolution'],
                    })
                  }
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-xs text-white"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                  <option value="4k">4K</option>
                  <option value="original">Match Original</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] uppercase font-bold text-slate-500">Max Cache Size (GB)</label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={transcodeConfig?.maxCacheSizeGb ?? 50}
                  onChange={(e) => onUpdateTranscodeConfig({ ...transcodeConfig, maxCacheSizeGb: parseInt(e.target.value) || 1 })}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-xs text-white"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const { purgeTranscodeCache } = await import('../utils/tauriBridge');
                    await purgeTranscodeCache(transcodeConfig?.maxCacheSizeGb || 50);
                    logger.info(`Purged transcode cache to limit of ${transcodeConfig?.maxCacheSizeGb || 50}GB`, 'Transcode');
                  } catch (e) {
                    console.error('Failed to purge cache:', e);
                  }
                }}
                className="w-full py-1.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3 h-3 text-indigo-400" />
                <span>Purge Transcode Cache Now</span>
              </button>
              <HwAccelSettingsCard 
                transcodeConfig={safeTranscodeConfig}
                onUpdateTranscodeConfig={onUpdateTranscodeConfig}
              />
              <PresetManager 
                transcodeConfig={safeTranscodeConfig}
                onUpdateTranscodeConfig={onUpdateTranscodeConfig}
              />
            </div>
          </div>

          {/* Confidence Slider */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Confidence Threshold:</span>
              <span className="text-xs font-mono font-bold text-indigo-400">
                {Math.round((classifierSettings.confidenceThreshold || 0.85) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.5"
              max="0.99"
              step="0.05"
              value={classifierSettings.confidenceThreshold || 0.85}
              onChange={(e) =>
                onUpdateClassifierSettings({
                  ...classifierSettings,
                  confidenceThreshold: parseFloat(e.target.value),
                })
              }
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <p className="text-[11px] text-slate-400">
              Folders with regex/heuristic confidence higher than this threshold will be categorized automatically.
            </p>
          </div>

          {/* Auto-Import Toggle */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-200 block">Auto-Import Confident Folders</span>
              <p className="text-[11px] text-slate-400">
                Skip review modal for high-confidence matches during syncs.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={classifierSettings.autoImportConfident ?? true}
                onChange={(e) =>
                  onUpdateClassifierSettings({
                    ...classifierSettings,
                    autoImportConfident: e.target.checked,
                  })
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-purple-600"></div>
            </label>
          </div>
        </div>
      </div>

      <SettingsSambaStorageSection
        scanDepthLimit={scanDepthLimit}
        onUpdateScanDepthLimit={onUpdateScanDepthLimit}
        sambaConfig={sambaConfig}
        onUpdateSambaConfig={onUpdateSambaConfig}
      />

      {/* SECTION 4: STORAGE, BACKUP & SYSTEM DIAGNOSTICS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Storage, Mount Mappings & Backup Tools</h3>
            <p className="text-xs text-slate-400">
              Manage local cache, reset persistent system mount point mappings, and export full library state backups.
            </p>
          </div>
        </div>

        <SettingsVaultToolsGrid
          mountMappingsCount={mountMappingsCount}
          clearedMappingsToast={clearedMappingsToast}
          onClearMountMappings={handleClearMountMappings}
          onClearThumbnailCache={onClearThumbnailCache}
          onExportLibraryBackup={onExportLibraryBackup}
          onOpenBackupRestore={onOpenBackupRestore}
          isConfirmingReset={isConfirmingReset}
          confirmDeleteText={confirmDeleteText}
          isResetting={isResetting}
          onStartConfirmReset={() => { setIsConfirmingReset(true); setConfirmDeleteText(''); }}
          onChangeConfirmDeleteText={setConfirmDeleteText}
          onCancelConfirmReset={() => { setIsConfirmingReset(false); setConfirmDeleteText(''); }}
          onConfirmDatabaseReset={handleDatabaseReset}
        />

        {/* Library & SQLite Vault Integrity Check Panel */}
        <LibraryIntegritySection
          sambaConfig={sambaConfig}
          mediaLibrary={mediaLibrary}
          sambaTree={sambaTree}
          customCollections={customCollections}
          onRemoveMediaItemsByIds={onRemoveMediaItemsByIds}
        />
      </div>

      {/* SECTION 4.5: HARDWARE & FFPEG SYSTEM DIAGNOSTICS */}
      <FfmpegHardwareDiagnosticsCard />

      {/* SECTION 4.6: NETWORK CONNECTION DIAGNOSTICS */}
      <NetworkConnectionDiagnosticsCard
        sambaConfig={sambaConfig}
        onUpdateSambaConfig={onUpdateSambaConfig}
      />

      {/* SECTION 4.7: FFPEG TRANSCODE & STREAM LOGS */}
      <FfmpegTranscodeLogsCard />

      {/* SECTION 5: RELEASE VERSION TRACKER & BUILD INCREMENTS */}
      <ReleaseTrackerSection serverVersionInfo={serverVersionInfo} />
    </div>
  );
});

