import React, { Suspense, lazy } from 'react';
import {
  DeepRefreshJobState,
  LastScanSummary,
  MediaMetadata,
  MediaScanExtensionConfig,
  SambaConfig,
  SambaShareNode,
  SyncLog,
} from '../../types';
import {
  BreadcrumbSegment,
  SambaSortField,
  SambaSortOrder,
  ScanPerformanceMetrics,
} from '../../utils/sambaExplorerHelpers';
import { SubtitleScanResult } from '../../utils/subtitleHelpers';
import { SambaStorageSummaryDashboard } from '../SambaStorageSummaryDashboard';
import { DiscoveredFilesInspector } from '../DiscoveredFilesInspector';
import { ConsoleLogSection } from '../ConsoleLogSection';
import { MediaExtensionManager } from '../MediaExtensionManager';
import { ThumbnailCacheBar } from '../ThumbnailCacheBar';
import { LastScanSummaryCard } from '../LastScanSummaryCard';
import { thumbnailStorage } from '../../utils/thumbnailStorage';
import { downloadBulkMediaBundlesZip } from '../../utils/zipDownloader';
import { SambaSyncProgressBanner, type SambaScanProgressInfo } from './SambaSyncProgressBanner';
import { SambaPerformanceBanner } from './SambaPerformanceBanner';
import { SambaNodeDetailsCard } from './SambaNodeDetailsCard';
import { SambaSubTabBar, type SambaExplorerSubTab } from './SambaSubTabBar';
import { SambaDirectoryTreePanel } from './SambaDirectoryTreePanel';
import {
  countTotalFilesInFolder,
  countTotalFoldersInFolder,
} from './sambaTreeUtils';

const SambaTreemap = lazy(() =>
  import('../SambaTreemap').then((m) => ({ default: m.SambaTreemap }))
);
const SambaVolumeHealthCard = lazy(() =>
  import('../SambaVolumeHealthCard').then((m) => ({ default: m.SambaVolumeHealthCard }))
);

export interface SambaExplorerWorkspaceProps {
  sambaConfig: SambaConfig;
  setSambaConfig?: React.Dispatch<React.SetStateAction<SambaConfig>>;
  sambaTree: SambaShareNode[];
  normalizedSambaTree: SambaShareNode[];
  filteredSambaTree: SambaShareNode[];
  syncLogs: SyncLog[];
  setSyncLogs?: React.Dispatch<React.SetStateAction<SyncLog[]>>;
  isSyncing: boolean;
  isQuickSyncing: boolean;
  isImporting: boolean;
  isSafeScan: boolean;
  scanProgress: SambaScanProgressInfo | null;
  internalLastScanSummary: LastScanSummary | null;
  isLastScanSummaryDismissed: boolean;
  onDismissLastScanSummary: () => void;
  onSyncSamba?: (customScanPath?: string, depthLimit?: number) => Promise<void>;
  customScanPath: string;
  currentDepthLimit: number;
  activeSubTab: SambaExplorerSubTab;
  onChangeSubTab: (tab: SambaExplorerSubTab) => void;
  activeExtConfig: MediaScanExtensionConfig;
  onUpdateExtConfig: (config: MediaScanExtensionConfig) => void;
  activeFilterExtension: string | null;
  onSelectFilterExtension: (ext: string | null) => void;
  discoveredExtensionCounts: Record<string, number>;
  selectedNode: SambaShareNode | null;
  onSelectNode: (node: SambaShareNode) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onPopulateMediaLibrary?: () => void;
  onRefreshSamba: () => void;
  onSetCopyToast: (msg: string | null) => void;
  performanceMetrics: ScanPerformanceMetrics;
  networkLatencyMs: number | null;
  isProbingLatency: boolean;
  onProbeNetworkLatency: () => void;
  onRetryAllFailed: () => void;
  onExecuteDeepRefresh: () => void;
  isDeepRefreshing: boolean;
  deepRefreshJobState: DeepRefreshJobState | null;
  metadataMissingItems: Array<{ node: SambaShareNode }>;
  totalSubtitlesFoundCount: number;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
  breadcrumbSegments: BreadcrumbSegment[];
  activeBreadcrumbSegment: BreadcrumbSegment | undefined;
  activeBreadcrumbFolderLabel: string;
  activeBreadcrumbFolderPath: string;
  currentFolderConfiguredDepth: number;
  onBreadcrumbClick: (seg: BreadcrumbSegment) => void;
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
  onChangeTreeSearchQuery: (q: string) => void;
  sortField: SambaSortField;
  sortOrder: SambaSortOrder;
  onChangeSort: (f: SambaSortField, o: SambaSortOrder) => void;
  foldersFirst: boolean;
  onToggleFoldersFirst: () => void;
  treeMatchCount: number;
  expandedFolderIds: Record<string, boolean>;
  matchingNodeIds: Set<string>;
  subtitleAvailabilityMap: Map<string, SubtitleScanResult>;
  downloadStates: Record<string, 'pending' | 'downloading' | 'cached' | 'error'>;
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
  getMountPath: (pathStr: string) => string;
  onOpenQuickRename: (node: SambaShareNode) => void;
}

