import React from 'react';
import {
  Compass,
  ChevronRight,
  HardDrive,
  Folder,
  FileVideo,
  RotateCw,
  Sparkles,
  Download,
  Plus,
  FolderInput,
  Trash2,
} from 'lucide-react';
import { BreadcrumbSegment } from '../../utils/sambaExplorerHelpers';
import { PathHealthScoreIndicator } from './PathHealthScoreIndicator';

interface SambaBreadcrumbAndBulkToolbarProps {
  breadcrumbSegments: BreadcrumbSegment[];
  activeBreadcrumbSegment?: BreadcrumbSegment;
  activeBreadcrumbFolderLabel: string;
  currentFolderConfiguredDepth: number;
  currentDepthLimit: number;
  isSyncing: boolean;
  isQuickSyncing: boolean;
  onBreadcrumbClick: (segment: BreadcrumbSegment) => void;
  onUpdateFolderDepth: (depth: number) => void;
  onSyncActiveBreadcrumbFolder: () => void;
  selectedCount: number;
  isBulkEnriching: boolean;
  isBulkDownloading: boolean;
  onSelectAllNodes: () => void;
  onClearSelection: () => void;
  onBulkMetadataEnrichment: () => void;
  onBulkDownloadArtifacts: () => void;
  onBulkAddToLibrary: () => void;
  onOpenMoveModal: () => void;
  onBulkDelete: () => void;
}

