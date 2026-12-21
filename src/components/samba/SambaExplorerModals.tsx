import React, { Suspense, lazy } from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { MediaMetadata, SambaConfig, SambaShareNode } from '../../types';
import type { SubtitleScanResult } from '../../utils/subtitleHelpers';
import type { PathDiagnosticsTab } from '../PathDiagnosticsHubModal';
import { ErrorBoundary } from '../ErrorBoundary';
import { ConfirmDialog } from '../ConfirmDialog';
import { SambaFolderPreviewCard } from './SambaFolderPreviewCard';
import { SambaNodeContextMenu } from './SambaNodeContextMenu';
import { SambaQuickRenameModal } from './SambaQuickRenameModal';
import { SambaBulkMoveModal } from './SambaBulkMoveModal';
import { getFolderPreviewFiles, countTotalFilesInFolder } from './sambaTreeUtils';

const BatchRenamerModal = lazy(() =>
  import('../BatchRenamerModal').then((m) => ({ default: m.BatchRenamerModal }))
);
const ScanResultsOverlay = lazy(() =>
  import('../ScanResultsOverlay').then((m) => ({ default: m.ScanResultsOverlay }))
);
const PathDiagnosticsHubModal = lazy(() =>
  import('../PathDiagnosticsHubModal').then((m) => ({ default: m.PathDiagnosticsHubModal }))
);
const SanitizationHistoryPanel = lazy(() =>
  import('../SanitizationHistoryPanel').then((m) => ({ default: m.SanitizationHistoryPanel }))
);

export interface SambaScanStatsData {
  totalScanned: number;
  parsedSuccessfully: number;
  missingMetadata: number;
  errorsCount: number;
  errorList: string[];
  missingMetadataItems: Array<{ name: string; path: string; reason: string }>;
}

export interface SambaExplorerModalsProps {
  sambaConfig: SambaConfig;
  sambaTree: SambaShareNode[];
  normalizedSambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  isBatchRenamerOpen: boolean;
  onCloseBatchRenamer: () => void;
  isPreviewMode: boolean;
  hoveredFolder: { node: SambaShareNode; x: number; y: number } | null;
  contextMenu: { visible: boolean; x: number; y: number; node: SambaShareNode | null };
  onCloseContextMenu: () => void;
  subtitleAvailabilityMap: Map<string, SubtitleScanResult>;
  onDeepRefreshSingleSeries: (node: SambaShareNode) => void;
  onToggleFlagMetadataMissing: (node: SambaShareNode) => void;
  onOpenQuickRename: (node: SambaShareNode) => void;
  onCopyPath: (node: SambaShareNode) => void;
  onSelectNode: (node: SambaShareNode) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  isRenameModalOpen: boolean;
  renamingNode: SambaShareNode | null;
  getMountPath: (pathStr: string) => string;
  renameInputVal: string;
  onChangeRenameInput: (val: string) => void;
  isRenameSubmitting: boolean;
  renameFeedback: { type: 'success' | 'error'; message: string } | null;
  onCloseRenameModal: () => void;
  onExecuteQuickRename: () => void;
  copyToast: string | null;
  deepRefreshToast: string | null;
  showStatsOverlay: boolean;
  statsData: SambaScanStatsData | null;
  onCloseStatsOverlay: () => void;
  isMoveModalOpen: boolean;
  selectedNodeIds: Set<string>;
  targetMoveFolder: SambaShareNode | null;
  onSelectTargetMoveFolder: (folder: SambaShareNode | null) => void;
  onCloseMoveModal: () => void;
  onConfirmBulkMove: () => void;
  isSanitizationHistoryOpen: boolean;
  onCloseSanitizationHistory: () => void;
  activePathDiagTab: PathDiagnosticsTab | null;
  onClosePathDiagnostics: () => void;
  debugSelectedPath: string;
  verboseSelectedPath: string;
  customScanPath: string;
  isBulkDeleteConfirmOpen: boolean;
  onConfirmBulkDelete: () => void;
  onCancelBulkDelete: () => void;
  isGenerateLibraryConfirmOpen: boolean;
  isGeneratingLibrary: boolean;
  onConfirmGenerateLibrary: () => void;
  onCancelGenerateLibrary: () => void;
}

