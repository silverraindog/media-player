import React from 'react';
import {
  FolderTree,
  Captions,
  Eye,
  EyeOff,
  FolderSearch,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { SambaConfig, SambaShareNode } from '../../types';
import type {
  BreadcrumbSegment,
  SambaSortField,
  SambaSortOrder,
} from '../../utils/sambaExplorerHelpers';
import type { SubtitleScanResult } from '../../utils/subtitleHelpers';
import { SambaBreadcrumbAndBulkToolbar } from './SambaBreadcrumbAndBulkToolbar';
import { SambaTreeSearchAndSortBar } from './SambaTreeSearchAndSortBar';
import { SambaTreeNodeRow } from './SambaTreeNodeRow';

export interface SambaDirectoryTreePanelProps {
  sambaConfig: SambaConfig;
  totalSubtitlesFoundCount: number;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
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
  selectedNodeIds: Set<string>;
  isBulkEnriching: boolean;
  isBulkDownloading: boolean;
  onSelectAllNodes: () => void;
  onClearSelection: () => void;
  onBulkMetadataEnrichment: () => void;
  onBulkDownloadArtifacts: () => void;
  onBulkAddToLibrary: () => void;
  onOpenMoveModal: () => void;
  onBulkDelete: () => void;
  treeSearchQuery: string;
  onChangeTreeSearchQuery: (query: string) => void;
  sortField: SambaSortField;
  sortOrder: SambaSortOrder;
  onChangeSort: (field: SambaSortField, order: SambaSortOrder) => void;
  foldersFirst: boolean;
  onToggleFoldersFirst: () => void;
  treeMatchCount: number;
  filteredSambaTree: SambaShareNode[];
  expandedFolderIds: Record<string, boolean>;
  selectedNodeId: string | null;
  activeFilterExtension: string | null;
  matchingNodeIds: Set<string>;
  subtitleAvailabilityMap: Map<string, SubtitleScanResult>;
  downloadStates: Record<string, 'pending' | 'downloading' | 'cached' | 'error'>;
  onSelectNode: (node: SambaShareNode) => void;
  onToggleFolder: (id: string) => void;
  onContextMenu: (e: React.MouseEvent, node: SambaShareNode) => void;
  onFolderMouseEnter: (node: SambaShareNode, x: number, y: number) => void;
  onFolderMouseMove: (node: SambaShareNode, x: number, y: number) => void;
  onFolderMouseLeave: () => void;
  onTreeScroll: () => void;
  onToggleNodeSelection: (node: SambaShareNode, e: React.MouseEvent) => void;
  onCleanNodePath: (nodeId: string) => void;
  onTriggerFileDownload: (node: SambaShareNode) => void;
  onOpenSanitizationHistory: () => void;
  countTotalFilesInFolder: (node: SambaShareNode) => number;
  countTotalFoldersInFolder: (node: SambaShareNode) => number;
}

export const SambaDirectoryTreePanel: React.FC<SambaDirectoryTreePanelProps> = ({
  sambaConfig,
  totalSubtitlesFoundCount,
  isPreviewMode,
  onTogglePreviewMode,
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
  selectedNodeIds,
  isBulkEnriching,
  isBulkDownloading,
  onSelectAllNodes,
  onClearSelection,
  onBulkMetadataEnrichment,
  onBulkDownloadArtifacts,
  onBulkAddToLibrary,
  onOpenMoveModal,
  onBulkDelete,
  treeSearchQuery,
  onChangeTreeSearchQuery,
  sortField,
  sortOrder,
  onChangeSort,
  foldersFirst,
  onToggleFoldersFirst,
  treeMatchCount,
  filteredSambaTree,
  expandedFolderIds,
  selectedNodeId,
  activeFilterExtension,
  matchingNodeIds,
  subtitleAvailabilityMap,
  downloadStates,
  onSelectNode,
  onToggleFolder,
  onContextMenu,
  onFolderMouseEnter,
  onFolderMouseMove,
  onFolderMouseLeave,
  onTreeScroll,
  onToggleNodeSelection,
  onCleanNodePath,
  onTriggerFileDownload,
  onOpenSanitizationHistory,
  countTotalFilesInFolder,
  countTotalFoldersInFolder,
}) => (
  <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between">
    <div>
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800 gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <FolderTree className="w-4 h-4 text-emerald-400 shrink-0" />
          <h3 className="text-sm font-bold text-white">
            {sambaConfig.enabled === false ? 'Host Path Directory Tree' : 'Samba Directory Tree'}
          </h3>
          {totalSubtitlesFoundCount > 0 && (
            <span
              className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-950/70 border border-teal-500/30 text-[10px] text-teal-300 font-mono shadow-xs"
              title={`${totalSubtitlesFoundCount} files with detected .srt/.sub/.vtt subtitle tracks`}
            >
              <Captions className="w-3 h-3 text-teal-400 shrink-0" />
              <span>{totalSubtitlesFoundCount} Subtitles</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            id="samba-tree-preview-mode-toggle"
            onClick={onTogglePreviewMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              isPreviewMode
                ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/50 hover:bg-cyan-900/60 shadow-xs'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
            }`}
            title="Toggle folder hover filename preview"
          >
            {isPreviewMode ? (
              <Eye className="w-3 h-3 text-cyan-400" />
            ) : (
              <EyeOff className="w-3 h-3 text-slate-500" />
            )}
            <span>Preview Mode: {isPreviewMode ? 'ON' : 'OFF'}</span>
          </button>
          <span className="text-xs text-slate-500 font-mono hidden sm:inline">
            {sambaConfig.enabled === false ? 'HOST DIRECT' : 'SMB 3.1.1'}
          </span>
        </div>
      </div>

      <SambaBreadcrumbAndBulkToolbar
        breadcrumbSegments={breadcrumbSegments}
        activeBreadcrumbSegment={activeBreadcrumbSegment}
        activeBreadcrumbFolderLabel={activeBreadcrumbFolderLabel}
        currentFolderConfiguredDepth={currentFolderConfiguredDepth}
        currentDepthLimit={currentDepthLimit}
        isSyncing={isSyncing}
        isQuickSyncing={isQuickSyncing}
        onBreadcrumbClick={onBreadcrumbClick}
        onUpdateFolderDepth={onUpdateFolderDepth}
        onSyncActiveBreadcrumbFolder={onSyncActiveBreadcrumbFolder}
        selectedCount={selectedNodeIds.size}
        isBulkEnriching={isBulkEnriching}
        isBulkDownloading={isBulkDownloading}
        onSelectAllNodes={onSelectAllNodes}
        onClearSelection={onClearSelection}
        onBulkMetadataEnrichment={onBulkMetadataEnrichment}
        onBulkDownloadArtifacts={onBulkDownloadArtifacts}
        onBulkAddToLibrary={onBulkAddToLibrary}
        onOpenMoveModal={onOpenMoveModal}
        onBulkDelete={onBulkDelete}
      />

      <SambaTreeSearchAndSortBar
        treeSearchQuery={treeSearchQuery}
        onChangeTreeSearchQuery={onChangeTreeSearchQuery}
        sortField={sortField}
        sortOrder={sortOrder}
        onChangeSort={onChangeSort}
        foldersFirst={foldersFirst}
        onToggleFoldersFirst={onToggleFoldersFirst}
        treeMatchCount={treeMatchCount}
        rootItemsCount={filteredSambaTree.length}
      />

      {/* Tree Viewer */}
      <div
        onScroll={onTreeScroll}
        className="bg-slate-950 p-3 rounded-xl border border-slate-800 max-h-[460px] overflow-y-auto space-y-1"
      >
        {filteredSambaTree.length > 0 ? (
          filteredSambaTree.map((rootNode) => (
            <SambaTreeNodeRow
              key={rootNode.id}
              node={rootNode}
              depth={0}
              expandedFolderIds={expandedFolderIds}
              selectedNodeId={selectedNodeId}
              selectedNodeIds={selectedNodeIds}
              activeFilterExtension={activeFilterExtension}
              treeSearchQuery={treeSearchQuery}
              matchingNodeIds={matchingNodeIds}
              subtitleAvailabilityMap={subtitleAvailabilityMap}
              downloadStates={downloadStates}
              isPreviewMode={isPreviewMode}
              onSelectNode={onSelectNode}
              onToggleFolder={onToggleFolder}
              onContextMenu={onContextMenu}
              onFolderMouseEnter={onFolderMouseEnter}
              onFolderMouseMove={onFolderMouseMove}
              onFolderMouseLeave={onFolderMouseLeave}
              onToggleNodeSelection={onToggleNodeSelection}
              onCleanNodePath={onCleanNodePath}
              onTriggerFileDownload={onTriggerFileDownload}
              onOpenSanitizationHistory={onOpenSanitizationHistory}
              countTotalFilesInFolder={countTotalFilesInFolder}
              countTotalFoldersInFolder={countTotalFoldersInFolder}
            />
          ))
        ) : (
          <div className="py-8 text-center space-y-2">
            <FolderSearch className="w-8 h-8 text-slate-600 mx-auto animate-pulse" />
            <p className="text-xs text-slate-400 font-mono font-semibold">
              No files or folders matching "{treeSearchQuery}"
            </p>
            <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
              Verify filename spelling or search for extension types (e.g.,{' '}
              <code className="text-indigo-300">.mkv</code>,{' '}
              <code className="text-indigo-300">.mp4</code>,{' '}
              <code className="text-indigo-300">Series</code>).
            </p>
            <button
              onClick={() => onChangeTreeSearchQuery('')}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-xs font-semibold transition cursor-pointer mt-2 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Filter</span>
            </button>
          </div>
        )}
      </div>
    </div>

    {/* Quick Helper / Status Footer */}
    <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
      <span className="flex items-center gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        <span>Full read/write permissions active</span>
      </span>
      <span className="font-mono text-indigo-400">{sambaConfig.baseMountPath}</span>
    </div>
  </div>
);
