import React from 'react';
import { Grid, List } from 'react-window';
import {
  AlertCircle,
  CheckCircle2,
  FileCode,
  Film,
  FolderOpen,
  FolderSync,
  ListFilter,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import type { MediaMetadata, SambaShareNode } from '../../types';
import type { UnimportedUnsortedEntry } from '../../utils/mediaExtractor';
import {
  UncategorizedMediaRow,
  UncatNavCell,
  type UncategorizedRowExtraProps,
  type UncatCategoryFilter,
  type UncatNavCellExtraProps,
  type UncatNavItem,
} from './CategorizerRows';

interface UncategorizedMediaPanelProps {
  uncatCategoryFilter: UncatCategoryFilter;
  uncatCategoryLabel: string;
  batchTargetItems: MediaMetadata[];
  batchProcessing: boolean;
  batchProgress: { current: number; total: number };
  batchMessage: string | null;
  batchError: string | null;
  onDismissBatchError: () => void;
  showLogsPanel: boolean;
  apiLogsCount: number;
  onToggleLogs: () => void;
  onBatchCategorizeAll: () => void;
  onSelectUncatCategory: (next: UncatCategoryFilter) => void;
  sourceUncatListLength: number;
  movieIncompleteCount: number;
  seriesIncompleteCount: number;
  albumIncompleteCount: number;
  uncatNavItems: UncatNavItem[];
  getUncatNavColWidth: (index: number, data: UncatNavCellExtraProps) => number;
  getUncatNavColKey: (params: { columnIndex: number; data: UncatNavCellExtraProps; rowIndex: number }) => string;
  uncatNavCellProps: UncatNavCellExtraProps;
  uncatSearchQuery: string;
  onChangeUncatSearchQuery: (q: string) => void;
  unimportedUnsorted: {
    folderPaths: string[];
    fileNodes: UnimportedUnsortedEntry[];
  };
  onImportUnsortedFromTree: () => void;
  onOpenClassifierModal?: () => void;
  onCloseModal: () => void;
  filteredUncategorized: MediaMetadata[];
  sambaTree: SambaShareNode[];
  mediaLibraryCount: number;
  showAllLibraryInUncat: boolean;
  incompleteCount: number;
  onShowAllLibraryInUncat: () => void;
  onShowUncatOnly: () => void;
  uncatListRef: any;
  dynamicUncatRowHeight: any;
  uncatRowProps: UncategorizedRowExtraProps;
  getUncatRowKey: (index: number, data: UncategorizedRowExtraProps) => string;
}

export const UncategorizedMediaPanel: React.FC<UncategorizedMediaPanelProps> = ({
  uncatCategoryFilter,
  uncatCategoryLabel,
  batchTargetItems,
  batchProcessing,
  batchProgress,
  batchMessage,
  batchError,
  onDismissBatchError,
  showLogsPanel,
  apiLogsCount,
  onToggleLogs,
  onBatchCategorizeAll,
  onSelectUncatCategory,
  sourceUncatListLength,
  movieIncompleteCount,
  seriesIncompleteCount,
  albumIncompleteCount,
  uncatNavItems,
  getUncatNavColWidth,
  getUncatNavColKey,
  uncatNavCellProps,
  uncatSearchQuery,
  onChangeUncatSearchQuery,
  unimportedUnsorted,
  onImportUnsortedFromTree,
  onOpenClassifierModal,
  onCloseModal,
  filteredUncategorized,
  sambaTree,
  mediaLibraryCount,
  showAllLibraryInUncat,
  incompleteCount,
  onShowAllLibraryInUncat,
  onShowUncatOnly,
  uncatListRef,
  dynamicUncatRowHeight,
  uncatRowProps,
  getUncatRowKey,
}) => (
  <div className="space-y-4">
    {/* Header explanation, scoped batch action & logs trigger */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-amber-950/20 border border-amber-800/40 rounded-xl">
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Dedicated View Filter: Uncategorized Media
            {uncatCategoryFilter !== 'all' ? ` — ${uncatCategoryLabel} Only` : ''}
          </span>
        </div>
        <p className="text-[11px] text-slate-400">
          {uncatCategoryFilter === 'all'
            ? `These ${batchTargetItems.length} library items lack official genres, synopsis, or artwork. Select a category below to filter or batch categorize.`
            : `Filtered to ${uncatCategoryLabel}: ${batchTargetItems.length} uncategorized item(s) ready for metadata retrieval.`}
        </p>
      </div>

      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          onClick={onToggleLogs}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
            showLogsPanel
              ? 'bg-amber-600 text-white border-amber-500'
              : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
          }`}
          title="Inspect Media Retrieval & API Logs"
        >
          <FileCode className="w-3.5 h-3.5 text-amber-400" />
          <span>Logs ({apiLogsCount})</span>
        </button>

        {batchTargetItems.length > 0 && (
          <button
            type="button"
            disabled={batchProcessing}
            onClick={onBatchCategorizeAll}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            {batchProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Processing ({batchProgress.current}/{batchProgress.total})...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Auto-Categorize {uncatCategoryLabel} ({batchTargetItems.length})</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>

    {/* Dedicated Category Filter Selector: All, Movies, Series, Music */}
    <div
      className="flex flex-wrap items-center gap-2 p-2 bg-slate-900/90 border border-slate-800 rounded-xl"
      data-category-filter="true"
    >
      <span className="text-[11px] font-semibold text-slate-400 px-1.5 shrink-0">
        Category:
      </span>
      <button
        type="button"
        onClick={() => onSelectUncatCategory('all')}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
          uncatCategoryFilter === 'all'
            ? 'bg-amber-600 text-white shadow-xs'
            : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
        }`}
      >
        <ListFilter className="w-3.5 h-3.5" />
        <span>All ({sourceUncatListLength})</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectUncatCategory('movie')}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
          uncatCategoryFilter === 'movie'
            ? 'bg-cyan-600 text-white shadow-xs'
            : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
        }`}
      >
        <Film className="w-3.5 h-3.5" />
        <span>Movies ({movieIncompleteCount})</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectUncatCategory('series')}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
          uncatCategoryFilter === 'series'
            ? 'bg-purple-600 text-white shadow-xs'
            : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
        }`}
      >
        <Tv className="w-3.5 h-3.5" />
        <span>Series ({seriesIncompleteCount})</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectUncatCategory('album')}
        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
          uncatCategoryFilter === 'album'
            ? 'bg-emerald-600 text-white shadow-xs'
            : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
        }`}
      >
        <Music className="w-3.5 h-3.5" />
        <span>Music ({albumIncompleteCount})</span>
      </button>
    </div>

    {/* Inline Batch Error Banner with Retry */}
    {batchError && (
      <div
        role="alert"
        className="p-3 bg-rose-950/50 border border-rose-800/70 rounded-xl text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{batchError}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={batchProcessing || batchTargetItems.length === 0}
            onClick={onBatchCategorizeAll}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onDismissBatchError}
            aria-label="Dismiss batch categorization error"
            className="p-1 text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}

    {/* Batch feedback message */}
    {batchMessage && (
      <div className="p-3 bg-emerald-950/40 border border-emerald-800/50 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{batchMessage}</span>
      </div>
    )}

    {/* Virtualized Defect Sub-Filters Navigation & Quick Search */}
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
      <div className="flex-1 min-w-0" data-virtualized-nav="true">
        <Grid<UncatNavCellExtraProps>
          columnCount={uncatNavItems.length}
          columnWidth={getUncatNavColWidth}
          columnKey={getUncatNavColKey}
          rowCount={1}
          rowHeight={34}
          cellComponent={UncatNavCell}
          cellProps={uncatNavCellProps}
          defaultHeight={38}
          defaultWidth={480}
          overscanCount={3}
          style={{ height: 40, width: '100%' }}
        />
      </div>

      <div className="relative min-w-[200px] shrink-0">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
        <input
          type="text"
          value={uncatSearchQuery}
          onChange={(e) => onChangeUncatSearchQuery(e.target.value)}
          placeholder="Filter by title or path..."
          className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-3 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
        />
      </div>
    </div>

    {/* Unimported Unsorted / Staging Folders Diagnostic Notice */}
    {unimportedUnsorted.fileNodes.length > 0 && (
      <div className="p-3.5 rounded-xl bg-orange-950/30 border border-orange-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-orange-300">
            <FolderOpen className="w-4 h-4 text-orange-400 shrink-0" />
            <span>
              {unimportedUnsorted.fileNodes.length} Unimported Media File(s) Detected in Unsorted / Staging Folders
            </span>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            These files sit in {unimportedUnsorted.folderPaths.slice(0, 3).map((p) => `"${p}"`).join(', ')}
            {unimportedUnsorted.folderPaths.length > 3 ? ` (+${unimportedUnsorted.folderPaths.length - 3} more)` : ''} and were excluded by default because the Folder Classifier assigns <span className="font-mono text-orange-300">Unsorted / Staging</span> below its auto-import threshold.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onImportUnsortedFromTree}
            className="px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <FolderSync className="w-3.5 h-3.5" />
            <span>Import {unimportedUnsorted.fileNodes.length} Unsorted</span>
          </button>
          {onOpenClassifierModal && (
            <button
              type="button"
              onClick={() => {
                onCloseModal();
                onOpenClassifierModal();
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
            >
              Folder Classifier
            </button>
          )}
        </div>
      </div>
    )}

    {/* Items List */}
    {filteredUncategorized.length === 0 ? (
      <div className="p-8 text-center bg-slate-900/50 border border-slate-800 rounded-xl space-y-3">
        <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
        <div className="text-xs font-bold text-white">No uncategorized items found matching this filter!</div>
        <p className="text-[11px] text-slate-400 max-w-xl mx-auto">
          {unimportedUnsorted.fileNodes.length > 0
            ? `Your active library has 0 uncategorized records matching ${uncatCategoryLabel}, but ${unimportedUnsorted.fileNodes.length} file(s) in Unsorted / Staging folders have not been imported yet. Click "Import ${unimportedUnsorted.fileNodes.length} Unsorted" above to queue them for Web Search categorization.`
            : sambaTree.length === 0
            ? `All ${mediaLibraryCount} active library item(s) matching this view currently have genres, synopses, and artwork. No Samba or local folder scan tree is loaded yet — scan a share or import files to inspect new unsorted/uncategorized media here.`
            : `All ${mediaLibraryCount} items matching this view in your active library currently have genres, synopses, and artwork.`}
        </p>
        {mediaLibraryCount > 0 && !showAllLibraryInUncat && (
          <button
            type="button"
            onClick={onShowAllLibraryInUncat}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-white text-xs font-semibold border border-slate-700 transition cursor-pointer"
          >
            Show All Library Items for Re-Categorization ({mediaLibraryCount})
          </button>
        )}
      </div>
    ) : (
      <div className="space-y-2.5">
        {showAllLibraryInUncat && (
          <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-indigo-950/40 border border-indigo-800/50 text-[11px] text-indigo-200">
            <span>Showing all {mediaLibraryCount} library items for optional re-categorization.</span>
            <button
              type="button"
              onClick={onShowUncatOnly}
              className="text-indigo-300 hover:text-white font-semibold underline cursor-pointer"
            >
              Uncategorized only ({incompleteCount})
            </button>
          </div>
        )}
        <List<UncategorizedRowExtraProps>
          listRef={uncatListRef}
          rowCount={filteredUncategorized.length}
          rowHeight={dynamicUncatRowHeight}
          rowComponent={UncategorizedMediaRow}
          rowProps={uncatRowProps}
          rowKey={getUncatRowKey}
          defaultHeight={400}
          overscanCount={5}
          style={{
            height: Math.min(420, Math.max(108, filteredUncategorized.length * 88)),
            width: '100%',
          }}
        />
      </div>
    )}
  </div>
);
