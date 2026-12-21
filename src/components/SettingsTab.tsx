import React, { useState, useEffect } from 'react';
import {
  Settings,
  Clock,
  Calendar,
  Zap,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  FolderSync,
  Sliders,
  Sparkles,
  Database,
  Trash2,
  Download,
  HardDrive,
  Info,
  Check,
  Play,
  Bell,
  RefreshCw,
  Tag,
  GitBranch,
  Copy,
  History,
  Milestone,
  ShieldCheck,
  ArrowRight,
  ExternalLink,
  Activity,
  Terminal,
  Wifi,
  FolderOpen,
  FileWarning,
  Search,
  Unlink,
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

interface SettingsTabProps {
  classifierSettings: ClassifierSettings;
  onUpdateClassifierSettings: (settings: ClassifierSettings) => void;
  sambaConfig: SambaConfig;
  onUpdateSambaConfig?: (config: SambaConfig | ((prev: SambaConfig) => SambaConfig)) => void;
  onClearThumbnailCache: () => void;
  onExportLibraryBackup: () => void;
  onManualTriggerSync?: () => Promise<void>;
  scanDepthLimit?: number;
  onUpdateScanDepthLimit?: (depth: number) => void;
  transcodeConfig: TranscodeConfig;
  onUpdateTranscodeConfig: (config: TranscodeConfig) => void;
  serverVersionInfo?: any;
  mediaLibrary?: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  customCollections?: MediaCollection[];
  onRemoveMediaItemsByIds?: (ids: string[]) => void;
}

export function validateTranscodePreset(preset: any): preset is TranscodePreset {
  if (!preset || typeof preset !== 'object') return false;
  const hasId = typeof preset.id === 'string' && preset.id.trim().length > 0;
  const hasName = typeof preset.name === 'string' && preset.name.trim().length > 0;
  const hasResolution = typeof preset.resolution === 'string' && preset.resolution.length > 0;
  return hasId && hasName && hasResolution;
}

export const SettingsTab: React.FC<SettingsTabProps> = React.memo(({
  classifierSettings,
  onUpdateClassifierSettings,
  sambaConfig,
  onUpdateSambaConfig,
  onClearThumbnailCache,
  onExportLibraryBackup,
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
          if ((window.indexedDB as any).databases) {
            const dbs = await (window.indexedDB as any).databases();
            if (Array.isArray(dbs)) {
              dbs.forEach((db: any) => {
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
    } catch (e: any) {
      console.error('Failed to reset database:', e);
      logger.error(`Database reset failed: ${e?.message || e}`, 'Database');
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
    } catch (e: any) {
      const errorMsg = `Permission request error: ${e?.message || e}`;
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
    } catch (e: any) {
      const errorMsg = `Permission verification error: ${e?.message || e}`;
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
    } catch (err: any) {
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
                  if (typeof window !== 'undefined' && (window as any).__TAURI__) {
                    // @ts-ignore
                    const { invoke } = await import('@tauri-apps/api/tauri');
                    resText = await invoke('diagnostic_check_full_disk_access');
                  } else {
                    resText = 'Web Environment: Local permissions ready.';
                  }
                  setFdaToast({
                    type: 'success',
                    message: resText,
                  });
                } catch (e: any) {
                  const errMsg = e?.message || String(e);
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
                  onChange={(e) => onUpdateTranscodeConfig({ ...transcodeConfig, codec: e.target.value as any })}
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
                  onChange={(e) => onUpdateTranscodeConfig({ ...transcodeConfig, resolution: e.target.value as any })}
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

      {/* SECTION: SCAN DEPTH & RECURSION LIMIT */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
          <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Scan Depth & Recursion Limit</h3>
            <p className="text-xs text-slate-400">
              Control the maximum recursive depth when traversing Samba network shares or mount volume folders.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">Maximum Recursion Depth:</span>
            <span className="text-xs font-mono font-bold text-blue-400 px-2 py-0.5 rounded bg-blue-950 border border-blue-800/40">
              {scanDepthLimit} Levels
            </span>
          </div>
          <input
            type="range"
            min="5"
            max="50"
            step="1"
            value={scanDepthLimit}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (onUpdateScanDepthLimit) {
                onUpdateScanDepthLimit(val);
              }
            }}
            className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
          />
          <div className="flex justify-between text-[10px] text-slate-400 font-mono">
            <span>Shallow (5)</span>
            <span>Standard (30)</span>
            <span>Deep (50)</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Higher depth limits allow deep subfolders (e.g. multi-season TV series and nested franchise structures) to be fully traversed during volume scans.
          </p>
        </div>
      </div>

      {/* SECTION 3: SAMBA PROTOCOL & DIRECT HOST PATH CONFIGURATION */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 flex-wrap gap-2">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Samba & Storage Mode Toggle</h3>
              <p className="text-xs text-slate-400">
                Toggle between Network Samba (SMB protocol over TCP 445/139) and Direct Host Path storage mode.
              </p>
            </div>
          </div>

          {/* Toggle Switch */}
          {onUpdateSambaConfig && (
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-700/80 shadow-inner">
              <span className="text-slate-400 px-2 flex items-center gap-1.5 text-xs font-mono font-medium">
                <Wifi className={`w-3.5 h-3.5 ${sambaConfig.enabled !== false ? 'text-cyan-400' : 'text-slate-500'}`} />
                <span>Samba:</span>
              </span>
              <button
                type="button"
                id="settings-samba-toggle-on"
                onClick={() => onUpdateSambaConfig((prev) => ({ ...prev, enabled: true }))}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  sambaConfig.enabled !== false
                    ? 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Enable Network Samba SMB Protocol"
              >
                ON (SMB)
              </button>
              <button
                type="button"
                id="settings-samba-toggle-off"
                onClick={() => onUpdateSambaConfig((prev) => ({
                  ...prev,
                  enabled: false,
                  hostPath: prev.hostPath || prev.mountPath || '/Volumes/media',
                  mountPath: prev.hostPath || prev.mountPath || '/Volumes/media'
                }))}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  sambaConfig.enabled === false
                    ? 'bg-amber-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Disable Samba: Use Direct Local Host Path"
              >
                OFF (Host Path)
              </button>
            </div>
          )}
        </div>

        {/* Dynamic Mode Details & Host Path Input */}
        {sambaConfig.enabled === false ? (
          <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-3 font-mono">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <FolderOpen className="w-4 h-4 text-amber-400" />
                <span>Direct Host Path Storage Mode Active (/Volumes/media)</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-900/80 text-amber-200 border border-amber-500/40 font-bold">
                SAMBA OFF
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed font-sans">
              Network SMB connections are disabled. The application reads and indexes media directly from the local host filesystem path below.
            </p>

            <div className="space-y-2 pt-1">
              <label className="block text-xs font-medium text-slate-300">
                Host Path Directory:
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  id="settings-host-path-input"
                  value={sambaConfig.hostPath || sambaConfig.mountPath || '/Volumes/media'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (onUpdateSambaConfig) {
                      onUpdateSambaConfig((prev) => ({
                        ...prev,
                        hostPath: val,
                        mountPath: val,
                      }));
                    }
                  }}
                  placeholder="/Volumes/media"
                  className="flex-1 bg-slate-950 border border-amber-500/50 focus:border-amber-400 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 font-mono"
                />
              </div>

              {/* Quick Presets */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                <span className="text-[10px] text-slate-400">Presets:</span>
                {[
                  { label: 'macOS (/Volumes/media)', path: '/Volumes/media' },
                  { label: 'Linux (/mnt/media)', path: '/mnt/media' },
                  { label: 'Root (/media)', path: '/media' },
                  { label: 'Windows (D:\\media)', path: 'D:\\media' },
                ].map((preset) => (
                  <button
                    key={preset.path}
                    type="button"
                    onClick={() => {
                      if (onUpdateSambaConfig) {
                        onUpdateSambaConfig((prev) => ({
                          ...prev,
                          hostPath: preset.path,
                          mountPath: preset.path,
                        }));
                      }
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono border transition cursor-pointer ${
                      (sambaConfig.hostPath || sambaConfig.mountPath) === preset.path
                        ? 'bg-amber-500/40 text-amber-200 border-amber-500/60 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-indigo-300 font-medium">
              <Wifi className="w-4 h-4 text-cyan-400" />
              <span>Network Samba SMB protocol is enabled (TCP 445 / 139)</span>
            </div>
            <span className="text-slate-400 font-mono text-[11px]">
              {sambaConfig.server ? `//${sambaConfig.server}/${sambaConfig.share}` : 'No server IP configured'}
            </span>
          </div>
        )}
      </div>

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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Clear Mount Mappings Table */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span>Mount Mappings Table</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/40">
                  {mountMappingsCount} Mapped Entries
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Persistent system volume paths resolved for media player streaming.
              </p>
            </div>
            <button
              onClick={handleClearMountMappings}
              className="w-full px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5 text-amber-400" />
              <span>{clearedMappingsToast ? 'Mappings Cleared!' : 'Reset Mount Mappings'}</span>
            </button>
          </div>

          {/* Clear Thumbnail Cache */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-3">
            <div>
              <span className="text-xs font-bold text-white block">Thumbnail Artwork Cache</span>
              <p className="text-[11px] text-slate-400 mt-1">
                Purge cached image thumbnails to force fresh TMDB/TVMaze artwork downloads.
              </p>
            </div>
            <button
              onClick={onClearThumbnailCache}
              className="w-full px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Purge Image Cache</span>
            </button>
          </div>

          {/* Export Full Backup JSON */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-3">
            <div>
              <span className="text-xs font-bold text-white block">Full Vault State Backup</span>
              <p className="text-[11px] text-slate-400 mt-1">
                Export complete SQLite media database, watch history, and classifier settings as JSON.
              </p>
            </div>
            <button
              onClick={onExportLibraryBackup}
              className="w-full px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 shadow"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Vault Backup JSON</span>
            </button>
          </div>

          {/* Reset Database (SQLite) Card */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-3">
            <div>
              <span className="text-xs font-bold text-white block">Reset SQLite Database</span>
              <p className="text-[11px] text-slate-400 mt-1">
                Wipe all locally cached movies, series, watch progress tracking, and watchlists.
              </p>
            </div>
            {!isConfirmingReset ? (
              <button
                type="button"
                onClick={() => { setIsConfirmingReset(true); setConfirmDeleteText(''); }}
                className="w-full px-3 py-2 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/60 text-rose-200 text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 shadow"
              >
                <Database className="w-3.5 h-3.5 text-rose-400" />
                <span>Reset Database</span>
              </button>
            ) : (
              <div className="space-y-2 w-full">
                <p className="text-[11px] text-rose-300 font-semibold">
                  Type <span className="font-mono bg-rose-950 px-1 py-0.5 rounded text-rose-200">DELETE</span> to confirm wipe:
                </p>
                <input
                  type="text"
                  value={confirmDeleteText}
                  onChange={(e) => setConfirmDeleteText(e.target.value)}
                  placeholder="Type DELETE here"
                  className="w-full px-2.5 py-1.5 bg-slate-900 border border-rose-800/60 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 font-mono"
                />
                <div className="flex gap-1.5 w-full">
                  <button
                    type="button"
                    onClick={handleDatabaseReset}
                    disabled={isResetting || confirmDeleteText !== 'DELETE'}
                    className="flex-1 px-2.5 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1 shadow"
                  >
                    {isResetting ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                    <span>{isResetting ? 'Resetting...' : 'Confirm Reset'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsConfirmingReset(false); setConfirmDeleteText(''); }}
                    disabled={isResetting}
                    className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold rounded-lg transition cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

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

