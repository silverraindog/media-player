import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  CheckSquare,
  Square,
  BookmarkPlus,
  Eye,
  FolderPlus,
  Trash2,
  X,
} from 'lucide-react';
import type { MediaCollection } from '../../types';

interface MediaBulkActionsBarProps {
  isSelectMode: boolean;
  selectedCount: number;
  visibleCount: number;
  collections: MediaCollection[];
  onToggleSelectMode: () => void;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onBulkAddToWatchlist: () => void;
  onBulkMarkWatched: () => void;
  onBulkAddToCollection: (collectionId: string) => void;
  onBulkDelete?: () => void;
}

export const MediaBulkActionsBar: React.FC<MediaBulkActionsBarProps> = ({
  isSelectMode,
  selectedCount,
  visibleCount,
  collections,
  onToggleSelectMode,
  onSelectAllVisible,
  onClearSelection,
  onBulkAddToWatchlist,
  onBulkMarkWatched,
  onBulkAddToCollection,
  onBulkDelete,
}) => {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          id="btn-toggle-bulk-select"
          onClick={onToggleSelectMode}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
            isSelectMode
              ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-200'
              : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
          }`}
        >
          {isSelectMode ? (
            <CheckSquare className="w-3.5 h-3.5 text-indigo-400" />
          ) : (
            <Square className="w-3.5 h-3.5 text-slate-400" />
          )}
          <span>{isSelectMode ? 'Exit Multi-Select' : 'Bulk Select'}</span>
        </button>

        {isSelectMode && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono tabular-nums text-indigo-300 font-semibold">
              {selectedCount} selected
            </span>
            <button
              type="button"
              onClick={onSelectAllVisible}
              disabled={visibleCount === 0}
              className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition cursor-pointer disabled:opacity-40"
            >
              Select Visible ({visibleCount})
            </button>
            {selectedCount > 0 && (
              <button
                type="button"
                onClick={onClearSelection}
                className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {isSelectMode && selectedCount > 0 && (
          <motion.div
            key="bulk-actions-toolbar"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-indigo-950/60 border border-indigo-500/40 shadow-lg text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBulkAddToWatchlist}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-medium transition cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Add to Watchlist</span>
              </button>
              <button
                type="button"
                onClick={onBulkMarkWatched}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-medium transition cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Mark Watched</span>
              </button>
              {collections.length > 0 && (
                <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300">
                  <FolderPlus className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <select
                    aria-label="Add selected items to collection"
                    defaultValue=""
                    onChange={(e) => {
                      const colId = e.target.value;
                      if (colId) {
                        onBulkAddToCollection(colId);
                        e.target.value = '';
                      }
                    }}
                    className="bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer"
                  >
                    <option value="" className="bg-slate-950">
                      Add to Collection…
                    </option>
                    {collections.map((col) => (
                      <option key={col.id} value={col.id} className="bg-slate-950">
                        {col.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {onBulkDelete && (
                <button
                  type="button"
                  onClick={onBulkDelete}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 font-medium transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClearSelection}
              aria-label="Close bulk selection"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
