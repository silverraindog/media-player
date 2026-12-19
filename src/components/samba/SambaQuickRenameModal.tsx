import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Pencil,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';

export interface SambaQuickRenameModalProps {
  isOpen: boolean;
  currentLocation: string;
  inputValue: string;
  onChangeInput: (value: string) => void;
  isSubmitting: boolean;
  feedback: { type: 'success' | 'error'; message: string } | null;
  onClose: () => void;
  onConfirm: () => void;
}

export const SambaQuickRenameModal: React.FC<SambaQuickRenameModalProps> = ({
  isOpen,
  currentLocation,
  inputValue,
  onChangeInput,
  isSubmitting,
  feedback,
  onClose,
  onConfirm,
}) => {
  if (!isOpen) return null;

  return (
    <div
      id="samba-quick-rename-modal"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl shadow-black/90 w-full max-w-lg p-6 space-y-5 animate-in fade-in zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-950/80 border border-emerald-500/30 flex items-center justify-center">
              <Pencil className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Quick Rename File</h3>
              <p className="text-[11px] text-slate-400">
                Updates physical filename on Samba share &amp; synchronized SQLite vault
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1.5 text-xs font-mono">
          <div className="text-slate-400 text-[10px] uppercase font-bold tracking-wider">
            Current Location
          </div>
          <div className="text-indigo-300 break-all text-[11px]">{currentLocation}</div>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-300 block">New Filename</label>
          <div className="relative">
            <input
              id="samba-quick-rename-input"
              type="text"
              value={inputValue}
              onChange={(e) => onChangeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isSubmitting) {
                  onConfirm();
                }
              }}
              autoFocus
              disabled={isSubmitting}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/50"
              placeholder="Enter new filename..."
            />
          </div>
        </div>

        <div className="p-3 bg-indigo-950/30 border border-indigo-500/20 rounded-xl text-xs space-y-1">
          <div className="flex items-center gap-1.5 text-indigo-300 font-semibold text-[11px]">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Synchronized Vault Operations</span>
          </div>
          <ul className="text-[10px] text-slate-400 space-y-0.5 list-disc list-inside">
            <li>Physical file rename on Samba filesystem mount</li>
            <li>
              Updates <code className="text-slate-300">media_items</code> table &amp; matched filenames
            </li>
            <li>
              Re-keys <code className="text-slate-300">thumbnail_metadata_cache</code> &amp; user watchlist entries
            </li>
          </ul>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/80 border-rose-500/40 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            id="samba-quick-rename-confirm-btn"
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting || !inputValue.trim()}
            className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <RotateCw className="w-3.5 h-3.5 animate-spin" />
                <span>Renaming &amp; Updating Vault...</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Rename &amp; Sync Vault</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