export const SambaExplorerModals: React.FC<SambaExplorerModalsProps> = ({
  sambaConfig,
  sambaTree,
  normalizedSambaTree,
  setSambaTree,
  isBatchRenamerOpen,
  onCloseBatchRenamer,
  isPreviewMode,
  hoveredFolder,
  contextMenu,
  onCloseContextMenu,
  subtitleAvailabilityMap,
  onDeepRefreshSingleSeries,
  onToggleFlagMetadataMissing,
  onOpenQuickRename,
  onCopyPath,
  onSelectNode,
  onOpenDetails,
  isRenameModalOpen,
  renamingNode,
  getMountPath,
  renameInputVal,
  onChangeRenameInput,
  isRenameSubmitting,
  renameFeedback,
  onCloseRenameModal,
  onExecuteQuickRename,
  copyToast,
  deepRefreshToast,
  showStatsOverlay,
  statsData,
  onCloseStatsOverlay,
  isMoveModalOpen,
  selectedNodeIds,
  targetMoveFolder,
  onSelectTargetMoveFolder,
  onCloseMoveModal,
  onConfirmBulkMove,
  isSanitizationHistoryOpen,
  onCloseSanitizationHistory,
  activePathDiagTab,
  onClosePathDiagnostics,
  debugSelectedPath,
  verboseSelectedPath,
  customScanPath,
  isBulkDeleteConfirmOpen,
  onConfirmBulkDelete,
  onCancelBulkDelete,
  isGenerateLibraryConfirmOpen,
  isGeneratingLibrary,
  onConfirmGenerateLibrary,
  onCancelGenerateLibrary,
}) => {
  const shareFallback = `/Volumes/${sambaConfig.share || 'media'}`;

  return (
    <>
      {isBatchRenamerOpen && (
        <ErrorBoundary tabName="Batch Renamer">
          <Suspense fallback={null}>
            <BatchRenamerModal
              isOpen={isBatchRenamerOpen}
              onClose={onCloseBatchRenamer}
              nodes={sambaTree}
              onApplyRename={(renamedMap) => {
                const updateTreeNames = (nodes: SambaShareNode[]): SambaShareNode[] => {
                  return nodes.map((n) => {
                    const newName = renamedMap[n.id];
                    return {
                      ...n,
                      name: newName || n.name,
                      children: n.children ? updateTreeNames(n.children) : undefined,
                    };
                  });
                };
                setSambaTree(updateTreeNames(sambaTree));
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {isPreviewMode && hoveredFolder && (
        <SambaFolderPreviewCard
          node={hoveredFolder.node}
          x={hoveredFolder.x}
          y={hoveredFolder.y}
          previewFiles={getFolderPreviewFiles(hoveredFolder.node)}
          totalFiles={countTotalFilesInFolder(hoveredFolder.node)}
        />
      )}

      {contextMenu.visible && contextMenu.node && (
        <SambaNodeContextMenu
          node={contextMenu.node}
          x={contextMenu.x}
          y={contextMenu.y}
          subtitleCount={
            (
              subtitleAvailabilityMap.get(contextMenu.node.id) ||
              subtitleAvailabilityMap.get(contextMenu.node.path)
            )?.count || 0
          }
          onDeepRefresh={onDeepRefreshSingleSeries}
          onToggleFlagMissing={onToggleFlagMetadataMissing}
          onQuickRename={onOpenQuickRename}
          onCopyPath={onCopyPath}
          onInspect={(node) => {
            onSelectNode(node);
            if (node.matchedMedia) {
              onOpenDetails(node.matchedMedia);
            }
            onCloseContextMenu();
          }}
        />
      )}

      <SambaQuickRenameModal
        isOpen={Boolean(isRenameModalOpen && renamingNode)}
        currentLocation={renamingNode ? getMountPath(renamingNode.path) : ''}
        inputValue={renameInputVal}
        onChangeInput={onChangeRenameInput}
        isSubmitting={isRenameSubmitting}
        feedback={renameFeedback}
        onClose={onCloseRenameModal}
        onConfirm={onExecuteQuickRename}
      />

      {copyToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 border border-indigo-500/50 text-indigo-200 px-4 py-2.5 rounded-xl shadow-2xl text-xs font-mono flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{copyToast}</span>
        </div>
      )}

      {deepRefreshToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-purple-950/95 border border-purple-500/60 text-purple-100 px-4 py-3 rounded-xl shadow-2xl text-xs font-mono flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-2">
          <Sparkles className="w-4 h-4 text-purple-300" />
          <span>{deepRefreshToast}</span>
        </div>
      )}

      {showStatsOverlay && statsData && (
        <ErrorBoundary tabName="Scan Statistics">
          <Suspense fallback={null}>
            <ScanResultsOverlay
              isOpen={showStatsOverlay}
              onClose={onCloseStatsOverlay}
              stats={statsData}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <SambaBulkMoveModal
        isOpen={isMoveModalOpen}
        selectedCount={selectedNodeIds.size}
        selectedNodeIds={selectedNodeIds}
        tree={normalizedSambaTree}
        targetFolder={targetMoveFolder}
        onSelectTarget={onSelectTargetMoveFolder}
        onClose={onCloseMoveModal}
        onConfirm={onConfirmBulkMove}
      />

      {isSanitizationHistoryOpen && (
        <ErrorBoundary tabName="Sanitization History">
          <Suspense fallback={null}>
            <SanitizationHistoryPanel
              isOpen={isSanitizationHistoryOpen}
              onClose={onCloseSanitizationHistory}
              sambaTree={sambaTree}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {activePathDiagTab && (
        <ErrorBoundary tabName="Path Diagnostics">
          <Suspense fallback={null}>
            <PathDiagnosticsHubModal
              isOpen
              initialTab={activePathDiagTab}
              onClose={onClosePathDiagnostics}
              initialPath={
                activePathDiagTab === 'debug'
                  ? debugSelectedPath || customScanPath || shareFallback
                  : verboseSelectedPath || customScanPath || shareFallback
              }
              defaultShare={sambaConfig.share || 'media'}
              sambaTree={sambaTree}
              sambaConfig={sambaConfig}
              setSambaTree={setSambaTree}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      <ConfirmDialog
        isOpen={isBulkDeleteConfirmOpen}
        title="Remove Selected Items"
        message={`Are you sure you want to remove ${selectedNodeIds.size} selected item(s) from the Samba share view?`}
        confirmLabel="Remove Items"
        variant="danger"
        onConfirm={onConfirmBulkDelete}
        onCancel={onCancelBulkDelete}
      />

      <ConfirmDialog
        isOpen={isGenerateLibraryConfirmOpen}
        title="Populate Sample Media Files"
        message="This will create more than 2,500 placeholder folders and sample files inside your configured share folder. Continue only if you want test files written there."
        confirmLabel="Write Sample Files"
        variant="danger"
        isBusy={isGeneratingLibrary}
        onConfirm={onConfirmGenerateLibrary}
        onCancel={onCancelGenerateLibrary}
      />
    </>
  );
};