export const SambaExplorerWorkspace: React.FC<SambaExplorerWorkspaceProps> = (props) => {
  const {
    sambaConfig,
    setSambaConfig,
    sambaTree,
    normalizedSambaTree,
    filteredSambaTree,
    syncLogs,
    setSyncLogs,
    isSyncing,
    isQuickSyncing,
    isImporting,
    isSafeScan,
    scanProgress,
    internalLastScanSummary,
    isLastScanSummaryDismissed,
    onDismissLastScanSummary,
    onSyncSamba,
    customScanPath,
    currentDepthLimit,
    activeSubTab,
    onChangeSubTab,
    activeExtConfig,
    onUpdateExtConfig,
    activeFilterExtension,
    onSelectFilterExtension,
    discoveredExtensionCounts,
    selectedNode,
    onSelectNode,
    onOpenDetails,
    onOpenInNfoStudio,
    onPopulateMediaLibrary,
    onRefreshSamba,
    onSetCopyToast,
    performanceMetrics,
    networkLatencyMs,
    isProbingLatency,
    onProbeNetworkLatency,
    onRetryAllFailed,
    onExecuteDeepRefresh,
    isDeepRefreshing,
    deepRefreshJobState,
    metadataMissingItems,
    totalSubtitlesFoundCount,
    isPreviewMode,
    onTogglePreviewMode,
    breadcrumbSegments,
    activeBreadcrumbSegment,
    activeBreadcrumbFolderLabel,
    currentFolderConfiguredDepth,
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
    expandedFolderIds,
    matchingNodeIds,
    subtitleAvailabilityMap,
    downloadStates,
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
    getMountPath,
    onOpenQuickRename,
  } = props;

  return (
    <>
      {(isSyncing || isQuickSyncing || isImporting || scanProgress) && (
        <SambaSyncProgressBanner
          isSyncing={isSyncing}
          isQuickSyncing={isQuickSyncing}
          isImporting={isImporting}
          isSafeScan={isSafeScan}
          scanProgress={scanProgress}
        />
      )}

      {internalLastScanSummary && !isLastScanSummaryDismissed && (
        <LastScanSummaryCard
          summary={internalLastScanSummary}
          onDismiss={onDismissLastScanSummary}
          onReSync={() => onSyncSamba?.(customScanPath || undefined, currentDepthLimit)}
          isSyncing={isSyncing}
          onInspectFiles={() => onChangeSubTab('files')}
        />
      )}

      <Suspense fallback={<div className="h-24 mb-4 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse" />}>
        <SambaVolumeHealthCard
          sambaConfig={sambaConfig}
          sambaTree={sambaTree}
          isScanningOrSyncing={isSyncing}
          className="mb-4"
        />
      </Suspense>

      <MediaExtensionManager
        config={activeExtConfig}
        onChangeConfig={onUpdateExtConfig}
        activeFilterExtension={activeFilterExtension}
        onSelectFilterExtension={onSelectFilterExtension}
        discoveredExtensionCounts={discoveredExtensionCounts}
        onTriggerScan={() => onSyncSamba?.(customScanPath || undefined)}
      />

      {activeSubTab !== 'storage' && (
        <SambaStorageSummaryDashboard sambaTree={sambaTree} onOpenDetails={onOpenDetails} defaultExpanded={false} />
      )}

      <SambaSubTabBar activeSubTab={activeSubTab} onChangeSubTab={onChangeSubTab} />

      {activeSubTab === 'files' && (
        <DiscoveredFilesInspector
          sambaTree={normalizedSambaTree}
          onSelectNode={(node) => {
            onSelectNode(node);
            if (node.matchedMedia) onOpenDetails(node.matchedMedia);
          }}
          onSyncTrigger={() => onSyncSamba?.(customScanPath || undefined)}
          onPopulateMediaLibrary={onPopulateMediaLibrary}
          isImporting={isImporting}
        />
      )}

      {activeSubTab === 'logs' && (
        <ConsoleLogSection
          logs={syncLogs}
          onClearLogs={setSyncLogs ? () => setSyncLogs([]) : undefined}
          onRetryAllFailed={onRetryAllFailed}
          onDeepRefresh={onExecuteDeepRefresh}
          isDeepRefreshing={isDeepRefreshing}
          deepRefreshJobState={deepRefreshJobState}
          metadataMissingCount={metadataMissingItems.length}
          metadataMissingSeries={metadataMissingItems.map((m) => ({
            id: m.node.id,
            name: m.node.name,
            path: m.node.path,
          }))}
        />
      )}

      {activeSubTab === 'storage' && (
        <div className="space-y-6">
          <Suspense fallback={<div className="h-72 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse" />}>
            <SambaTreemap sambaTree={sambaTree} />
          </Suspense>
          <SambaStorageSummaryDashboard sambaTree={sambaTree} onOpenDetails={onOpenDetails} defaultExpanded={true} />
        </div>
      )}

      {activeSubTab === 'explorer' && (
        <>
          <SambaPerformanceBanner
            sambaConfig={sambaConfig}
            setSambaConfig={setSambaConfig}
            performanceMetrics={performanceMetrics}
            networkLatencyMs={networkLatencyMs}
            isProbingLatency={isProbingLatency}
            onProbeNetworkLatency={onProbeNetworkLatency}
            onHostPathSaved={(hostPath) => {
              onSetCopyToast(`Host Path updated: ${hostPath}`);
              setTimeout(() => onSetCopyToast(null), 3000);
              onRefreshSamba();
            }}
          />

          <DiscoveredFilesInspector
            sambaTree={sambaTree}
            onSelectNode={(node) => {
              onSelectNode(node);
              if (node.matchedMedia) onOpenDetails(node.matchedMedia);
            }}
            onSyncTrigger={() => onSyncSamba?.(customScanPath || undefined)}
            onPopulateMediaLibrary={onPopulateMediaLibrary}
            isImporting={isImporting}
          />

          <ThumbnailCacheBar sambaTree={sambaTree} onSelectNode={(node) => onSelectNode(node)} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <SambaDirectoryTreePanel
              sambaConfig={sambaConfig}
              totalSubtitlesFoundCount={totalSubtitlesFoundCount}
              isPreviewMode={isPreviewMode}
              onTogglePreviewMode={onTogglePreviewMode}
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
              selectedNodeIds={selectedNodeIds}
              isBulkEnriching={isBulkEnriching}
              isBulkDownloading={isBulkDownloading}
              onSelectAllNodes={onSelectAllNodes}
              onClearSelection={onClearSelection}
              onBulkMetadataEnrichment={onBulkMetadataEnrichment}
              onBulkDownloadArtifacts={onBulkDownloadArtifacts}
              onBulkAddToLibrary={onBulkAddToLibrary}
              onOpenMoveModal={onOpenMoveModal}
              onBulkDelete={onBulkDelete}
              treeSearchQuery={treeSearchQuery}
              onChangeTreeSearchQuery={onChangeTreeSearchQuery}
              sortField={sortField}
              sortOrder={sortOrder}
              onChangeSort={onChangeSort}
              foldersFirst={foldersFirst}
              onToggleFoldersFirst={onToggleFoldersFirst}
              treeMatchCount={treeMatchCount}
              filteredSambaTree={filteredSambaTree}
              expandedFolderIds={expandedFolderIds}
              selectedNodeId={selectedNode?.id ?? null}
              activeFilterExtension={activeFilterExtension}
              matchingNodeIds={matchingNodeIds}
              subtitleAvailabilityMap={subtitleAvailabilityMap}
              downloadStates={downloadStates}
              onSelectNode={onSelectNode}
              onToggleFolder={onToggleFolder}
              onContextMenu={onContextMenu}
              onFolderMouseEnter={onFolderMouseEnter}
              onFolderMouseMove={onFolderMouseMove}
              onFolderMouseLeave={onFolderMouseLeave}
              onTreeScroll={onTreeScroll}
              onToggleNodeSelection={onToggleNodeSelection}
              onCleanNodePath={onCleanNodePath}
              onTriggerFileDownload={onTriggerFileDownload}
              onOpenSanitizationHistory={onOpenSanitizationHistory}
              countTotalFilesInFolder={countTotalFilesInFolder}
              countTotalFoldersInFolder={countTotalFoldersInFolder}
            />

            <div className="lg:col-span-5 space-y-6">
              <SambaNodeDetailsCard
                selectedNode={selectedNode}
                getMountPath={getMountPath}
                onCleanNodePath={onCleanNodePath}
                subtitleAvailabilityMap={subtitleAvailabilityMap}
                onOpenDetails={onOpenDetails}
                onOpenInNfoStudio={onOpenInNfoStudio}
                onRecacheThumbnail={(node) => {
                  thumbnailStorage.resolveForNode(node);
                  onSelectNode({ ...node });
                }}
                onDownloadBundleZip={downloadBulkMediaBundlesZip}
                onOpenQuickRename={onOpenQuickRename}
              />
              <ConsoleLogSection logs={syncLogs} onRetryAllFailed={onRetryAllFailed} />
            </div>
          </div>
        </>
      )}
    </>
  );
};
