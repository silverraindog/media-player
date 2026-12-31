import React from 'react';
import { Database, Download, RefreshCw, Trash2, Upload } from 'lucide-react';

interface SettingsVaultToolsGridProps {
  mountMappingsCount: number;
  clearedMappingsToast: boolean;
  onClearMountMappings: () => void;
  onClearThumbnailCache: () => void;
  onExportLibraryBackup: () => void;
  onOpenBackupRestore?: () => void;
  isConfirmingReset: boolean;
  confirmDeleteText: string;
  isResetting: boolean;
  onStartConfirmReset: () => void;
  onChangeConfirmDeleteText: (text: string) => void;
  onCancelConfirmReset: () => void;
  onConfirmDatabaseReset: () => void;
}

export const SettingsVaultToolsGrid: React.FC<SettingsVaultToolsGridProps> = ({
  mountMappingsCount,
  clearedMappingsToast,
  onClearMountMappings,
  onClearThumbnailCache,
  onExportLibraryBackup,
  onOpenBackupRestore,
  isConfirmingReset,
  confirmDeleteText,
  isResetting,
  onStartConfirmReset,
  onChangeConfirmDeleteText,
  onCancelConfirmReset,
  onConfirmDatabaseReset,
}) => (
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
        onClick={onClearMountMappings}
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

    {/* Export & Restore Full Backup JSON/CSV */}
    <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col justify-between space-y-3">
      <div>
        <span className="text-xs font-bold text-white block">Vault Backup &amp; Restore</span>
        <p className="text-[11px] text-slate-400 mt-1">
          Export full JSON snapshots or preview &amp; selectively restore JSON/CSV backups.
        </p>
      </div>
      <div className="space-y-2">
        <button
          onClick={onExportLibraryBackup}
          className="w-full px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-2 shadow"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export Backup JSON</span>
        </button>
        {onOpenBackupRestore && (
          <button
            type="button"
            onClick={onOpenBackupRestore}
            className="w-full px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 text-xs font-semibold rounded-lg transition cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Preview &amp; Restore</span>
          </button>
        )}
      </div>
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
          onClick={onStartConfirmReset}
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
            onChange={(e) => onChangeConfirmDeleteText(e.target.value)}
            placeholder="Type DELETE here"
            className="w-full px-2.5 py-1.5 bg-slate-900 border border-rose-800/60 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500 font-mono"
          />
          <div className="flex gap-1.5 w-full">
            <button
              type="button"
              onClick={onConfirmDatabaseReset}
              disabled={isResetting || confirmDeleteText !== 'DELETE'}
              className="flex-1 px-2.5 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white text-[11px] font-bold rounded-lg transition cursor-pointer flex items-center justify-center gap-1 shadow"
            >
              {isResetting ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
              <span>{isResetting ? 'Resetting...' : 'Confirm Reset'}</span>
            </button>
            <button
              type="button"
              onClick={onCancelConfirmReset}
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
);