export const SambaBreadcrumbAndBulkToolbar: React.FC<SambaBreadcrumbAndBulkToolbarProps> = ({
  breadcrumbSegments,
  activeBreadcrumbSegment,
  activeBreadcrumbFolderLabel,
  currentFolderConfiguredDepth,
  currentDepthLimit,
  isSyncing,
  isQuickSyncing,
  onBreadcrumbClick,
  onUpdateFolderDepth,
  onSyncActiveBreadcrumbFolder,
  selectedCount,
  isBulkEnriching,
  isBulkDownloading,
  onSelectAllNodes,
  onClearSelection,
  onBulkMetadataEnrichment,
  onBulkDownloadArtifacts,
  onBulkAddToLibrary,
  onOpenMoveModal,
  onBulkDelete,
}) => {
  return (
    <>
      {/* Interactive Breadcrumb Navigation Trail & Per-Folder Sync-All Control Bar */}
      <div className="mb-3 p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2.5 shadow-inner">
        <div className="flex items-center gap-1.5 overflow-x-auto text-xs font-mono text-slate-300 scrollbar-none py-0.5">
          <span className="text-slate-500 text-[10px] uppercase font-bold shrink-0 mr-1 flex items-center gap-1">
            <Compass className="w-3.5 h-3.5 text-indigo-400" />
            <span>Trail:</span>
          </span>
          {breadcrumbSegments.map((segment, idx) => {
            const isLast = idx === breadcrumbSegments.length - 1;
            return (
              <React.Fragment key={segment.path || `root-${idx}`}>
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                <button
                  type="button"
                  onClick={() => onBreadcrumbClick(segment)}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className={`px-2.5 py-1 rounded-lg transition-all duration-200 ease-out flex items-center gap-1.5 cursor-pointer shrink-0 font-medium animate-breadcrumb-slide shadow-xs ${
                    isLast
                      ? 'bg-indigo-600/40 text-indigo-100 border border-indigo-500/50 font-bold ring-1 ring-indigo-500/30'
                      : 'hover:bg-slate-800/90 text-slate-300 hover:text-white border border-transparent hover:border-slate-700/60'
                  }`}
                  title={segment.isRoot ? 'Jump to Share Root' : `Jump to directory: ${segment.label}`}
                >
                  {segment.isRoot ? (
                    <HardDrive className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  ) : segment.isFolder ? (
                    <Folder className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <FileVideo className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  )}
                  <span>{segment.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs flex-wrap">
          <div className="flex items-center gap-2 font-mono text-[11px] truncate flex-wrap">
            <span className="text-slate-400">Trail Folder:</span>
            <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-200 border border-indigo-500/40 font-bold truncate max-w-xs">
              {activeBreadcrumbFolderLabel}
            </span>
            {activeBreadcrumbSegment?.path && (
              <PathHealthScoreIndicator path={activeBreadcrumbSegment.path} size="sm" />
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700/80 px-2.5 py-1 rounded-lg shadow-xs">
              <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <label
                htmlFor="samba-folder-scan-depth-override"
                className="text-[11px] text-slate-300 font-mono font-medium shrink-0"
              >
                scan-depth:
              </label>
              <input
                id="samba-folder-scan-depth-override"
                type="number"
                min={1}
                max={60}
                value={currentFolderConfiguredDepth}
                onChange={(e) => {
                  const val = Math.max(1, Math.min(60, Number(e.target.value) || 15));
                  onUpdateFolderDepth(val);
                }}
                className="w-14 bg-slate-950 border border-slate-700 text-cyan-300 font-mono text-xs font-bold rounded px-1.5 py-0.5 text-center focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/50"
                title="Override scan-depth for current folder path: Custom depth limit passed directly into performFastScan"
              />
              <span className="text-[10px] text-slate-500 font-mono">levels</span>

              {currentFolderConfiguredDepth !== currentDepthLimit && (
                <span className="px-1.5 py-0.2 rounded bg-amber-950/80 text-amber-300 text-[9px] font-bold border border-amber-500/40 shrink-0">
                  Override
                </span>
              )}
            </div>

            <button
              type="button"
              id="samba-breadcrumb-sync-all-btn"
              onClick={onSyncActiveBreadcrumbFolder}
              disabled={isSyncing || isQuickSyncing}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 via-emerald-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-semibold text-xs shadow-md transition cursor-pointer disabled:opacity-50 select-none"
              title={`Trigger recursive 'Sync-All' scan for folder '${activeBreadcrumbFolderLabel}' with custom depth ${currentFolderConfiguredDepth} passed to performFastScan`}
            >
              <RotateCw className={`w-3.5 h-3.5 text-emerald-300 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>
                Sync-All ({activeBreadcrumbSegment?.isRoot ? 'Share Root' : activeBreadcrumbSegment?.label})
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action Toolbar */}
      {selectedCount > 0 && (
        <div className="mb-3 p-3 bg-gradient-to-r from-indigo-950/90 via-slate-900 to-indigo-950/90 border border-indigo-500/40 rounded-xl flex items-center justify-between gap-3 flex-wrap shadow-lg animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-bold text-[11px] shadow-xs">
              {selectedCount} Selected
            </span>
            <button
              onClick={onSelectAllNodes}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer border border-slate-700"
            >
              Select All
            </button>
            <button
              onClick={onClearSelection}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer border border-slate-700"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onBulkMetadataEnrichment}
              disabled={isBulkEnriching}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm disabled:opacity-50"
              title="Bulk sweep and enrich metadata for selected items from fallback scraper providers"
            >
              <Sparkles className={`w-3.5 h-3.5 text-teal-200 ${isBulkEnriching ? 'animate-pulse' : ''}`} />
              <span>Enrich Metadata</span>
            </button>

            <button
              onClick={onBulkDownloadArtifacts}
              disabled={isBulkDownloading}
              className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm disabled:opacity-50"
              title="Bulk package and download XML NFOs, folders, cover artwork, and subtitle templates as a single ZIP archive"
            >
              <Download className="w-3.5 h-3.5 text-violet-200" />
              <span>Download Artifacts (ZIP)</span>
            </button>

            <button
              onClick={onBulkAddToLibrary}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              title="Add selected nodes to Media Library"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add to Library</span>
            </button>

            <button
              onClick={onOpenMoveModal}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              title="Move selected items to a target directory in the share"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Move</span>
            </button>

            <button
              onClick={onBulkDelete}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              title="Delete selected nodes from tree view"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
};
