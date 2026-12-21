import React from 'react';
import { Grid } from 'react-window';
import { AlertCircle, Compass, FolderOpen, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type { MediaMetadata, MediaType } from '../../types';
import type { UnimportedUnsortedEntry } from '../../utils/mediaExtractor';
import {
  POPULAR_SEARCH_PRESETS,
  PresetNavCell,
  type PresetNavCellExtraProps,
} from './CategorizerRows';
import { CategorizerSearchResultCard } from './CategorizerPanels';

interface SearchCategorizePanelProps {
  incompleteCount: number;
  unsortedPathCount: number;
  unimportedUnsorted: {
    folderPaths: string[];
    fileNodes: UnimportedUnsortedEntry[];
  };
  onSwitchToUncategorized: () => void;
  query: string;
  onChangeQuery: (value: string) => void;
  mediaType: MediaType | 'all';
  onChangeMediaType: (value: MediaType | 'all') => void;
  yearHint: string;
  onChangeYearHint: (value: string) => void;
  isSearching: boolean;
  onSubmitSearch: () => void;
  getPresetColWidth: (index: number, data: PresetNavCellExtraProps) => number;
  getPresetColKey: (params: { columnIndex: number; data: PresetNavCellExtraProps; rowIndex: number }) => string;
  presetCellProps: PresetNavCellExtraProps;
  errorMsg: string | null;
  onDismissError: () => void;
  resultData: MediaMetadata | null;
  detectedCategories: string[];
  selectedPrimaryCategory: string;
  onSelectPrimaryCategory: (genre: string) => void;
  isSaved: boolean;
  onSave: () => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onCategorizeAndPlay: () => void;
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  onCloseModal: () => void;
}

export const SearchCategorizePanel: React.FC<SearchCategorizePanelProps> = ({
  incompleteCount,
  unsortedPathCount,
  unimportedUnsorted,
  onSwitchToUncategorized,
  query,
  onChangeQuery,
  mediaType,
  onChangeMediaType,
  yearHint,
  onChangeYearHint,
  isSearching,
  onSubmitSearch,
  getPresetColWidth,
  getPresetColKey,
  presetCellProps,
  errorMsg,
  onDismissError,
  resultData,
  detectedCategories,
  selectedPrimaryCategory,
  onSelectPrimaryCategory,
  isSaved,
  onSave,
  onPlayMedia,
  onCategorizeAndPlay,
  onOpenInNfoStudio,
  onCloseModal,
}) => (
  <>
    {/* Reminder banner for uncategorized media or unimported unsorted folders */}
    {incompleteCount > 0 ? (
      <div className="bg-amber-950/20 border border-amber-800/40 rounded-xl p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
          <span>
            {incompleteCount} library item(s) need categorization
            {unsortedPathCount > 0 ? ` (${unsortedPathCount} in Unsorted/Staging paths)` : ''}
          </span>
        </div>
        <button
          type="button"
          onClick={onSwitchToUncategorized}
          className="px-2.5 py-1 rounded-md bg-amber-900/60 hover:bg-amber-800/80 border border-amber-700/60 text-amber-200 text-xs font-bold transition cursor-pointer"
        >
          View Uncategorized Media →
        </button>
      </div>
    ) : unimportedUnsorted.fileNodes.length > 0 ? (
      <div className="bg-orange-950/25 border border-orange-700/40 rounded-xl p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-orange-300">
          <FolderOpen className="w-4 h-4 text-orange-400 shrink-0" />
          <span>
            0 uncategorized in library, but {unimportedUnsorted.fileNodes.length} unimported file(s) found in Unsorted / Staging folders
          </span>
        </div>
        <button
          type="button"
          onClick={onSwitchToUncategorized}
          className="px-2.5 py-1 rounded-md bg-orange-900/60 hover:bg-orange-800/80 border border-orange-700/60 text-orange-200 text-xs font-bold transition cursor-pointer"
        >
          Inspect Unsorted →
        </button>
      </div>
    ) : null}

    {/* Search Inputs */}
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmitSearch();
      }}
      className="space-y-3"
    >
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            placeholder="e.g. Severance, Ted Lasso, The Matrix, Dune, Succession..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        <div className="flex gap-2">
          <select
            value={mediaType}
            onChange={(e) => onChangeMediaType(e.target.value as any)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs font-semibold text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="all">Auto Detect</option>
            <option value="movie">Movie</option>
            <option value="series">TV Series</option>
            <option value="album">Music Album</option>
          </select>

          <input
            type="number"
            value={yearHint}
            onChange={(e) => onChangeYearHint(e.target.value)}
            placeholder="Year (opt)"
            className="w-24 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-center"
          />

          <button
            type="submit"
            disabled={isSearching || !query.trim()}
            className="px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-2 transition shadow-lg shadow-indigo-600/30 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isSearching ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                <span>Searching Web...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Search & Categorize</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Virtualized Preset Suggestions Strip */}
      <div className="flex items-center gap-2 text-xs pt-1">
        <span className="text-slate-400 text-[11px] font-medium flex items-center gap-1 shrink-0">
          <Compass className="w-3.5 h-3.5 text-indigo-400" />
          <span>Try:</span>
        </span>
        <div className="flex-1 min-w-0" data-virtualized-presets="true">
          <Grid<PresetNavCellExtraProps>
            columnCount={POPULAR_SEARCH_PRESETS.length}
            columnWidth={getPresetColWidth}
            columnKey={getPresetColKey}
            rowCount={1}
            rowHeight={30}
            cellComponent={PresetNavCell}
            cellProps={presetCellProps}
            defaultHeight={36}
            defaultWidth={560}
            overscanCount={3}
            style={{ height: 36, width: '100%' }}
          />
        </div>
      </div>
    </form>

    {/* Error Message with Retry */}
    {errorMsg && (
      <div
        role="alert"
        className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-800 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isSearching || !query.trim()}
            onClick={onSubmitSearch}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Dismiss search error"
            className="p-1 text-rose-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}

    {/* Search Result Card & Category Breakdown */}
    {resultData && (
      <CategorizerSearchResultCard
        resultData={resultData}
        detectedCategories={detectedCategories}
        selectedPrimaryCategory={selectedPrimaryCategory}
        onSelectPrimaryCategory={onSelectPrimaryCategory}
        isSaved={isSaved}
        onSave={onSave}
        onPlayMedia={onPlayMedia}
        onCategorizeAndPlay={onCategorizeAndPlay}
        onOpenInNfoStudio={onOpenInNfoStudio}
        onClose={onCloseModal}
      />
    )}
  </>
);
