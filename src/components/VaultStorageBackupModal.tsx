import React, { useState } from 'react';
import {
  HardDrive,
  Download,
  Upload,
  Save,
  ShieldCheck,
  RefreshCw,
  X,
  Clock,
  FileSpreadsheet,
  CheckSquare,
} from 'lucide-react';
import type {
  SambaShareNode,
  SyncLog,
  SambaConfig,
  ClassifierSettings,
  MediaScanExtensionConfig,
  MediaMetadata,
  MediaCollection,
} from '../types';
import {
  buildSelectiveRestorePayload,
  parseBackupFileContent,
  type BackupPreviewCounts,
  type BackupRestoreMode,
  type BackupSectionSelection,
  type ParsedBackupPayload,
  type SelectiveRestoreOutput,
} from '../utils/backupRestorePreview';

interface VaultStorageBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  sambaTree: SambaShareNode[];
  syncLogs: SyncLog[];
  sambaConfig: SambaConfig;
  classifierSettings: ClassifierSettings;
  mediaExtensionConfig: MediaScanExtensionConfig;
  mediaLibrary: MediaMetadata[];
  customCollections?: MediaCollection[];
  storageInfo?: {
    dataDir?: string;
    dbPath?: string;
    stateFilePath?: string;
    isPermanentHomeLocation?: boolean;
    dbExists?: boolean;
    stateFileExists?: boolean;
    dbSizeBytes?: number;
    stateSizeBytes?: number;
    lastSavedAt?: string | null;
  } | null;
  onRestoreState: (restoredState: SelectiveRestoreOutput) => void;
  onForceSaveToDisk: () => Promise<void>;
  showToast: (msg: string) => void;
}

interface PendingBackupPreview {
  fileName: string;
  payload: ParsedBackupPayload;
  preview: BackupPreviewCounts;
}

