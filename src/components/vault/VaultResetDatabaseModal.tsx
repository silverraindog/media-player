import React from 'react';
import { RefreshCw, ShieldAlert, Trash2, X } from 'lucide-react';

interface VaultResetDatabaseModalProps {
  isOpen: boolean;
  isResettingDb: boolean;
  confirmDeleteText: string;
  onChangeConfirmText: (value: string) => void;
  onClose: () => void;
  onConfirmReset: () => void;
}

export const VaultResetDatabaseModal: React.FC<VaultResetDatabaseModalProps> = ({
  isOpen,
  isResettingDb,
  confirmDeleteText,
  onChangeConfirmText,
  onClose,
  onConfirmReset,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-rose-500/40 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95 text-white">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Confirm Database Reset</h3>
              <p className="text-xs text-rose-300/80">Destructive SQLite & Cache Purge</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isResettingDb}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs text-slate-300">
          <p className="leading-relaxed">
            This operation will completely erase the SQLite vault (<code className="text-rose-300 bg-rose-950/40 px-1 py-0.5 rounded">media_vault.sqlite</code>) and trigger a dedicated <strong className="text-white">DELETE /api/db/reset</strong> request to wipe backend states.
          </p>

          <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 space-y-2">
            <span className="font-semibold text-rose-400 block text-[11px] uppercase tracking-wider">What will be purged:</span>
            <ul className="space-y-1 text-[11px] text-slate-400 list-disc list-inside">
              <li>All saved media metadata, titles, and synopsis overrides</li>
              <li>Series watch progress, episode bookmarks, and watch history</li>
              <li><strong className="text-slate-200">Full localStorage clear:</strong> all saved trees, caches, and offline queues</li>
              <li><strong className="text-slate-200">Full IndexedDB clear:</strong> all browser-level databases and cached tables</li>
            </ul>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="block text-slate-300 font-semibold text-[11px]">
              To prevent accidental wipes, type <span className="font-mono text-rose-400 font-bold bg-rose-950/60 px-1.5 py-0.5 rounded border border-rose-800/60">DELETE</span> below:
            </label>
            <input
              type="text"
              id="input-confirm-delete-sqlite"
              value={confirmDeleteText}
              onChange={(e) => onChangeConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              disabled={isResettingDb}
              className="w-full bg-slate-950 border border-rose-500/40 rounded-xl px-3 py-2 text-white font-mono text-sm placeholder:text-slate-600 focus:outline-none focus:border-rose-500"
              autoFocus
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isResettingDb}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-confirm-delete-vault"
            onClick={onConfirmReset}
            disabled={confirmDeleteText.trim() !== 'DELETE' || isResettingDb}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-lg ${
              confirmDeleteText.trim() === 'DELETE' && !isResettingDb
                ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-rose-900/30'
                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
            }`}
          >
            {isResettingDb ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Wiping Database & Caches...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete & Wipe All Data</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
