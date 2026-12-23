import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  SambaConfig,
  SambaShareNode,
  SyncLog,
  MediaMetadata,
  MediaScanExtensionConfig,
  LastScanSummary,
} from '../types';
import { normalizeFranchiseHierarchy } from '../utils/franchiseHierarchy';
import { DEFAULT_MEDIA_SCAN_CONFIG, getFileExtension } from '../utils/mediaExtractor';
import { PathHealthScoreIndicator, PathHealthScoreIndicatorProps } from './samba/PathHealthScoreIndicator';
import { type SambaExplorerSubTab } from './samba/SambaSubTabBar';
import { SambaExplorerToolbar } from './samba/SambaExplorerToolbar';
import { SambaExplorerModals } from './samba/SambaExplorerModals';
import { SambaExplorerWorkspace } from './samba/SambaExplorerWorkspace';
import { useSambaScanProgress } from './samba/useSambaScanProgress';
import { useSambaSyncStats } from './samba/useSambaSyncStats';
import { useSambaDiagnostics } from './samba/useSambaDiagnostics';
import { useSambaPathAudit } from './samba/useSambaPathAudit';
import { getMountPathForConfig } from './samba/sambaTreeUtils';
import { useSambaBulkActions } from './samba/useSambaBulkActions';
import { useSambaDeepRefresh } from './samba/useSambaDeepRefresh';
import type { PathDiagnosticsTab } from './PathDiagnosticsHubModal';

import {
  SUBTITLE_EXTENSIONS,
  SubtitleLanguage,
  SubtitleScanResult,
  parseSubtitleLanguage,
  parseAllSubtitleLanguages,
  scanFolderForSubtitles,
  buildSubtitleAvailabilityMap,
} from '../utils/subtitleHelpers';
export type { SubtitleLanguage, SubtitleScanResult };
export {
  SUBTITLE_EXTENSIONS,
  parseSubtitleLanguage,
  parseAllSubtitleLanguages,
  scanFolderForSubtitles,
  buildSubtitleAvailabilityMap,
};

import {
  filterTreeBySearchQuery,
  SambaSortField,
  SambaSortOrder,
  parseFileSizeToBytes,
  sortSambaNodes,
  BreadcrumbSegment,
  ScanPerformanceMetrics,
  getBreadcrumbSegments,
  checkPathDirtyState,
  cleanPathValue,
} from '../utils/sambaExplorerHelpers';
export type {
  SambaSortField,
  SambaSortOrder,
  BreadcrumbSegment,
  ScanPerformanceMetrics,
  PathHealthScoreIndicatorProps,
};
export {
  filterTreeBySearchQuery,
  parseFileSizeToBytes,
  sortSambaNodes,
  getBreadcrumbSegments,
  checkPathDirtyState,
  cleanPathValue,
  PathHealthScoreIndicator,
};

interface SambaExplorerProps {
  sambaConfig: SambaConfig;
  setSambaConfig?: React.Dispatch<React.SetStateAction<SambaConfig>>;
  sambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  syncLogs: SyncLog[];
  setSyncLogs?: React.Dispatch<React.SetStateAction<SyncLog[]>>;
  onOpenDetails: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onRefreshSamba: () => void;
  onSyncSamba?: (customScanPath?: string, depthLimit?: number) => Promise<void>;
  onQuickSync?: () => Promise<void> | void;
  isQuickSyncing?: boolean;
  onOpenClassifierModal?: () => void;
  onPopulateMediaLibrary?: () => void;
  isSyncing?: boolean;
  isImporting?: boolean;
  isMountedInFinder?: boolean;
  mountedVolumeInfo?: unknown;
  extensionConfig?: MediaScanExtensionConfig;
  onUpdateExtensionConfig?: (config: MediaScanExtensionConfig) => void;
  isSafeScan?: boolean;
  onToggleSafeScan?: (enabled: boolean) => void;
  depthLimit?: number;
  onUpdateDepthLimit?: (limit: number) => void;
  lastScanSummary?: LastScanSummary | null;
  onDismissLastScanSummary?: () => void;
}