export const VaultStorageBackupModal: React.FC<VaultStorageBackupModalProps> = ({
  isOpen,
  onClose,
  sambaTree,
  syncLogs,
  sambaConfig,
  classifierSettings,
  mediaExtensionConfig,
  mediaLibrary,
  customCollections = [],
  storageInfo,
  onRestoreState,
  onForceSaveToDisk,
  showToast,
}) => {
  const [isSaving, setIsSaving] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [pendingPreview, setPendingPreview] = useState<PendingBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [selection, setSelection] = useState<BackupSectionSelection>({
    mediaLibrary: true,
    customCollections: true,
    sambaTree: true,
    syncLogs: true,
    sambaConfig: false,
    settings: false,
  });

  if (!isOpen) return null;

  const countSyncedSeries = syncLogs.filter((l) => l.status === 'success').length;

  const handleExportBackup = () => {
    try {
      const snapshot = {
        app: 'SambaVault',
        exportVersion: 2,
        exportedAt: new Date().toISOString(),
        storageInfo: storageInfo || {},
        state: {
          mediaLibrary,
          customCollections,
          sambaTree,
          syncLogs,
          sambaConfig,
          classifierSettings,
          mediaExtensionConfig,
        },
      };

      const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStr = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `sambavault-synced-state-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Full Vault backup snapshot downloaded.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Export failed: ${msg}`);
    }
  };

  const handleFileUpload = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = typeof e.target?.result === 'string' ? e.target.result : '';
        const { payload, preview } = parseBackupFileContent(file.name, text);
        setPendingPreview({ fileName: file.name, payload, preview });
        setSelection({
          mediaLibrary: preview.mediaCount > 0,
          customCollections: preview.collectionsCount > 0,
          sambaTree: preview.sambaTreeCount > 0,
          syncLogs: preview.syncLogsCount > 0,
          sambaConfig: preview.hasSambaConfig,
          settings: preview.hasSettings,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Invalid backup file';
        showToast(`Preview failed: ${msg}`);
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmSelectiveRestore = async () => {
    if (!pendingPreview) return;
    setIsRestoring(true);
    try {
      const restoredPayload = buildSelectiveRestorePayload(pendingPreview.payload, selection, restoreMode, {
        mediaLibrary,
        customCollections,
        sambaTree,
        syncLogs,
      });

      onRestoreState(restoredPayload);

      if (pendingPreview.payload.sourceFormat === 'json') {
        try {
          await fetch('/api/vault/backup/restore', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ snapshot: { state: restoredPayload } }),
          });
        } catch (err) {
          console.warn('[VaultStorageBackupModal] Backend backup restore sync failed:', err);
        }
      }

      showToast(`Restored selected sections from ${pendingPreview.fileName} (${restoreMode} mode).`);
      setPendingPreview(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Restore failed: ${msg}`);
    } finally {
      setIsRestoring(false);
    }
  };

  const handleSaveNow = async () => {
    setIsSaving(true);
    try {
      await onForceSaveToDisk();
      showToast('Vault state saved to persistent storage (~/.media-player/vault_state.json).');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Save error: ${msg}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 rounded-xl">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Vault Storage, Preview &amp; Selective Restore
              </h2>
              <p className="text-xs text-slate-400">
                Export snapshots, preview JSON/CSV backups, and merge or replace selected Vault sections
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <div className="bg-slate-950/80 p-4 rounded-xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-sm font-semibold text-slate-200">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Permanent Vault Location</span>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono">
                {storageInfo?.isPermanentHomeLocation !== false ? 'Active (~/.media-player)' : 'Local Project Folder'}
              </span>
            </div>

            <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800 font-mono text-xs text-indigo-300 break-all select-all">
              {storageInfo?.dataDir || '~/.media-player'}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center">
              <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/60">
                <div className="text-base font-bold font-mono tabular-nums text-emerald-400">{mediaLibrary.length}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Library Items</div>
              </div>
              <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/60">
                <div className="text-base font-bold font-mono tabular-nums text-indigo-400">{sambaTree.length}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Root Folders</div>
              </div>
              <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/60">
                <div className="text-base font-bold font-mono tabular-nums text-amber-400">{countSyncedSeries}</div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Sync Successes</div>
              </div>
              <div className="bg-slate-900/60 p-2 rounded-lg border border-slate-800/60">
                <div className="text-base font-bold font-mono tabular-nums text-cyan-400">
                  {storageInfo?.dbSizeBytes ? `${Math.round(storageInfo.dbSizeBytes / 1024)} KB` : 'SQLite Active'}
                </div>
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">Database Size</div>
              </div>
            </div>

            {storageInfo?.lastSavedAt && (
              <div className="flex items-center text-[11px] text-slate-500 gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Last auto-persisted: {new Date(storageInfo.lastSavedAt).toLocaleString()}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-950/40 p-4 rounded-xl border border-slate-800 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center space-x-2 text-sm font-semibold text-white">
                  <Download className="w-4 h-4 text-indigo-400" />
                  <span>One-Click Vault Snapshot</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Download a complete portable JSON snapshot of your library, collections, tree, and settings.
                </p>
              </div>
              <button
                type="button"
                id="vault-export-backup-btn"
                onClick={handleExportBackup}
                className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-md transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Snapshot (.json)</span>
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                  handleFileUpload(e.dataTransfer.files[0]);
                }
              }}
              className={`p-4 rounded-xl border flex flex-col justify-between space-y-3 transition-colors ${
                dragOver ? 'border-emerald-500 bg-emerald-950/20' : 'border-slate-800 bg-slate-950/40'
              }`}
            >
              <div>
                <div className="flex items-center space-x-2 text-sm font-semibold text-white">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  <span>Preview Backup (.json / .csv)</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Inspect contents of a Vault JSON snapshot or Library/Watchlist CSV export before restoring.
                </p>
              </div>
              <label className="w-full flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-semibold cursor-pointer border border-slate-700 transition-colors">
                <Upload className="w-4 h-4" />
                <span>Inspect JSON / CSV File</span>
                <input
                  type="file"
                  accept=".json,.csv,application/json,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      handleFileUpload(e.target.files[0]);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {pendingPreview && (
            <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/40 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      Preview: {pendingPreview.fileName} ({pendingPreview.preview.sourceFormat.toUpperCase()})
                    </div>
                    {pendingPreview.preview.exportedAt && (
                      <div className="text-[11px] text-slate-400">
                        Exported {new Date(pendingPreview.preview.exportedAt).toLocaleString()}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingPreview(null)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                {[
                  {
                    key: 'mediaLibrary' as const,
                    label: 'Media Library',
                    count: `${pendingPreview.preview.mediaCount} items`,
                    available: pendingPreview.preview.mediaCount > 0,
                  },
                  {
                    key: 'customCollections' as const,
                    label: 'Collections',
                    count: `${pendingPreview.preview.collectionsCount} collections`,
                    available: pendingPreview.preview.collectionsCount > 0,
                  },
                  {
                    key: 'sambaTree' as const,
                    label: 'Samba Tree',
                    count: `${pendingPreview.preview.sambaTreeCount} roots`,
                    available: pendingPreview.preview.sambaTreeCount > 0,
                  },
                  {
                    key: 'syncLogs' as const,
                    label: 'Sync Logs',
                    count: `${pendingPreview.preview.syncLogsCount} logs`,
                    available: pendingPreview.preview.syncLogsCount > 0,
                  },
                  {
                    key: 'sambaConfig' as const,
                    label: 'Samba Config',
                    count: pendingPreview.preview.hasSambaConfig ? 'Included' : 'Not included',
                    available: pendingPreview.preview.hasSambaConfig,
                  },
                  {
                    key: 'settings' as const,
                    label: 'Classifier & Scan Rules',
                    count: pendingPreview.preview.hasSettings ? 'Included' : 'Not included',
                    available: pendingPreview.preview.hasSettings,
                  },
                ].map((sec) => (
                  <label
                    key={sec.key}
                    className={`flex items-start gap-2 p-2.5 rounded-lg border ${
                      sec.available
                        ? 'bg-slate-900/90 border-slate-700 cursor-pointer'
                        : 'bg-slate-950/50 border-slate-800/60 opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!sec.available}
                      checked={selection[sec.key]}
                      onChange={(e) => setSelection((prev) => ({ ...prev, [sec.key]: e.target.checked }))}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-200 truncate">{sec.label}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">{sec.count}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-emerald-500/20">
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-400">Strategy:</span>
                  {(['merge', 'replace'] as BackupRestoreMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setRestoreMode(mode)}
                      className={`px-2.5 py-1 rounded-md font-semibold capitalize cursor-pointer border ${
                        restoreMode === mode
                          ? 'bg-emerald-600 text-white border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={isRestoring || !Object.values(selection).some(Boolean)}
                  onClick={() => void handleConfirmSelectiveRestore()}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  {isRestoring ? 'Applying Restore...' : 'Apply Selective Restore'}
                </button>
              </div>
            </div>
          )}

          <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 flex items-center justify-between">
            <div className="flex items-center space-x-2 text-xs text-slate-300">
              <Save className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Force immediate sync of in-memory Vault state to disk:</span>
            </div>
            <button
              type="button"
              id="vault-force-save-btn"
              onClick={handleSaveNow}
              disabled={isSaving}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium border border-slate-700 transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
              <span>{isSaving ? 'Saving...' : 'Save to Disk Now'}</span>
            </button>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-800 bg-slate-950/80 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            SambaVault automatically persists changes every few seconds.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
