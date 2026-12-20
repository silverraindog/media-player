import React from 'react';
import {
  Search,
  X,
  ArrowUpDown,
  ArrowUpAZ,
  ArrowDownAZ,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  Folder,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { SambaSortField, SambaSortOrder } from '../../utils/sambaExplorerHelpers';

interface SambaTreeSearchAndSortBarProps {
  treeSearchQuery: string;
  onChangeTreeSearchQuery: (q: string) => void;
  sortField: SambaSortField;
  sortOrder: SambaSortOrder;
  onChangeSort: (field: SambaSortField, order: SambaSortOrder) => void;
  foldersFirst: boolean;
  onToggleFoldersFirst: () => void;
  treeMatchCount: number;
  rootItemsCount: number;
}

export const SambaTreeSearchAndSortBar: React.FC<SambaTreeSearchAndSortBarProps> = ({
  treeSearchQuery,
  onChangeTreeSearchQuery,
  sortField,
  sortOrder,
  onChangeSort,
  foldersFirst,
  onToggleFoldersFirst,
  treeMatchCount,
  rootItemsCount,
}) => {
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-indigo-400 absolute left-3 pointer-events-none" />
          <input
            id="samba-tree-search-input"
            type="text"
            value={treeSearchQuery}
            onChange={(e) => onChangeTreeSearchQuery(e.target.value)}
            placeholder="Filter files or folders in tree (e.g. Breaking Bad, .mkv, Season)..."
            className="w-full bg-slate-950 border border-slate-700/80 focus:border-indigo-500 rounded-xl pl-9 pr-20 py-2 text-xs text-white placeholder-slate-500 font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500/50 shadow-inner"
          />
          {treeSearchQuery ? (
            <button
              onClick={() => onChangeTreeSearchQuery('')}
              className="absolute right-2 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[10px] font-mono flex items-center gap-1 transition cursor-pointer"
              title="Clear search filter"
            >
              <X className="w-3 h-3 text-slate-400" />
              <span>Clear</span>
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          <div className="relative flex items-center bg-slate-950 border border-slate-700/80 rounded-xl px-2 py-1 shadow-inner focus-within:border-indigo-500">
            <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400 mr-1.5 shrink-0" />
            <label
              htmlFor="samba-sort-selector"
              className="text-[10px] text-slate-500 font-mono font-bold uppercase mr-1 hidden md:inline"
            >
              Sort:
            </label>
            <select
              id="samba-sort-selector"
              value={`${sortField}:${sortOrder}`}
              onChange={(e) => {
                const [f, o] = e.target.value.split(':') as [SambaSortField, SambaSortOrder];
                onChangeSort(f, o);
              }}
              className="bg-transparent text-xs text-indigo-200 font-medium focus:outline-none cursor-pointer pr-1"
              title="Sort files and folders by Name, Size, Date Modified, or File Type"
            >
              <option value="name:asc" className="bg-slate-900 text-white">Name (A → Z)</option>
              <option value="name:desc" className="bg-slate-900 text-white">Name (Z → A)</option>
              <option value="size:desc" className="bg-slate-900 text-white">Size (Largest First)</option>
              <option value="size:asc" className="bg-slate-900 text-white">Size (Smallest First)</option>
              <option value="modified:desc" className="bg-slate-900 text-white">Date Modified (Newest First)</option>
              <option value="modified:asc" className="bg-slate-900 text-white">Date Modified (Oldest First)</option>
              <option value="type:asc" className="bg-slate-900 text-white">File Type (A → Z)</option>
              <option value="type:desc" className="bg-slate-900 text-white">File Type (Z → A)</option>
            </select>
          </div>

          <button
            type="button"
            id="samba-sort-direction-toggle-btn"
            onClick={() => onChangeSort(sortField, sortOrder === 'asc' ? 'desc' : 'asc')}
            className={`p-2 rounded-xl border text-xs font-semibold transition cursor-pointer flex items-center justify-center ${
              sortOrder === 'asc'
                ? 'bg-slate-900 text-indigo-300 border-slate-700/80 hover:bg-slate-800'
                : 'bg-indigo-950 text-indigo-200 border-indigo-500/50 hover:bg-indigo-900/60 shadow-xs'
            }`}
            title={`Current order: ${sortOrder === 'asc' ? 'Ascending (A-Z, Smallest, Oldest)' : 'Descending (Z-A, Largest, Newest)'}. Click to reverse.`}
          >
            {sortField === 'name' || sortField === 'type' ? (
              sortOrder === 'asc' ? (
                <ArrowUpAZ className="w-3.5 h-3.5 text-indigo-400" />
              ) : (
                <ArrowDownAZ className="w-3.5 h-3.5 text-cyan-400" />
              )
            ) : sortField === 'size' ? (
              sortOrder === 'asc' ? (
                <ArrowUpNarrowWide className="w-3.5 h-3.5 text-indigo-400" />
              ) : (
                <ArrowDownWideNarrow className="w-3.5 h-3.5 text-emerald-400" />
              )
            ) : sortOrder === 'asc' ? (
              <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400" />
            ) : (
              <ArrowUpDown className="w-3.5 h-3.5 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            id="samba-folders-first-toggle-btn"
            onClick={onToggleFoldersFirst}
            className={`px-2 py-1.5 rounded-xl border text-[11px] font-mono transition cursor-pointer flex items-center gap-1.5 ${
              foldersFirst
                ? 'bg-amber-950/40 text-amber-300 border-amber-500/40 hover:bg-amber-900/40 shadow-xs'
                : 'bg-slate-900 text-slate-400 border-slate-700/80 hover:bg-slate-800 hover:text-slate-200'
            }`}
            title={
              foldersFirst
                ? 'Folders are kept at top of each directory. Click to sort inline with files.'
                : 'Folders are sorted inline with files. Click to keep folders at top.'
            }
          >
            <Folder className={`w-3 h-3 ${foldersFirst ? 'text-amber-400' : 'text-slate-500'}`} />
            <span className="hidden lg:inline">{foldersFirst ? 'Folders First' : 'Inline'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono px-1 flex-wrap gap-2 pt-0.5">
        {treeSearchQuery.trim() ? (
          <span className="text-emerald-400 font-semibold flex items-center gap-1 truncate">
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>
              Found {treeMatchCount} match{treeMatchCount === 1 ? '' : 'es'} for "{treeSearchQuery}"
            </span>
          </span>
        ) : (
          <span className="text-slate-400 flex items-center gap-1.5">
            <SlidersHorizontal className="w-3 h-3 text-indigo-400 shrink-0" />
            <span>
              Sorted by:{' '}
              <strong className="text-indigo-300 capitalize">
                {sortField === 'modified' ? 'Date Modified' : sortField === 'type' ? 'File Type' : sortField}
              </strong>{' '}
              ({sortOrder === 'asc' ? 'Ascending' : 'Descending'})
            </span>
          </span>
        )}

        <div className="flex items-center gap-2 text-slate-500 shrink-0">
          {foldersFirst && (
            <span className="px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-[10px] text-amber-400/90 font-mono">
              📁 Folders First
            </span>
          )}
          <span className="text-[10px] text-slate-500">{rootItemsCount} root items</span>
        </div>
      </div>
    </div>
  );
};