export const SambaExplorer: React.FC<SambaExplorerProps> = ({
  sambaConfig,
  setSambaConfig,
  sambaTree,
  setSambaTree,
  syncLogs,
  setSyncLogs,
  onOpenDetails,
  onOpenInNfoStudio,
  onRefreshSamba,
  onSyncSamba,
  onQuickSync,
  isQuickSyncing = false,
  onOpenClassifierModal,
  onPopulateMediaLibrary,
  isSyncing = false,
  isImporting = false,
  isMountedInFinder = false,
  extensionConfig,
  onUpdateExtensionConfig,
  isSafeScan = false,
  onToggleSafeScan,
  depthLimit = 30,
  onUpdateDepthLimit,
  lastScanSummary: propsLastScanSummary = null,
  onDismissLastScanSummary,
}) => {
  const [currentDepthLimit, setCurrentDepthLimit] = useState<number>(depthLimit || sambaConfig.depthLimit || 30);
  const [isPathInspectorOpen, setIsPathInspectorOpen] = useState(false);
  const [isIntegrityModalOpen, setIsIntegrityModalOpen] = useState(false);
  const [isSanitizationHistoryOpen, setIsSanitizationHistoryOpen] = useState(false);
  const [isVerboseResolutionOpen, setIsVerboseResolutionOpen] = useState(false);
  const [verboseSelectedPath, setVerboseSelectedPath] = useState<string>('');
  const [isDebugResolutionOpen, setIsDebugResolutionOpen] = useState(false);
  const [debugSelectedPath, setDebugSelectedPath] = useState<string>('');
  const [isDiagnosticsMenuOpen, setIsDiagnosticsMenuOpen] = useState(false);
  const diagnosticsMenuRef = useRef<HTMLDivElement | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<SambaShareNode | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    node: SambaShareNode | null;
  }>({ visible: false, x: 0, y: 0, node: null });

  const closeContextMenu = () => setContextMenu({ visible: false, x: 0, y: 0, node: null });

  const triggerDebugPathResolution = (path: string) => {
    setDebugSelectedPath(path);
    setIsDebugResolutionOpen(true);
  };

  useEffect(() => {
    if (depthLimit !== undefined && depthLimit !== currentDepthLimit) {
      setCurrentDepthLimit(depthLimit);
    }
  }, [depthLimit]);

  const getMountPath = (pathStr: string) => getMountPathForConfig(pathStr, sambaConfig);
  const normalizedSambaTree = useMemo(() => normalizeFranchiseHierarchy(sambaTree), [sambaTree]);

  const diagnostics = useSambaDiagnostics({
    setSambaTree,
    selectedNode,
    setSelectedNode,
    onSyncSamba,
    onRefreshSamba,
    setCopyToast,
    closeContextMenu,
  });

  const syncStats = useSambaSyncStats({
    sambaConfig,
    sambaTree,
    normalizedSambaTree,
    syncLogs,
    isSyncing,
    isSafeScan,
    currentDepthLimit,
    propsLastScanSummary,
    onSyncSamba,
    setCopyToast,
  });

  useSambaPathAudit(sambaTree, sambaConfig);

  const [expandedFolderIds, setExpandedFolderIds] = useState<Record<string, boolean>>({
    'root-movies': true,
    'root-shows': true,
    'root-franchises': true,
    'franchise-battlestar-galactica': true,
    'root-music': true,
    'root-documentaries': true,
    'root-anime': true,
    'root-books': true,
  });
  const [customScanPath, setCustomScanPath] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<SambaExplorerSubTab>('explorer');
  const [isBatchRenamerOpen, setIsBatchRenamerOpen] = useState(false);
  const scanProgress = useSambaScanProgress(isSyncing, isQuickSyncing, isImporting);

  const [treeSearchQuery, setTreeSearchQuery] = useState('');
  const [sortField, setSortField] = useState<SambaSortField>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_sort_field');
      if (saved && ['name', 'size', 'modified', 'type'].includes(saved)) return saved as SambaSortField;
    } catch (err) {
      console.warn('[SambaExplorer] Failed reading sort field preference:', err);
    }
    return 'name';
  });
  const [sortOrder, setSortOrder] = useState<SambaSortOrder>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_sort_order');
      if (saved && ['asc', 'desc'].includes(saved)) return saved as SambaSortOrder;
    } catch (err) {
      console.warn('[SambaExplorer] Failed reading sort order preference:', err);
    }
    return 'asc';
  });
  const [foldersFirst, setFoldersFirst] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_folders_first');
      if (saved !== null) return saved === 'true';
    } catch (err) {
      console.warn('[SambaExplorer] Failed reading foldersFirst preference:', err);
    }
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem('samba_explorer_sort_field', sortField);
      localStorage.setItem('samba_explorer_sort_order', sortOrder);
      localStorage.setItem('samba_explorer_folders_first', String(foldersFirst));
    } catch (err) {
      console.warn('[SambaExplorer] Failed saving sort preferences to localStorage:', err);
    }
  }, [sortField, sortOrder, foldersFirst]);

  const { filteredNodes: rawFilteredSambaTree, matchCount: treeMatchCount, matchingIds: matchingNodeIds } = useMemo(
    () => filterTreeBySearchQuery(normalizedSambaTree, treeSearchQuery),
    [normalizedSambaTree, treeSearchQuery]
  );
  const filteredSambaTree = useMemo(
    () => sortSambaNodes(rawFilteredSambaTree, sortField, sortOrder, foldersFirst),
    [rawFilteredSambaTree, sortField, sortOrder, foldersFirst]
  );

  useEffect(() => {
    if (treeSearchQuery && treeSearchQuery.trim().length > 0) {
      setExpandedFolderIds((prev) => {
        const autoExpanded = { ...prev };
        const expandAll = (nodes: SambaShareNode[]) => {
          nodes.forEach((n) => {
            if (n.type === 'folder') {
              autoExpanded[n.id] = true;
              if (n.children) expandAll(n.children);
            }
          });
        };
        expandAll(filteredSambaTree);
        return autoExpanded;
      });
    }
  }, [treeSearchQuery, filteredSambaTree]);

  const bulkActions = useSambaBulkActions({
    sambaTree,
    setSambaTree,
    filteredSambaTree,
    onPopulateMediaLibrary,
    setCopyToast,
  });

  const breadcrumbSegments = useMemo(
    () => getBreadcrumbSegments(selectedNode, sambaConfig, sambaTree),
    [selectedNode, sambaConfig, sambaTree]
  );
  const activeBreadcrumbSegment = breadcrumbSegments[breadcrumbSegments.length - 1];
  const activeBreadcrumbFolderPath = activeBreadcrumbSegment?.path || '';
  const activeBreadcrumbFolderLabel = activeBreadcrumbSegment?.isRoot
    ? sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${sambaConfig.share || 'media'}`
    : activeBreadcrumbSegment?.label || 'Share Root';
  const currentFolderConfiguredDepth = syncStats.getFolderConfiguredDepth(activeBreadcrumbFolderPath);

  const handleBreadcrumbClick = (segment: BreadcrumbSegment) => {
    if (segment.isRoot || !segment.path) {
      setSelectedNode(null);
      const baseMount = sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${sambaConfig.share || 'media'}`;
      setCopyToast(`Navigated to Share Root: ${baseMount}`);
      setTimeout(() => setCopyToast(null), 2500);
      return;
    }

    const findNodeByPath = (targetPath: string, nodes: SambaShareNode[]): SambaShareNode | null => {
      for (const n of nodes) {
        if (n.path === targetPath || n.name === targetPath || n.id === segment.nodeId) return n;
        if (n.children) {
          const found = findNodeByPath(targetPath, n.children);
          if (found) return found;
        }
      }
      return null;
    };

    const targetNode = findNodeByPath(segment.path, sambaTree);
    if (targetNode) {
      setExpandedFolderIds((prev) => {
        const autoExpanded = { ...prev };
        const parts = (targetNode.path || '').split('/').filter(Boolean);
        let acc = '';
        parts.forEach((p) => {
          acc = acc ? `${acc}/${p}` : p;
          const parent = findNodeByPath(acc, sambaTree);
          if (parent && parent.type === 'folder') autoExpanded[parent.id] = true;
        });
        autoExpanded[targetNode.id] = true;
        return autoExpanded;
      });
      setSelectedNode(targetNode);
      setCopyToast(`Jumped to directory: ${targetNode.name}`);
      setTimeout(() => setCopyToast(null), 2500);
    }
  };

  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(true);
  const [hoveredFolder, setHoveredFolder] = useState<{ node: SambaShareNode; x: number; y: number } | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenu.visible) closeContextMenu();
      if (
        isDiagnosticsMenuOpen &&
        diagnosticsMenuRef.current &&
        !diagnosticsMenuRef.current.contains(e.target as Node)
      ) {
        setIsDiagnosticsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeContextMenu();
        if (isDiagnosticsMenuOpen) setIsDiagnosticsMenuOpen(false);
        if (diagnostics.isRenameModalOpen && !diagnostics.isRenameSubmitting) {
          diagnostics.setIsRenameModalOpen(false);
        }
      }
    };
    window.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu.visible, isDiagnosticsMenuOpen, diagnostics.isRenameModalOpen, diagnostics.isRenameSubmitting]);

  const subtitleAvailabilityMap = useMemo(() => buildSubtitleAvailabilityMap(sambaTree), [sambaTree]);
  const totalSubtitlesFoundCount = useMemo(() => {
    let count = 0;
    subtitleAvailabilityMap.forEach((val) => {
      if (val.hasSubtitles) count++;
    });
    return count;
  }, [subtitleAvailabilityMap]);

  const handleContextMenu = (e: React.MouseEvent, node: SambaShareNode) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedNode(node);
    setContextMenu({ visible: true, x: e.clientX, y: e.clientY, node });
  };

  const handleCopyPath = (node: SambaShareNode) => {
    const fullSmbPath = getMountPath(node.path);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(fullSmbPath);
      setCopyToast(`Copied Samba path: ${node.name}`);
      setTimeout(() => setCopyToast(null), 2500);
    }
    closeContextMenu();
  };

  const [localExtConfig, setLocalExtConfig] = useState<MediaScanExtensionConfig>(DEFAULT_MEDIA_SCAN_CONFIG);
  const activeExtConfig = extensionConfig || localExtConfig;
  const handleUpdateExtConfig = onUpdateExtensionConfig || setLocalExtConfig;
  const [activeFilterExtension, setActiveFilterExtension] = useState<string | null>(null);

  const deepRefresh = useSambaDeepRefresh({
    sambaTree,
    setSambaTree,
    syncLogs,
    setSyncLogs,
    closeContextMenu,
  });

  const discoveredExtensionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const walk = (nodes: SambaShareNode[]) => {
      nodes.forEach((n) => {
        if (n.type === 'file') {
          const ext = getFileExtension(n.name);
          if (ext) counts[ext] = (counts[ext] || 0) + 1;
        }
        if (n.children && n.children.length > 0) walk(n.children);
      });
    };
    walk(sambaTree);
    return counts;
  }, [sambaTree]);

  const toggleFolder = (id: string) => setExpandedFolderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  const handleFolderMouseEnter = (node: SambaShareNode, clientX: number, clientY: number) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => setHoveredFolder({ node, x: clientX, y: clientY }), 120);
  };
  const handleFolderMouseMove = (node: SambaShareNode, clientX: number, clientY: number) => {
    if (hoveredFolder?.node.id === node.id) {
      setHoveredFolder((prev) => (prev ? { ...prev, x: clientX, y: clientY } : null));
    }
  };
  const handleFolderMouseLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setHoveredFolder(null);
  };

  return (
    <div className="space-y-6 flex-1 flex flex-col min-h-0 w-full">
      <SambaExplorerToolbar
        sambaConfig={sambaConfig}
        lastPathError={diagnostics.lastPathError}
        onDismissLastPathError={() => diagnostics.setLastPathError(null)}
        onTriggerDebugPathResolution={triggerDebugPathResolution}
        scanErrors={diagnostics.scanErrors}
        onClearResolvedErrors={diagnostics.handleClearResolved}
        onResolveAllErrors={diagnostics.handleResolveAll}
        onCopyScanErrorPath={diagnostics.handleCopyScanErrorPath}
        onSyncSamba={onSyncSamba}
        verifiedFoldersCount={syncStats.verifiedFoldersCount}
        totalFoldersCount={syncStats.totalFoldersCount}
        syncHealthPercentage={syncStats.syncHealthPercentage}
        isMountedInFinder={isMountedInFinder}
        onOpenClassifierModal={onOpenClassifierModal}
        onOpenBatchRenamer={() => setIsBatchRenamerOpen(true)}
        diagnosticsMenuRef={diagnosticsMenuRef}
        isDiagnosticsMenuOpen={isDiagnosticsMenuOpen}
        onToggleDiagnosticsMenu={() => setIsDiagnosticsMenuOpen((prev) => !prev)}
        onCloseDiagnosticsMenu={() => setIsDiagnosticsMenuOpen(false)}
        onOpenPathInspector={() => setIsPathInspectorOpen(true)}
        onOpenIntegrityModal={() => setIsIntegrityModalOpen(true)}
        onGlobalSanitize={diagnostics.handleGlobalSanitize}
        onOpenSanitizationHistory={() => setIsSanitizationHistoryOpen(true)}
        onOpenVerboseResolution={(p) => {
          setVerboseSelectedPath(p);
          setIsVerboseResolutionOpen(true);
        }}
        isPreviewMode={isPreviewMode}
        onTogglePreviewMode={() => setIsPreviewMode(!isPreviewMode)}
        isSafeScan={isSafeScan}
        onToggleSafeScan={onToggleSafeScan}
        onQuickSync={onQuickSync}
        isQuickSyncing={isQuickSyncing}
        isSyncing={isSyncing}
        sampleLibraryGeneratorEnabled={diagnostics.sampleLibraryGeneratorEnabled}
        isGeneratingLibrary={diagnostics.isGeneratingLibrary}
        onOpenGenerateLibraryConfirm={() => diagnostics.setIsGenerateLibraryConfirmOpen(true)}
        onVerifyArtworkOnShare={deepRefresh.handleVerifyArtworkOnShare}
        isVerifyingArtwork={deepRefresh.isVerifyingArtwork}
        onGlobalSanitizePaths={diagnostics.handleGlobalSanitizePaths}
        isSanitizingPaths={diagnostics.isSanitizingPaths}
        onRefreshSamba={onRefreshSamba}
        internalLastScanSummary={syncStats.internalLastScanSummary}
        isLastScanSummaryDismissed={syncStats.isLastScanSummaryDismissed}
        onShowLastScanSummary={() => syncStats.setIsLastScanSummaryDismissed(false)}
        verifyStatusMessage={deepRefresh.verifyStatusMessage}
        sanitizeToast={diagnostics.sanitizeToast}
        customScanPath={customScanPath}
        onChangeCustomScanPath={setCustomScanPath}
        currentDepthLimit={currentDepthLimit}
        onChangeDepthLimit={(val) => {
          setCurrentDepthLimit(val);
          onUpdateDepthLimit?.(val);
        }}
      />

      <SambaExplorerWorkspace
        sambaConfig={sambaConfig}
        setSambaConfig={setSambaConfig}
        sambaTree={sambaTree}
        normalizedSambaTree={normalizedSambaTree}
        filteredSambaTree={filteredSambaTree}
        syncLogs={syncLogs}
        setSyncLogs={setSyncLogs}
        isSyncing={isSyncing}
        isQuickSyncing={isQuickSyncing}
        isImporting={isImporting}
        isSafeScan={isSafeScan}
        scanProgress={scanProgress}
        internalLastScanSummary={syncStats.internalLastScanSummary}
        isLastScanSummaryDismissed={syncStats.isLastScanSummaryDismissed}
        onDismissLastScanSummary={() => {
          syncStats.setIsLastScanSummaryDismissed(true);
          onDismissLastScanSummary?.();
        }}
        onSyncSamba={onSyncSamba}
        customScanPath={customScanPath}
        currentDepthLimit={currentDepthLimit}
        activeSubTab={activeSubTab}
        onChangeSubTab={setActiveSubTab}
        activeExtConfig={activeExtConfig}
        onUpdateExtConfig={handleUpdateExtConfig}
        activeFilterExtension={activeFilterExtension}
        onSelectFilterExtension={setActiveFilterExtension}
        discoveredExtensionCounts={discoveredExtensionCounts}
        selectedNode={selectedNode}
        onSelectNode={setSelectedNode}
        onOpenDetails={onOpenDetails}
        onOpenInNfoStudio={onOpenInNfoStudio}
        onPopulateMediaLibrary={onPopulateMediaLibrary}
        onRefreshSamba={onRefreshSamba}
        onSetCopyToast={setCopyToast}
        performanceMetrics={syncStats.performanceMetrics}
        networkLatencyMs={syncStats.networkLatencyMs}
        isProbingLatency={syncStats.isProbingLatency}
        onProbeNetworkLatency={syncStats.handleProbeNetworkLatency}
        onRetryAllFailed={deepRefresh.handleRetryAllFailed}
        onExecuteDeepRefresh={deepRefresh.handleExecuteDeepRefresh}
        isDeepRefreshing={deepRefresh.isDeepRefreshing}
        deepRefreshJobState={deepRefresh.deepRefreshJobState}
        metadataMissingItems={deepRefresh.metadataMissingItems}
        totalSubtitlesFoundCount={totalSubtitlesFoundCount}
        isPreviewMode={isPreviewMode}
        onTogglePreviewMode={() => setIsPreviewMode(!isPreviewMode)}
        breadcrumbSegments={breadcrumbSegments}
        activeBreadcrumbSegment={activeBreadcrumbSegment}
        activeBreadcrumbFolderLabel={activeBreadcrumbFolderLabel}
        activeBreadcrumbFolderPath={activeBreadcrumbFolderPath}
        currentFolderConfiguredDepth={currentFolderConfiguredDepth}
        onBreadcrumbClick={handleBreadcrumbClick}
        onUpdateFolderDepth={(d) => syncStats.setFolderConfiguredDepth(activeBreadcrumbFolderPath, d)}
        onSyncActiveBreadcrumbFolder={() =>
          syncStats.recordFolderSyncMetrics(
            activeBreadcrumbFolderPath,
            activeBreadcrumbFolderLabel,
            currentFolderConfiguredDepth
          )
        }
        selectedNodeIds={bulkActions.selectedNodeIds}
        isBulkEnriching={bulkActions.isBulkEnriching}
        isBulkDownloading={bulkActions.isBulkDownloading}
        onSelectAllNodes={bulkActions.handleSelectAllNodes}
        onClearSelection={bulkActions.handleClearSelection}
        onBulkMetadataEnrichment={bulkActions.handleBulkMetadataEnrichment}
        onBulkDownloadArtifacts={bulkActions.handleBulkDownloadArtifacts}
        onBulkAddToLibrary={bulkActions.handleBulkAddToLibrary}
        onOpenMoveModal={() => bulkActions.setIsMoveModalOpen(true)}
        onBulkDelete={bulkActions.handleBulkDelete}
        treeSearchQuery={treeSearchQuery}
        onChangeTreeSearchQuery={setTreeSearchQuery}
        sortField={sortField}
        sortOrder={sortOrder}
        onChangeSort={(f, o) => {
          setSortField(f);
          setSortOrder(o);
        }}
        foldersFirst={foldersFirst}
        onToggleFoldersFirst={() => setFoldersFirst(!foldersFirst)}
        treeMatchCount={treeMatchCount}
        expandedFolderIds={expandedFolderIds}
        matchingNodeIds={matchingNodeIds}
        subtitleAvailabilityMap={subtitleAvailabilityMap}
        downloadStates={bulkActions.downloadStates}
        onToggleFolder={toggleFolder}
        onContextMenu={handleContextMenu}
        onFolderMouseEnter={handleFolderMouseEnter}
        onFolderMouseMove={handleFolderMouseMove}
        onFolderMouseLeave={handleFolderMouseLeave}
        onTreeScroll={() => {
          if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
          setHoveredFolder(null);
        }}
        onToggleNodeSelection={bulkActions.handleToggleNodeSelection}
        onCleanNodePath={diagnostics.handleCleanNodePath}
        onTriggerFileDownload={bulkActions.handleTriggerFileDownload}
        onOpenSanitizationHistory={() => setIsSanitizationHistoryOpen(true)}
        getMountPath={getMountPath}
        onOpenQuickRename={diagnostics.handleOpenQuickRename}
      />

      <SambaExplorerModals
        sambaConfig={sambaConfig}
        sambaTree={sambaTree}
        normalizedSambaTree={normalizedSambaTree}
        setSambaTree={setSambaTree}
        isBatchRenamerOpen={isBatchRenamerOpen}
        onCloseBatchRenamer={() => setIsBatchRenamerOpen(false)}
        isPreviewMode={isPreviewMode}
        hoveredFolder={hoveredFolder}
        contextMenu={contextMenu}
        onCloseContextMenu={closeContextMenu}
        subtitleAvailabilityMap={subtitleAvailabilityMap}
        onDeepRefreshSingleSeries={deepRefresh.handleDeepRefreshSingleSeries}
        onToggleFlagMetadataMissing={deepRefresh.handleToggleFlagMetadataMissing}
        onOpenQuickRename={diagnostics.handleOpenQuickRename}
        onCopyPath={handleCopyPath}
        onSelectNode={setSelectedNode}
        onOpenDetails={onOpenDetails}
        isRenameModalOpen={diagnostics.isRenameModalOpen}
        renamingNode={diagnostics.renamingNode}
        getMountPath={getMountPath}
        renameInputVal={diagnostics.renameInputVal}
        onChangeRenameInput={diagnostics.setRenameInputVal}
        isRenameSubmitting={diagnostics.isRenameSubmitting}
        renameFeedback={diagnostics.renameFeedback}
        onCloseRenameModal={() => diagnostics.setIsRenameModalOpen(false)}
        onExecuteQuickRename={diagnostics.handleExecuteQuickRename}
        copyToast={copyToast}
        deepRefreshToast={deepRefresh.deepRefreshToast}
        showStatsOverlay={syncStats.showStatsOverlay}
        statsData={syncStats.statsData}
        onCloseStatsOverlay={() => syncStats.setShowStatsOverlay(false)}
        isMoveModalOpen={bulkActions.isMoveModalOpen}
        selectedNodeIds={bulkActions.selectedNodeIds}
        targetMoveFolder={bulkActions.targetMoveFolder}
        onSelectTargetMoveFolder={bulkActions.setTargetMoveFolder}
        onCloseMoveModal={() => bulkActions.setIsMoveModalOpen(false)}
        onConfirmBulkMove={bulkActions.handleConfirmBulkMove}
        isSanitizationHistoryOpen={isSanitizationHistoryOpen}
        onCloseSanitizationHistory={() => setIsSanitizationHistoryOpen(false)}
        activePathDiagTab={
          (isDebugResolutionOpen
            ? 'debug'
            : isVerboseResolutionOpen
            ? 'verbose'
            : isIntegrityModalOpen
            ? 'integrity'
            : isPathInspectorOpen
            ? 'json'
            : null) as PathDiagnosticsTab | null
        }
        onClosePathDiagnostics={() => {
          setIsPathInspectorOpen(false);
          setIsIntegrityModalOpen(false);
          setIsVerboseResolutionOpen(false);
          setIsDebugResolutionOpen(false);
        }}
        debugSelectedPath={debugSelectedPath}
        verboseSelectedPath={verboseSelectedPath}
        customScanPath={customScanPath}
        isBulkDeleteConfirmOpen={bulkActions.isBulkDeleteConfirmOpen}
        onConfirmBulkDelete={bulkActions.handleConfirmBulkDelete}
        onCancelBulkDelete={() => bulkActions.setIsBulkDeleteConfirmOpen(false)}
        isGenerateLibraryConfirmOpen={diagnostics.isGenerateLibraryConfirmOpen}
        isGeneratingLibrary={diagnostics.isGeneratingLibrary}
        onConfirmGenerateLibrary={diagnostics.handleGenerateLargeSampleLibrary}
        onCancelGenerateLibrary={() => diagnostics.setIsGenerateLibraryConfirmOpen(false)}
      />
    </div>
  );
};
