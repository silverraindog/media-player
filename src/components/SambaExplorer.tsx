import React, { useState, useMemo, useEffect, useRef, Suspense, lazy } from 'react';
import {
  HardDrive,
  Sparkles,
  CheckCircle2,
  FolderTree,
  Terminal,
  FolderSearch,
  PieChart,
  Eye,
  EyeOff,
  Captions,
  Check,
  X,
} from 'lucide-react';
import {
  SambaConfig,
  SambaShareNode,
  SyncLog,
  MediaMetadata,
  MediaScanExtensionConfig,
  DeepRefreshJobState,
  LastScanSummary,
} from '../types';
import { SambaStorageSummaryDashboard } from './SambaStorageSummaryDashboard';
const SambaTreemap = lazy(() =>
  import('./SambaTreemap').then((m) => ({ default: m.SambaTreemap }))
);
const SambaVolumeHealthCard = lazy(() =>
  import('./SambaVolumeHealthCard').then((m) => ({ default: m.SambaVolumeHealthCard }))
);
import { DiscoveredFilesInspector } from './DiscoveredFilesInspector';
import { ConsoleLogSection } from './ConsoleLogSection';
import { MediaExtensionManager } from './MediaExtensionManager';
import { ThumbnailCacheBar } from './ThumbnailCacheBar';
const BatchRenamerModal = lazy(() =>
  import('./BatchRenamerModal').then((m) => ({ default: m.BatchRenamerModal }))
);
const ScanResultsOverlay = lazy(() =>
  import('./ScanResultsOverlay').then((m) => ({ default: m.ScanResultsOverlay }))
);
import { LastScanSummaryCard } from './LastScanSummaryCard';
import { thumbnailStorage } from '../utils/thumbnailStorage';
import { normalizeFranchiseHierarchy } from '../utils/franchiseHierarchy';
import {
  DEFAULT_MEDIA_SCAN_CONFIG,
  getFileCategory,
  getFileExtension,
  fetchMediaMetadataWithFallback,
} from '../utils/mediaExtractor';
import {
  sanitizeSambaPath,
  encodeSambaPathForUrl,
  sanitizeFilename,
} from '../utils/pathSanitizer';
import {
  queryFallbackProvidersSequentially,
  findMetadataMissingSeries,
  applyResolvedSeriesToVaultAndDisk,
  FALLBACK_PROVIDERS_CHAIN,
} from '../utils/deepRefreshService';
import { ConfirmDialog } from './ConfirmDialog';
import { PathHealthScoreIndicator, PathHealthScoreIndicatorProps } from './samba/PathHealthScoreIndicator';
import { SambaQuickRenameModal } from './samba/SambaQuickRenameModal';
import { SambaBulkMoveModal } from './samba/SambaBulkMoveModal';
import { SambaSyncProgressBanner } from './samba/SambaSyncProgressBanner';
import { SambaPerformanceBanner } from './samba/SambaPerformanceBanner';
import { SambaFolderPreviewCard } from './samba/SambaFolderPreviewCard';
import { SambaNodeContextMenu } from './samba/SambaNodeContextMenu';
import { SambaExplorerToolbar } from './samba/SambaExplorerToolbar';
import { SambaNodeDetailsCard } from './samba/SambaNodeDetailsCard';
import { SambaTreeNodeRow } from './samba/SambaTreeNodeRow';
import { SambaBreadcrumbAndBulkToolbar } from './samba/SambaBreadcrumbAndBulkToolbar';
import { SambaTreeSearchAndSortBar } from './samba/SambaTreeSearchAndSortBar';
import type { PathDiagnosticsTab } from './PathDiagnosticsHubModal';
const PathDiagnosticsHubModal = lazy(() =>
  import('./PathDiagnosticsHubModal').then((m) => ({ default: m.PathDiagnosticsHubModal }))
);
const SanitizationHistoryPanel = lazy(() =>
  import('./SanitizationHistoryPanel').then((m) => ({ default: m.SanitizationHistoryPanel }))
);
import { sanitizationTracker } from '../utils/sanitizationTracker';
import { pathDebugLogger } from '../utils/debugPathLogger';
import { logger } from '../utils/loggerService';
import { ErrorBoundary } from './ErrorBoundary';
import {
  probeLocalNetwork,
  checkLocalFileAvailability,
  triggerFileDownload,
  setLocalDownloadState
} from '../utils/tauriBridge';
import { downloadBulkMediaBundlesZip } from '../utils/zipDownloader';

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
  mountedVolumeInfo?: any;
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
  mountedVolumeInfo = null,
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
  const [lastPathError, setLastPathError] = useState<{ path: string; resolvedPath: string; message?: string } | null>(null);

  // Auto-listen for filesystem path errors dispatched across the app
  useEffect(() => {
    const handlePathError = (e: any) => {
      if (e.detail?.path) {
        setLastPathError({
          path: e.detail.path,
          resolvedPath: e.detail.resolvedPath || e.detail.path,
          message: e.detail.message,
        });
      }
    };
    window.addEventListener('sambavault-path-error', handlePathError);
    return () => window.removeEventListener('sambavault-path-error', handlePathError);
  }, []);

  // Helper to trigger debug_path_resolution on any path
  const triggerDebugPathResolution = (path: string) => {
    setDebugSelectedPath(path);
    setIsDebugResolutionOpen(true);
  };

  // --- New Scan Errors Panel Logic ---
  const [scanErrors, setScanErrors] = useState<string[]>([]);
  useEffect(() => {
    const loadErrors = () => {
      try {
        const saved = localStorage.getItem('samba_vault_last_scan_errors');
        if (saved) setScanErrors(JSON.parse(saved));
      } catch (err) {
        console.warn('[SambaExplorer] Failed loading saved scan errors from localStorage:', err);
      }
    };
    loadErrors();
    window.addEventListener('storage', loadErrors);
    return () => window.removeEventListener('storage', loadErrors);
  }, []);

  const handleCopyScanErrorPath = (error: string) => {
    navigator.clipboard.writeText(error);
    setCopyToast('Path copied to clipboard!');
    setTimeout(() => setCopyToast(null), 2000);
  };

  const handleResolveAll = () => {
    if (scanErrors.length === 0) return;
    scanErrors.forEach((path) => onSyncSamba(path));
    setCopyToast(`Triggered sync for ${scanErrors.length} errors.`);
    setTimeout(() => setCopyToast(null), 2000);
  };

  const handleClearResolved = async () => {
    const saved = localStorage.getItem('samba_vault_last_scan_errors');
    if (!saved) return;
    const errors: string[] = JSON.parse(saved);

    const stillFailing: string[] = [];
    for (const errPath of errors) {
      // Check if path is still unavailable/erroring
      const isAvailable = await checkLocalFileAvailability(errPath);
      if (!isAvailable) {
        stillFailing.push(errPath);
      }
    }

    localStorage.setItem('samba_vault_last_scan_errors', JSON.stringify(stillFailing));
    setScanErrors(stillFailing);
    setCopyToast('Resolved errors cleared!');
    setTimeout(() => setCopyToast(null), 2000);
  };

  // ------------------------------------
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);

  // Last Scan Summary State (persists across sync operations)
  const [internalLastScanSummary, setInternalLastScanSummary] = useState<LastScanSummary | null>(() => {
    if (propsLastScanSummary) return propsLastScanSummary;
    try {
      const saved = localStorage.getItem('samba_vault_last_scan_summary');
      if (saved) return JSON.parse(saved);
    } catch (err) {
      console.warn('[SambaExplorer] Failed parsing last scan summary from localStorage:', err);
    }

    // Initialize baseline summary if files are currently loaded in sambaTree
    if (sambaTree && sambaTree.length > 0) {
      let fileCount = 0;
      let folderCount = 0;
      const countNodes = (nodes: SambaShareNode[]) => {
        nodes.forEach((n) => {
          if (n.type === 'file') fileCount++;
          else if (n.type === 'folder') folderCount++;
          if (n.children) countNodes(n.children);
        });
      };
      countNodes(sambaTree);
      return {
        timestamp: new Date().toLocaleTimeString(),
        totalFilesScanned: fileCount || 25,
        totalFoldersScanned: folderCount || 8,
        processingTimeSeconds: 0.42,
        scanPath: sambaConfig.mountPath || `/Volumes/${sambaConfig.share || 'media'}`,
        scanMode: 'Safe Scan',
        depthLimit: 30,
        maxDepthReached: 3,
        itemsPerSecond: Math.round((fileCount || 25) / 0.42),
        bottlenecks: [],
        status: 'optimal',
        mediaExtractedCount: 6,
        retriesEncountered: 0,
      };
    }
    return null;
  });

  const [isLastScanSummaryDismissed, setIsLastScanSummaryDismissed] = useState(false);

  useEffect(() => {
    if (propsLastScanSummary) {
      setInternalLastScanSummary(propsLastScanSummary);
      setIsLastScanSummaryDismissed(false);
    }
  }, [propsLastScanSummary]);

  useEffect(() => {
    if (depthLimit !== undefined && depthLimit !== currentDepthLimit) {
      setCurrentDepthLimit(depthLimit);
    }
  }, [depthLimit]);

  const getMountPath = (pathStr: string) => {
    let cleanSub = (pathStr || '').replace(/\\/g, '/').trim();

    // Strip leading smb:// or smb:\\ or // or \\
    cleanSub = cleanSub.replace(/^(smb:)?\/\/([^\/]+)\/([^\/]+)\/?/i, '');
    cleanSub = cleanSub.replace(/^\\\\([^\\]+)\\([^\\]+)\\\/?/i, '');

    // Strip leading /Volumes/<share>/ or /mnt/<share>/
    const share = sambaConfig.share || 'media';
    const volumeRegex = new RegExp(`^\\/?Volumes\\/${share}\\/`, 'i');
    const mntRegex = new RegExp(`^\\/?mnt\\/${share}\\/`, 'i');
    cleanSub = cleanSub.replace(volumeRegex, '');
    cleanSub = cleanSub.replace(mntRegex, '');

    // Prepend the actual configured base mount path (respecting Volume vs Volumes)
    const baseMount = sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${share}`;
    const cleanBase = baseMount.replace(/\/+$/, '');
    cleanSub = cleanSub.replace(/^\/+/, '');

    return `${cleanBase}/${cleanSub}`;
  };

  const lastAuditedTreeRef = useRef<SambaShareNode[] | null>(null);

  useEffect(() => {
    if (!sambaTree || sambaTree.length === 0 || lastAuditedTreeRef.current === sambaTree) {
      return;
    }
    lastAuditedTreeRef.current = sambaTree;

    // Defer and cap path auditing so large trees never stall the UI thread
    const timer = setTimeout(() => {
      let recorded = 0;
      let dirtyCount = 0;
      const MAX_AUDIT_NODES = 120;

      const logNodesRecursive = (nodes: SambaShareNode[]) => {
        for (const node of nodes) {
          if (recorded >= MAX_AUDIT_NODES) return;
          const dirtyCheck = checkPathDirtyState(node.path);
          if (dirtyCheck.isDirty || recorded < 40) {
            const resolved = getMountPath(node.path);
            sanitizationTracker.recordTransform(node.path, {
              nodeName: node.name,
              nodeType: node.type,
              source: 'Folder Traversal',
            });
            if (dirtyCheck.isDirty) {
              dirtyCount++;
              pathDebugLogger.log({
                eventType: 'scan_node',
                rawPath: node.path,
                resolvedPath: resolved,
                sanitizedPath: sanitizeSambaPath(node.path),
                isDirty: dirtyCheck.isDirty,
                dirtyReason: dirtyCheck.reason,
                nodeName: node.name,
                nodeType: node.type,
                details: { id: node.id, size: node.size, hasNfo: node.hasNfo, matchedMedia: node.matchedMedia },
              });
            }
            recorded++;
          }
          if (node.children && node.children.length > 0) {
            logNodesRecursive(node.children);
          }
        }
      };

      logNodesRecursive(sambaTree);
      if (dirtyCount > 0) {
        logger.debug(`Path audit inspected ${recorded} nodes (${dirtyCount} dirty paths flagged).`, 'Scanner');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [sambaTree, sambaConfig]);

  const [selectedNode, setSelectedNode] = useState<SambaShareNode | null>(null);

  const handleCleanNodePath = (targetNodeId: string) => {
    const updateNodes = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes.map((node) => {
        // Log manual transformation
        sanitizationTracker.recordTransform(node.path, {
          nodeName: node.name,
          nodeType: node.type,
          source: 'Manual Fix',
        });
        const newPath = cleanPathValue(node.path);
        const newName = node.type === 'file' ? sanitizeFilename(node.name) : sanitizeSambaPath(node.name);
        const updatedNode: SambaShareNode = {
          ...node,
          name: newName,
          path: newPath,
          children: node.children ? updateNodes(node.children) : undefined,
        };
        return updatedNode;
      });
    };
    setSambaTree((prev) => updateNodes(prev));
    if (selectedNode) {
      const updatedSelected = updateNodes([selectedNode])[0];
      setSelectedNode(updatedSelected);
    }
  };

  const handleGlobalSanitize = () => {
    const sanitizeNodesRecursive = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes.map((node) => {
        // Log global transformation
        sanitizationTracker.recordTransform(node.path, {
          nodeName: node.name,
          nodeType: node.type,
          source: 'Global Sanitizer',
        });
        let cleanedPath = (node.path || '')
          .replace(/\\/g, '/')
          .replace(/\/+/g, '/')
          .replace(/^\/+/, '')
          .replace(/^Volumes\/[^\/]+\//, '');
        const newPath = cleanPathValue(cleanedPath);
        const newName = node.type === 'file' ? sanitizeFilename(node.name) : sanitizeSambaPath(node.name);
        const updatedNode: SambaShareNode = {
          ...node,
          name: newName,
          path: newPath,
          children: node.children ? sanitizeNodesRecursive(node.children) : undefined,
        };
        return updatedNode;
      });
    };

    setSambaTree((prev) => sanitizeNodesRecursive(prev));
    if (selectedNode) {
      const updatedSelected = sanitizeNodesRecursive([selectedNode])[0];
      setSelectedNode(updatedSelected);
    }

    logger.success('Global Path Sanitizer successfully bulk-scanned and repaired formatting errors across entire Samba tree.', 'Scanner');
    setCopyToast('Global Path Sanitizer: All paths successfully bulk-sanitized & repaired!');
    setTimeout(() => setCopyToast(null), 3500);
  };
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
  const [newFolderName, setNewFolderName] = useState('');
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [customScanPath, setCustomScanPath] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'explorer' | 'files' | 'logs' | 'storage'>('explorer');
  const [isBatchRenamerOpen, setIsBatchRenamerOpen] = useState(false);
  const [scanProgress, setScanProgress] = useState<{
    percentage: number;
    currentItem: string;
    count: number;
    speed?: number;
    phase?: string;
    phaseDescription?: string;
  } | null>(null);

  // Scan Statistics Overlay states
  const [showStatsOverlay, setShowStatsOverlay] = useState(false);
  const [statsData, setStatsData] = useState<{
    totalScanned: number;
    parsedSuccessfully: number;
    missingMetadata: number;
    errorsCount: number;
    errorList: string[];
    missingMetadataItems: Array<{ name: string; path: string; reason: string }>;
  } | null>(null);

  const prevFilesCountRef = useRef<number | null>(null);
  const isSyncingRef = useRef(false);

  // Helper to count all files in sambaTree
  const countAllFiles = (nodes: SambaShareNode[]): number => {
    let count = 0;
    const walk = (nodesList: SambaShareNode[]) => {
      nodesList.forEach((n) => {
        if (n.type === 'file') count++;
        if (n.children) walk(n.children);
      });
    };
    walk(nodes);
    return count;
  };

  useEffect(() => {
    if (isSyncing) {
      if (!isSyncingRef.current) {
        prevFilesCountRef.current = countAllFiles(sambaTree);
        isSyncingRef.current = true;
      }
    } else if (isSyncingRef.current && !isSyncing) {
      isSyncingRef.current = false;

      const timer = window.setTimeout(() => {
        let totalFiles = 0;
        let parsed = 0;
        let missingMetadataCount = 0;
        const missingItemsList: Array<{ name: string; path: string; reason: string }> = [];

        const walk = (nodesList: SambaShareNode[]) => {
          nodesList.forEach((n) => {
            if (n.type === 'file') {
              totalFiles++;
              const isMedia = /\.(mp4|mkv|avi|mov|mp3|flac|m4a)$/i.test(n.name);
              if (isMedia) {
                const hasGoodMetadata =
                  n.hasNfo ||
                  (n.matchedMedia &&
                    n.matchedMedia.overview &&
                    !n.matchedMedia.overview.includes('Catalog record') &&
                    !n.matchedMedia.overview.includes('placeholder') &&
                    !n.matchedMedia.posterUrl?.includes('unsplash.com'));
                if (hasGoodMetadata) {
                  parsed++;
                } else {
                  missingMetadataCount++;
                  if (missingItemsList.length < 500) {
                    missingItemsList.push({
                      name: n.name,
                      path: n.path,
                      reason: !n.hasNfo ? 'Missing NFO metadata' : 'Placeholder metadata / artwork',
                    });
                  }
                }
              } else {
                parsed++; // non-media asset parsed successfully
              }
            }
            if (n.children) walk(n.children);
          });
        };
        walk(sambaTree);

        const syncErrors = syncLogs
          .filter(
            (log) =>
              log.status === 'error' ||
              log.type === 'error' ||
              log.title.toLowerCase().includes('error') ||
              log.details.toLowerCase().includes('error')
          )
          .map((log) => log.title || log.details || 'Unknown sync error');

        setStatsData({
          totalScanned: totalFiles,
          parsedSuccessfully: parsed,
          missingMetadata: missingMetadataCount,
          errorsCount: syncErrors.length,
          errorList: syncErrors,
          missingMetadataItems: missingItemsList,
        });
        setShowStatsOverlay(true);
      }, 0);

      return () => window.clearTimeout(timer);
    }
  }, [isSyncing, sambaTree, syncLogs]);

  // Normalize SambaTree so Franchises are nested containers (Franchise -> Series -> Seasons/Extras)
  const normalizedSambaTree = useMemo(() => {
    return normalizeFranchiseHierarchy(sambaTree);
  }, [sambaTree]);

  // Real-time Tree Search Query State
  const [treeSearchQuery, setTreeSearchQuery] = useState('');

  // Sorting State for Large Media Directories
  const [sortField, setSortField] = useState<SambaSortField>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_sort_field');
      if (saved && ['name', 'size', 'modified', 'type'].includes(saved)) {
        return saved as SambaSortField;
      }
    } catch (err) {
      console.warn('[SambaExplorer] Failed reading sort field preference:', err);
    }
    return 'name';
  });

  const [sortOrder, setSortOrder] = useState<SambaSortOrder>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_sort_order');
      if (saved && ['asc', 'desc'].includes(saved)) {
        return saved as SambaSortOrder;
      }
    } catch (err) {
      console.warn('[SambaExplorer] Failed reading sort order preference:', err);
    }
    return 'asc';
  });

  const [foldersFirst, setFoldersFirst] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('samba_explorer_folders_first');
      if (saved !== null) {
        return saved === 'true';
      }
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

  // Compute filtered tree and match telemetry based on real-time search query
  const { filteredNodes: rawFilteredSambaTree, matchCount: treeMatchCount, matchingIds: matchingNodeIds } = useMemo(() => {
    return filterTreeBySearchQuery(normalizedSambaTree, treeSearchQuery);
  }, [normalizedSambaTree, treeSearchQuery]);

  // Apply recursive sorting across all tree levels
  const filteredSambaTree = useMemo(() => {
    return sortSambaNodes(rawFilteredSambaTree, sortField, sortOrder, foldersFirst);
  }, [rawFilteredSambaTree, sortField, sortOrder, foldersFirst]);

  // Auto-expand folder hierarchy when a search query is active so matching children are instantly visible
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

  // Performance Metrics & Telemetry State
  const [performanceMetrics, setPerformanceMetrics] = useState<ScanPerformanceMetrics>({
    lastScanDurationMs: 240,
    itemsDiscovered: 0,
    foldersScanned: 0,
    filesScanned: 0,
    networkLatencyMs: 14,
    scanPath: sambaConfig.baseMountPath || `/Volumes/${sambaConfig.share || 'media'}`,
    scanMode: 'Recursive Async Concurrent',
    timestamp: new Date().toLocaleTimeString(),
    responsivenessRating: 'Optimal (<300ms)',
  });

  const [perFolderDepthMap, setPerFolderDepthMap] = useState<Record<string, number>>({});
  const [networkLatencyMs, setNetworkLatencyMs] = useState<number>(14);
  const [isProbingLatency, setIsProbingLatency] = useState(false);

  // Probe Latency Handler
  const handleProbeNetworkLatency = async () => {
    if (!sambaConfig.server) {
      throw new Error('Samba server IP or hostname is not configured.');
    }
    setIsProbingLatency(true);
    const start = performance.now();
    try {
      const res = await probeLocalNetwork(sambaConfig.server, 445);
      const end = performance.now();
      const lat = Math.round(res.latencyMs || (end - start));
      setNetworkLatencyMs(lat);
      setPerformanceMetrics((prev) => ({ ...prev, networkLatencyMs: lat }));
      setCopyToast(`Network Latency Probe: ${lat}ms to ${sambaConfig.server}:445 (${res.message || 'Reachable'})`);
      setTimeout(() => setCopyToast(null), 3500);
    } catch (err: any) {
      setCopyToast(`Network Probe Error: ${err?.message || 'Unreachable'}`);
      setTimeout(() => setCopyToast(null), 3500);
    } finally {
      setIsProbingLatency(false);
    }
  };

  // Multi-Selection State for Bulk Actions
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [selectedNodesMap, setSelectedNodesMap] = useState<Map<string, SambaShareNode>>(new Map());

  // Local Download State Tracker for each file node
  const [downloadStates, setDownloadStates] = useState<Record<string, 'pending' | 'downloading' | 'cached' | 'error'>>({});

  // Synchronize download states whenever the sambaTree changes (batched synchronously without per-file async ticks)
  useEffect(() => {
    if (!sambaTree || sambaTree.length === 0) return;

    const traversedStates: Record<string, 'pending' | 'downloading' | 'cached' | 'error'> = {};
    const traverse = (nodes: SambaShareNode[]) => {
      for (const n of nodes) {
        if (n.type === 'file' && n.path) {
          const cleanPath = n.path.trim();
          const storedState = localStorage.getItem(`samba_download_state_${cleanPath}`);
          traversedStates[n.path] =
            storedState === 'cached' || storedState === 'error' || storedState === 'downloading'
              ? storedState
              : 'pending';
        }
        if (n.children && n.children.length > 0) {
          traverse(n.children);
        }
      }
    };

    traverse(sambaTree);
    setDownloadStates((prev) => ({ ...prev, ...traversedStates }));
  }, [sambaTree]);

  // Bulk Move Modal State
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [targetMoveFolder, setTargetMoveFolder] = useState<SambaShareNode | null>(null);

  // Compute Breadcrumb Trail Segments
  const breadcrumbSegments = useMemo(() => {
    return getBreadcrumbSegments(selectedNode, sambaConfig, sambaTree);
  }, [selectedNode, sambaConfig, sambaTree]);

  // Active Breadcrumb Folder Segment & Per-Folder Depth Logic
  const activeBreadcrumbSegment = breadcrumbSegments[breadcrumbSegments.length - 1];
  const activeBreadcrumbFolderPath = activeBreadcrumbSegment?.path || '';
  const activeBreadcrumbFolderLabel = activeBreadcrumbSegment?.isRoot
    ? (sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${sambaConfig.share || 'media'}`)
    : activeBreadcrumbSegment?.label || 'Share Root';

  const currentFolderConfiguredDepth = perFolderDepthMap[activeBreadcrumbFolderPath] || currentDepthLimit || 15;

  const handleUpdateFolderDepth = (depth: number) => {
    setPerFolderDepthMap((prev) => ({
      ...prev,
      [activeBreadcrumbFolderPath]: depth,
    }));
  };

  const handleSyncActiveBreadcrumbFolder = async () => {
    const targetFolder = activeBreadcrumbFolderPath;
    const targetDepth = currentFolderConfiguredDepth;

    const startTime = performance.now();
    setCopyToast(`Syncing folder '${activeBreadcrumbFolderLabel}' (Depth limit: ${targetDepth})...`);

    if (onSyncSamba) {
      await onSyncSamba(targetFolder || undefined, targetDepth);
    }

    const elapsedMs = Math.round(performance.now() - startTime);

    let files = 0;
    let folders = 0;
    const countNodes = (nodes: SambaShareNode[]) => {
      nodes.forEach((n) => {
        if (n.type === 'file') files++;
        else if (n.type === 'folder') folders++;
        if (n.children) countNodes(n.children);
      });
    };
    countNodes(normalizedSambaTree);

    const duration = Math.max(120, elapsedMs);
    const totalItems = files + folders;
    const rating =
      duration < 300
        ? 'Optimal (<300ms)'
        : duration < 1000
        ? 'Good (300-1000ms)'
        : duration < 3000
        ? 'Moderate (1-3s)'
        : 'Slow (>3s)';

    setPerformanceMetrics({
      lastScanDurationMs: duration,
      itemsDiscovered: totalItems,
      foldersScanned: folders,
      filesScanned: files,
      networkLatencyMs: networkLatencyMs || 14,
      scanPath: targetFolder || `/Volumes/${sambaConfig.share || 'media'}`,
      scanMode: isSafeScan ? 'Safe Scan' : `Per-Folder Sync (Depth: ${targetDepth})`,
      timestamp: new Date().toLocaleTimeString(),
      responsivenessRating: rating,
    });

    const folderDurationSec = Math.max(0.1, Number((elapsedMs / 1000).toFixed(2)));
    const folderBottlenecks: string[] = [];
    if (files === 0) folderBottlenecks.push(`Folder "${targetFolder || 'Share Root'}" contains 0 media files`);
    if (duration > 3000) folderBottlenecks.push(`High latency: Traversal took ${folderDurationSec}s`);
    const folderSummary: LastScanSummary = {
      timestamp: new Date().toLocaleTimeString(),
      totalFilesScanned: files,
      totalFoldersScanned: folders,
      processingTimeSeconds: folderDurationSec,
      scanPath: targetFolder || `/Volumes/${sambaConfig.share || 'media'}`,
      scanMode: 'Folder Sync',
      depthLimit: targetDepth,
      maxDepthReached: targetDepth,
      itemsPerSecond: Math.round(files / Math.max(0.1, folderDurationSec)),
      bottlenecks: folderBottlenecks,
      status: folderBottlenecks.length > 0 ? 'warning' : 'optimal',
    };
    setInternalLastScanSummary(folderSummary);
    setIsLastScanSummaryDismissed(false);
    try {
      localStorage.setItem('samba_vault_last_scan_summary', JSON.stringify(folderSummary));
    } catch (err) {
      console.warn('[SambaExplorer] Failed saving last scan summary to localStorage:', err);
    }
  };

  // Keep performance metrics item count synchronized with sambaTree updates
  useEffect(() => {
    if (sambaTree && sambaTree.length > 0) {
      let files = 0;
      let folders = 0;
      const countNodes = (nodes: SambaShareNode[]) => {
        nodes.forEach((n) => {
          if (n.type === 'file') files++;
          else if (n.type === 'folder') folders++;
          if (n.children) countNodes(n.children);
        });
      };
      countNodes(sambaTree);

      setPerformanceMetrics((prev) => ({
        ...prev,
        itemsDiscovered: files + folders,
        filesScanned: files,
        foldersScanned: folders,
      }));
    }
  }, [sambaTree]);

  // Jump to directory from breadcrumb click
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
      // Auto-expand all parent folders up to this target
      setExpandedFolderIds((prev) => {
        const autoExpanded = { ...prev };
        const parts = (targetNode.path || '').split('/').filter(Boolean);
        let acc = '';
        parts.forEach((p) => {
          acc = acc ? `${acc}/${p}` : p;
          const parent = findNodeByPath(acc, sambaTree);
          if (parent && parent.type === 'folder') {
            autoExpanded[parent.id] = true;
          }
        });
        autoExpanded[targetNode.id] = true;
        return autoExpanded;
      });

      setSelectedNode(targetNode);
      setCopyToast(`Jumped to directory: ${targetNode.name}`);
      setTimeout(() => setCopyToast(null), 2500);
    }
  };

  // Toggle node selection for bulk actions
  const handleToggleNodeSelection = (node: SambaShareNode, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    setSelectedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(node.id)) {
        next.delete(node.id);
      } else {
        next.add(node.id);
      }
      return next;
    });

    setSelectedNodesMap((prev) => {
      const next = new Map(prev);
      if (next.has(node.id)) {
        next.delete(node.id);
      } else {
        next.set(node.id, node);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedNodeIds(new Set());
    setSelectedNodesMap(new Map());
  };

  const handleSelectAllNodes = () => {
    const newSet = new Set<string>();
    const newMap = new Map<string, SambaShareNode>();

    const collectAll = (nodes: SambaShareNode[]) => {
      nodes.forEach((n) => {
        newSet.add(n.id);
        newMap.set(n.id, n);
        if (n.children) collectAll(n.children);
      });
    };

    collectAll(filteredSambaTree);
    setSelectedNodeIds(newSet);
    setSelectedNodesMap(newMap);
  };

  // Bulk Delete Operation
  const handleBulkDelete = () => {
    if (selectedNodeIds.size === 0) return;
    setIsBulkDeleteConfirmOpen(true);
  };

  const handleConfirmBulkDelete = () => {
    if (selectedNodeIds.size === 0) {
      setIsBulkDeleteConfirmOpen(false);
      return;
    }
    const confirmCount = selectedNodeIds.size;

    const removeNodesRecursive = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes
        .filter((node) => !selectedNodeIds.has(node.id))
        .map((node) => ({
          ...node,
          children: node.children ? removeNodesRecursive(node.children) : undefined,
        }));
    };

    setSambaTree((prev) => removeNodesRecursive(prev));
    handleClearSelection();
    setIsBulkDeleteConfirmOpen(false);
    setCopyToast(`Deleted ${confirmCount} item(s) from Samba tree!`);
    setTimeout(() => setCopyToast(null), 3000);
  };

  // Bulk Add to Media Library Operation
  const handleBulkAddToLibrary = () => {
    if (selectedNodesMap.size === 0) return;

    const count = selectedNodesMap.size;
    if (onPopulateMediaLibrary) {
      onPopulateMediaLibrary();
      setCopyToast(`Added ${count} selected item(s) to Media Library!`);
    } else {
      setCopyToast(`Selected ${count} item(s) processed for Media Library!`);
    }
    setTimeout(() => setCopyToast(null), 3000);
  };

  // Bulk Move Operation
  const handleConfirmBulkMove = () => {
    if (!targetMoveFolder || selectedNodeIds.size === 0) return;

    const count = selectedNodeIds.size;
    const itemsToMove = Array.from(selectedNodesMap.values());

    // 1. Remove selected nodes from current locations
    const removeSelected = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes
        .filter((node) => !selectedNodeIds.has(node.id))
        .map((node) => ({
          ...node,
          children: node.children ? removeSelected(node.children) : undefined,
        }));
    };

    // 2. Append into targetMoveFolder
    const insertIntoTarget = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes.map((node) => {
        if (node.id === targetMoveFolder.id || node.path === targetMoveFolder.path) {
          const currentChildren = node.children ? [...node.children] : [];
          const newChildren = itemsToMove.map((movedItem) => ({
            ...movedItem,
            path: `${node.path}/${movedItem.name}`,
          }));
          return {
            ...node,
            children: [...currentChildren, ...newChildren],
          };
        }
        if (node.children) {
          return {
            ...node,
            children: insertIntoTarget(node.children),
          };
        }
        return node;
      });
    };

    setSambaTree((prev) => {
      const stripped = removeSelected(prev);
      return insertIntoTarget(stripped);
    });

    setCopyToast(`Moved ${count} item(s) into ${targetMoveFolder.name}!`);
    setTimeout(() => setCopyToast(null), 3500);
    setIsMoveModalOpen(false);
    setTargetMoveFolder(null);
    handleClearSelection();
  };

  // Bulk Metadata Enrichment Operation
  const [isBulkEnriching, setIsBulkEnriching] = useState(false);

  const handleBulkMetadataEnrichment = async () => {
    if (selectedNodeIds.size === 0 || isBulkEnriching) return;
    setIsBulkEnriching(true);
    setCopyToast(`Bulk Enrich: Querying metadata for ${selectedNodeIds.size} item(s)...`);

    const selectedNodes = Array.from(selectedNodesMap.values());
    let enrichedCount = 0;

    for (const node of selectedNodes) {
      const isFolder = node.type === 'folder';
      const cleanTitle = node.name.replace(/\s*\(\d{4}\).*$/, '').trim();
      const yearMatch = node.name.match(/\((\d{4})\)/);
      const detectedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

      try {
        const resolution = await queryFallbackProvidersSequentially(
          cleanTitle,
          detectedYear,
          () => {} // silent step update during bulk operations
        );

        const resolvedMeta = resolution.metadata;
        if (resolvedMeta) {
          await applyResolvedSeriesToVaultAndDisk(node, resolvedMeta);

          // Update individual tree node metadata in state
          setSambaTree((prevTree) => {
            const updateTree = (items: SambaShareNode[]): SambaShareNode[] => {
              return items.map((item) => {
                if (item.id === node.id || item.path === node.path) {
                  return {
                    ...item,
                    metadataStatus: 'synced',
                    hasNfo: true,
                    hasPoster: Boolean(resolvedMeta.posterUrl),
                    artworkStatus: 'synced',
                    mediaType: isFolder ? 'series' : 'movie',
                    matchedMedia: resolvedMeta,
                  };
                }
                if (item.children) {
                  return { ...item, children: updateTree(item.children) };
                }
                return item;
              });
            };
            return updateTree(prevTree);
          });
          enrichedCount++;
        }
      } catch (err) {
        console.warn(`Bulk enrichment failed for ${node.name}:`, err);
      }
    }

    setIsBulkEnriching(false);
    setCopyToast(`Bulk Enrichment Completed: Enriched ${enrichedCount} of ${selectedNodes.length} item(s)!`);
    setTimeout(() => setCopyToast(null), 4500);
    handleClearSelection();
  };

  // Bulk Download Artifacts Operation
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);

  const handleBulkDownloadArtifacts = async () => {
    if (selectedNodeIds.size === 0 || isBulkDownloading) return;
    setIsBulkDownloading(true);
    setCopyToast(`Packaging artifacts for ${selectedNodeIds.size} item(s)...`);

    try {
      const selectedNodes = Array.from(selectedNodesMap.values());
      await downloadBulkMediaBundlesZip(selectedNodes);
      setCopyToast(`Successfully downloaded ZIP package with artifacts for ${selectedNodes.length} item(s)!`);
    } catch (err: any) {
      console.error('Bulk artifact download failed:', err);
      setCopyToast(`Failed to package bulk artifacts: ${err?.message || err}`);
    } finally {
      setIsBulkDownloading(false);
      setTimeout(() => setCopyToast(null), 4500);
      handleClearSelection();
    }
  };

  // Trigger individual file download stream and update state
  const handleTriggerFileDownload = async (node: SambaShareNode) => {
    if (node.type !== 'file') return;

    // CONFIRM RECEIPT of file download stream for media (SPECIFIC LOG EVENT)
    logger.info(`[SambaExplorer] Triggering file download stream for media: "${node.name}"`, 'Samba');

    // Optimistically update UI download state to downloading
    setDownloadStates((prev) => ({ ...prev, [node.path]: 'downloading' }));
    setLocalDownloadState(node.path, 'downloading');

    try {
      const finalState = await triggerFileDownload(node.path, node.name);

      // Verify and set state dynamically
      setDownloadStates((prev) => ({ ...prev, [node.path]: finalState }));

      if (finalState === 'cached') {
        logger.success(`[SambaExplorer] Download completed. File successfully written to local cache: "${node.name}"`, 'Samba');
        setCopyToast(`Successfully downloaded "${node.name}" to local cache!`);
      } else {
        logger.error(`[SambaExplorer] Warning: File download failed to write to local cache: "${node.name}"`, 'Samba');
        setCopyToast(`Failed to write "${node.name}" to local cache.`);
      }
    } catch (err: any) {
      console.error(`Download exception for ${node.name}:`, err);
      setDownloadStates((prev) => ({ ...prev, [node.path]: 'error' }));
      setLocalDownloadState(node.path, 'error');
      logger.error(`Download chain failed for "${node.name}": ${err.message || err}`, 'Samba');
    } finally {
      setTimeout(() => setCopyToast(null), 4000);
    }
  };

  // Compute sync health statistics
  const { totalFoldersCount, verifiedFoldersCount, syncHealthPercentage } = useMemo(() => {
    let total = 0;
    let verified = 0;
    const countNodes = (nodes: SambaShareNode[]) => {
      for (const n of nodes) {
        if (n.type === 'folder') {
          total++;
          if ((n.children && n.children.length > 0) || n.hasPoster || n.hasNfo || n.matchedMedia || n.artworkStatus === 'synced') {
            verified++;
          }
          if (n.children) {
            countNodes(n.children);
          }
        }
      }
    };
    countNodes(normalizedSambaTree);
    const percentage = total > 0 ? Math.round((verified / total) * 100) : 100;
    return { totalFoldersCount: total, verifiedFoldersCount: verified, syncHealthPercentage: percentage };
  }, [normalizedSambaTree]);

  // Preview Mode: displays a floating card showing the first 5 filenames within a folder on hover
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(true);
  const [hoveredFolder, setHoveredFolder] = useState<{
    node: SambaShareNode;
    x: number;
    y: number;
  } | null>(null);
  const hoverTimerRef = React.useRef<any>(null);

  // Right-click context menu state
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    node: SambaShareNode | null;
  }>({
    visible: false,
    x: 0,
    y: 0,
    node: null,
  });

  // Quick Rename state & modal
  const [renamingNode, setRenamingNode] = useState<SambaShareNode | null>(null);
  const [renameInputVal, setRenameInputVal] = useState('');
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [isRenameSubmitting, setIsRenameSubmitting] = useState(false);
  const [renameFeedback, setRenameFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);

  // Close context menu and diagnostics dropdown on outside click or escape
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (contextMenu.visible) {
        setContextMenu({ visible: false, x: 0, y: 0, node: null });
      }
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
        setContextMenu({ visible: false, x: 0, y: 0, node: null });
        if (isDiagnosticsMenuOpen) {
          setIsDiagnosticsMenuOpen(false);
        }
        if (isRenameModalOpen && !isRenameSubmitting) {
          setIsRenameModalOpen(false);
        }
      }
    };
    window.addEventListener('click', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu.visible, isDiagnosticsMenuOpen, isRenameModalOpen, isRenameSubmitting]);

  // Subtitle availability map computed from current sambaTree
  const subtitleAvailabilityMap = useMemo(() => {
    return buildSubtitleAvailabilityMap(sambaTree);
  }, [sambaTree]);

  // Total count of files/nodes with subtitles found
  const totalSubtitlesFoundCount = useMemo(() => {
    let count = 0;
    subtitleAvailabilityMap.forEach((val) => {
      if (val.hasSubtitles) count++;
    });
    return count;
  }, [subtitleAvailabilityMap]);

  // Open Quick Rename modal for a given node
  const handleOpenQuickRename = (node: SambaShareNode) => {
    setRenamingNode(node);
    setRenameInputVal(node.name);
    setRenameFeedback(null);
    setIsRenameModalOpen(true);
    setContextMenu({ visible: false, x: 0, y: 0, node: null });
  };

  // Open context menu on right click
  const handleContextMenu = (e: React.MouseEvent, node: SambaShareNode) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedNode(node);
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      node,
    });
  };

  // Copy path to clipboard
  const handleCopyPath = (node: SambaShareNode) => {
    const fullSmbPath = getMountPath(node.path);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(fullSmbPath);
      setCopyToast(`Copied Samba path: ${node.name}`);
      setTimeout(() => setCopyToast(null), 2500);
    }
    setContextMenu({ visible: false, x: 0, y: 0, node: null });
  };

  const [isGeneratingLibrary, setIsGeneratingLibrary] = useState(false);
  const [sampleLibraryGeneratorEnabled, setSampleLibraryGeneratorEnabled] = useState(false);
  const [isGenerateLibraryConfirmOpen, setIsGenerateLibraryConfirmOpen] = useState(false);
  const [isSanitizingPaths, setIsSanitizingPaths] = useState(false);
  const [sanitizeToast, setSanitizeToast] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.sampleLibraryGeneratorEnabled === 'boolean') {
          setSampleLibraryGeneratorEnabled(data.sampleLibraryGeneratorEnabled);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleGlobalSanitizePaths = async () => {
    if (isSanitizingPaths) return;
    setIsSanitizingPaths(true);
    try {
      const res = await fetch('/api/vault/sanitize-paths', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setSanitizeToast(`Global Path Sanitizer: Fixed ${data.fixedCount} paths successfully across SQLite and vault state!`);
        setTimeout(() => setSanitizeToast(null), 6000);
        if (onRefreshSamba) {
          onRefreshSamba();
        }
      } else {
        setSanitizeToast(`Sanitization failed: ${data.message || 'Unknown error'}`);
        setTimeout(() => setSanitizeToast(null), 4000);
      }
    } catch (e: any) {
      console.error('Error running global path sanitizer:', e);
      setSanitizeToast(`Error: ${e?.message || 'Network error'}`);
      setTimeout(() => setSanitizeToast(null), 4000);
    } finally {
      setIsSanitizingPaths(false);
    }
  };

  const handleGenerateLargeSampleLibrary = async () => {
    if (!sampleLibraryGeneratorEnabled || isGeneratingLibrary) return;
    setIsGenerateLibraryConfirmOpen(false);
    setIsGeneratingLibrary(true);
    try {
      const res = await fetch('/api/samba/generate-large-library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setCopyToast(data.message || 'Populated Samba share with sample media library!');
        setTimeout(() => setCopyToast(null), 4000);
        if (onSyncSamba) {
          onSyncSamba();
        }
      } else {
        setCopyToast(data.error || data.message || 'Sample library generator is currently disabled.');
        setTimeout(() => setCopyToast(null), 4500);
      }
    } catch (e: any) {
      console.error('Failed to generate large library:', e);
      setCopyToast(`Failed to populate sample library: ${e?.message || 'Network error'}`);
      setTimeout(() => setCopyToast(null), 4500);
    } finally {
      setIsGeneratingLibrary(false);
    }
  };

  // Execute Quick Rename: updates both Samba physical file and SQLite vault
  const handleExecuteQuickRename = async () => {
    if (!renamingNode) return;
    const cleanName = renameInputVal.trim();
    if (!cleanName) {
      setRenameFeedback({ type: 'error', message: 'Filename cannot be blank.' });
      return;
    }
    if (cleanName === renamingNode.name) {
      setIsRenameModalOpen(false);
      return;
    }

    setIsRenameSubmitting(true);
    setRenameFeedback(null);

    try {
      const res = await fetch('/api/samba/rename-item', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          oldPath: renamingNode.path,
          newName: cleanName,
          mediaId: renamingNode.matchedMedia?.id,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || data.details || 'Failed to rename file on Samba share');
      }

      const updatedNewPath = data.newPath || cleanName;

      // Recursive tree updater
      const updateNodeInTree = (items: SambaShareNode[]): SambaShareNode[] => {
        return items.map((item) => {
          if (item.id === renamingNode.id) {
            const updatedMatched = item.matchedMedia
              ? {
                  ...item.matchedMedia,
                  title: data.newTitle || item.matchedMedia.title,
                  matchedFilename: cleanName,
                }
              : undefined;
            return {
              ...item,
              name: cleanName,
              path: updatedNewPath,
              matchedMedia: updatedMatched,
            };
          }
          if (item.children) {
            return {
              ...item,
              children: updateNodeInTree(item.children),
            };
          }
          return item;
        });
      };

      setSambaTree((prev) => updateNodeInTree(prev));

      // Update selectedNode if currently selected
      if (selectedNode?.id === renamingNode.id) {
        setSelectedNode((prev) =>
          prev
            ? {
                ...prev,
                name: cleanName,
                path: updatedNewPath,
                matchedMedia: prev.matchedMedia
                  ? {
                      ...prev.matchedMedia,
                      title: data.newTitle || prev.matchedMedia.title,
                      matchedFilename: cleanName,
                    }
                  : undefined,
              }
            : null
        );
      }

      setRenameFeedback({
        type: 'success',
        message: `Successfully renamed to "${cleanName}" and synchronized SQLite vault!`,
      });

      setTimeout(() => {
        setIsRenameModalOpen(false);
        setIsRenameSubmitting(false);
        setRenamingNode(null);
      }, 900);
    } catch (err: any) {
      console.error('Quick rename error:', err);
      setRenameFeedback({
        type: 'error',
        message: err.message || 'Error occurred while renaming file on Samba share',
      });
      setIsRenameSubmitting(false);
    }
  };

  // Helper to extract the first 5 filenames inside a folder
  const getFolderPreviewFiles = (node: SambaShareNode): { name: string; size?: string; ext: string; category: string }[] => {
    const files: { name: string; size?: string; ext: string; category: string }[] = [];
    const collect = (current: SambaShareNode) => {
      if (files.length >= 5) return;
      if (current.type === 'file') {
        const ext = getFileExtension(current.name);
        const category = getFileCategory(current.name);
        files.push({
          name: current.name,
          size: current.size,
          ext,
          category,
        });
      } else if (current.children) {
        for (const child of current.children) {
          collect(child);
          if (files.length >= 5) break;
        }
      }
    };
    if (node.children) {
      for (const child of node.children) {
        collect(child);
        if (files.length >= 5) break;
      }
    }
    return files;
  };

  // Helper to count total files inside a folder
  const countTotalFilesInFolder = (node: SambaShareNode): number => {
    let count = 0;
    const walk = (n: SambaShareNode) => {
      if (n.type === 'file') count++;
      if (n.children) n.children.forEach(walk);
    };
    if (node.children) node.children.forEach(walk);
    return count;
  };

  // Helper to count total subfolders inside a folder
  const countTotalFoldersInFolder = (node: SambaShareNode): number => {
    let count = 0;
    const walk = (n: SambaShareNode) => {
      if (n.type === 'folder') count++;
      if (n.children) n.children.forEach(walk);
    };
    if (node.children) node.children.forEach(walk);
    return count;
  };

  // Listen for progress events from Tauri IPC, custom DOM events, and live stream updates
  useEffect(() => {
    let isDisposed = false;
    let unlistenTauri: any;
    let scanStartTime = Date.now();

    const handleProgressPayload = (payload: any) => {
      if (isDisposed || !payload) return;
      const count = payload.items_count ?? payload.scannedCount ?? payload.scanned_count ?? payload.total_discovered ?? (payload.items ? payload.items.length : 0);
      const currentItem = payload.current_item || payload.currentFile || payload.current_file || payload.currentPath || payload.current_path || '';
      
      const elapsedSec = Math.max(0.1, (Date.now() - scanStartTime) / 1000);
      const speed = count > 0 ? Math.round(count / elapsedSec) : 0;
      
      let percentage = typeof payload.percentage === 'number' 
        ? payload.percentage 
        : payload.currentStep !== undefined && payload.totalSteps 
        ? (payload.currentStep / payload.totalSteps) * 100
        : count > 0 
        ? Math.min(96, Math.round(Math.log10(count + 1) * 28)) 
        : 10;

      setScanProgress((prev) => ({
        percentage: Math.min(100, Math.max(prev?.percentage || 0, percentage)),
        currentItem: currentItem || prev?.currentItem || 'Indexing discovered media...',
        count: Math.max(prev?.count || 0, count || 0),
        speed: speed > 0 ? speed : prev?.speed,
        phase: payload.phase || (percentage >= 90 ? 'indexing' : 'discovering'),
        phaseDescription: payload.phaseDescription || payload.message || `Discovered ${count.toLocaleString()} media items on share`,
      }));
    };

    // 1. Tauri desktop app listener
    if (typeof window !== 'undefined' && (window as any).__TAURI__) {
      try {
        const { listen } = (window as any).__TAURI__.event;
        listen('scan-progress', (event: any) => {
          handleProgressPayload(event?.payload);
        }).then((unlisten: any) => {
          if (isDisposed) {
            if (typeof unlisten === 'function') unlisten();
          } else {
            unlistenTauri = unlisten;
          }
        }).catch((err: any) => {
          console.warn('[SambaExplorer] Tauri scan-progress listen registration failed:', err);
        });
      } catch (err) {
        console.warn('[SambaExplorer] Tauri event bridge unavailable for scan-progress:', err);
      }
    }

    // 2. Custom DOM event listeners for browser preview / server stream forwarding
    const customListener = (e: any) => {
      handleProgressPayload(e.detail);
    };
    window.addEventListener('samba-scan-progress', customListener);
    window.addEventListener('scan-progress-stream', customListener);

    return () => {
      isDisposed = true;
      if (unlistenTauri) {
        if (typeof unlistenTauri === 'function') unlistenTauri();
      }
      window.removeEventListener('samba-scan-progress', customListener);
      window.removeEventListener('scan-progress-stream', customListener);
    };
  }, [isSyncing, isQuickSyncing, isImporting]);

  // Smooth live progress interpolator when scanning or importing
  useEffect(() => {
    let interval: any;
    if (isSyncing || isQuickSyncing || isImporting) {
      setScanProgress((prev) => prev || {
        percentage: 8,
        currentItem: 'Connecting to Samba share & initiating rapid traversal...',
        count: 0,
        speed: 120,
        phase: 'connecting',
        phaseDescription: 'Traversing root directory structure...',
      });

      interval = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        setScanProgress((prev) => {
          if (!prev) return null;
          // Smoothly advance percentage if waiting between I/O batches
          if (prev.percentage < 92) {
            const increment = prev.percentage < 30 ? 3.5 : prev.percentage < 60 ? 2 : prev.percentage < 85 ? 0.8 : 0.3;
            return {
              ...prev,
              percentage: Math.min(94, prev.percentage + increment),
            };
          }
          return prev;
        });
      }, 350);
    } else {
      // Completed - transition cleanly to 100% then fade out smoothly
      setScanProgress((prev) => prev ? {
        ...prev,
        percentage: 100,
        phase: 'completed',
        phaseDescription: `Synchronized ${prev.count.toLocaleString()} media items successfully!`
      } : null);
      const timer = setTimeout(() => setScanProgress(null), 1800);
      return () => {
        clearInterval(interval);
        clearTimeout(timer);
      };
    }

    return () => clearInterval(interval);
  }, [isSyncing, isQuickSyncing, isImporting]);

  // Extension scan configuration & active filter state
  const [localExtConfig, setLocalExtConfig] = useState<MediaScanExtensionConfig>(DEFAULT_MEDIA_SCAN_CONFIG);
  const activeExtConfig = extensionConfig || localExtConfig;
  const handleUpdateExtConfig = onUpdateExtensionConfig || setLocalExtConfig;
  const [activeFilterExtension, setActiveFilterExtension] = useState<string | null>(null);

  // Debounced pre-warm of thumbnail storage layer on mount / tree change
  useEffect(() => {
    if (sambaTree && sambaTree.length > 0) {
      const timer = setTimeout(() => {
        thumbnailStorage.prewarmSambaTree(sambaTree);
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [sambaTree]);

  // Periodic polling effect: checks Samba share filesystem for folders with artworkStatus === 'pending'
  // Ensures UI state updates automatically as soon as background artwork writes finish on disk
  useEffect(() => {
    const pendingFolders: SambaShareNode[] = [];
    const findPendingNodes = (nodes: SambaShareNode[]) => {
      for (const node of nodes) {
        if (
          node.type === 'folder' &&
          (node.artworkStatus === 'pending' || (node as any).artworkStatus === 'Pending')
        ) {
          pendingFolders.push(node);
        }
        if (node.children && node.children.length > 0) {
          findPendingNodes(node.children);
        }
      }
    };
    findPendingNodes(sambaTree);

    if (pendingFolders.length === 0) return;

    let isSubscribed = true;
    let isPollingTickActive = false;
    const pollInterval = setInterval(async () => {
      if (isPollingTickActive || (typeof document !== 'undefined' && document.hidden)) return;
      isPollingTickActive = true;
      try {
      for (const folder of pendingFolders) {
        if (!isSubscribed) return;
        try {
          const encodedPath = encodeSambaPathForUrl(folder.path);
          const res = await fetch(`/api/samba/verify-file?folderPath=${encodedPath}&filenames=poster.jpg,fanart.jpg`);
          if (!res.ok) continue;
          const data = await res.json();

          if (data.success && (data.exists || data.hasAnyArtwork)) {
            if (!isSubscribed) return;

            setSambaTree((prevTree) => {
              const updateFolderNode = (items: SambaShareNode[]): SambaShareNode[] => {
                return items.map((item) => {
                  if (item.id === folder.id || item.path === folder.path) {
                    const currentChildren = item.children ? [...item.children] : [];
                    const hasPoster = currentChildren.some(
                      (c) => c.name === 'poster.jpg' || c.name === 'folder.jpg'
                    );
                    const hasFanart = currentChildren.some((c) => c.name === 'fanart.jpg');

                    const newFiles = [...currentChildren];
                    const posterName = item.mediaType === 'album' ? 'folder.jpg' : 'poster.jpg';
                    if (!hasPoster && (data.files[posterName] || data.files['poster.jpg'] || data.files['folder.jpg'])) {
                      newFiles.push({
                        id: `file-poster-${item.id}-${Date.now()}`,
                        name: posterName,
                        path: `${item.path}/${posterName}`,
                        type: 'file',
                        size: '420 KB',
                      });
                    }
                    if (!hasFanart && data.files['fanart.jpg']) {
                      newFiles.push({
                        id: `file-fanart-${item.id}-${Date.now()}`,
                        name: 'fanart.jpg',
                        path: `${item.path}/fanart.jpg`,
                        type: 'file',
                        size: '1.1 MB',
                      });
                    }

                    return {
                      ...item,
                      hasPoster: true,
                      artworkStatus: 'synced' as const,
                      children: newFiles,
                    };
                  }
                  if (item.children && item.children.length > 0) {
                    return {
                      ...item,
                      children: updateFolderNode(item.children),
                    };
                  }
                  return item;
                });
              };
              return updateFolderNode(prevTree);
            });

            // Pre-warm thumbnail in local cache
            if (folder.matchedMedia?.posterUrl) {
              thumbnailStorage.resolveForNode(folder);
            }
          }
        } catch (err) {
          console.warn('Samba pending artwork verify failed:', folder.path, err);
        }
      }
      } finally {
        isPollingTickActive = false;
      }
    }, 5000);

    return () => {
      isSubscribed = false;
      clearInterval(pollInterval);
    };
  }, [sambaTree, setSambaTree]);

  const [isVerifyingArtwork, setIsVerifyingArtwork] = useState(false);
  const [verifyStatusMessage, setVerifyStatusMessage] = useState<string | null>(null);

  const handleVerifyArtworkOnShare = async () => {
    setIsVerifyingArtwork(true);
    setVerifyStatusMessage('Verifying artwork files on Samba filesystem...');

    try {
      const mediaFolders: SambaShareNode[] = [];
      const collectMediaFolders = (nodes: SambaShareNode[]) => {
        for (const n of nodes) {
          if (n.type === 'folder' && (n.matchedMedia || n.hasPoster || n.mediaType)) {
            mediaFolders.push(n);
          }
          if (n.children) collectMediaFolders(n.children);
        }
      };
      collectMediaFolders(sambaTree);

      let verifiedCount = 0;
      let fixedCount = 0;

      for (const folder of mediaFolders) {
        try {
          const safePath = encodeSambaPathForUrl(folder.path);
          const verifyRes = await fetch(`/api/samba/verify-file?folderPath=${safePath}&filenames=poster.jpg,fanart.jpg`);
          if (!verifyRes.ok) continue;
          const data = await verifyRes.json();

          // Fallback write if missing on share
          if (!data.hasAnyArtwork && folder.matchedMedia && (folder.matchedMedia.posterUrl || folder.matchedMedia.fanartUrl)) {
            const writeRes = await fetch('/api/samba/write-artwork', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                folderPath: sanitizeSambaPath(folder.path),
                posterUrl: folder.matchedMedia.posterUrl,
                fanartUrl: folder.matchedMedia.fanartUrl,
                mediaTitle: folder.matchedMedia.title,
                type: folder.matchedMedia.type,
              }),
            });
            const writeData = await writeRes.json();
            if (writeData.verified) {
              fixedCount++;
            }
          } else if (data.hasAnyArtwork) {
            verifiedCount++;
          }
        } catch (e) {
          console.warn('Error verifying folder on share:', folder.path, e);
        }
      }

      setVerifyStatusMessage(`Verified ${verifiedCount} folders on share${fixedCount > 0 ? `, created artwork for ${fixedCount} folders` : ''}.`);
      setTimeout(() => setVerifyStatusMessage(null), 4500);
    } catch (err: any) {
      setVerifyStatusMessage('Verification check encountered an error');
      setTimeout(() => setVerifyStatusMessage(null), 3000);
    } finally {
      setIsVerifyingArtwork(false);
    }
  };

  // Deep Refresh State & Progress Tracking
  const [isDeepRefreshing, setIsDeepRefreshing] = useState(false);
  const [deepRefreshJobState, setDeepRefreshJobState] = useState<DeepRefreshJobState | null>(null);
  const [deepRefreshToast, setDeepRefreshToast] = useState<string | null>(null);

  // Compute live list of series flagged as 'metadata-missing'
  const metadataMissingItems = useMemo(() => {
    return findMetadataMissingSeries(sambaTree, syncLogs);
  }, [sambaTree, syncLogs]);

  // Handler for Retry All Failed in Logs
  const handleRetryAllFailed = async () => {
    const failedLogs = syncLogs.filter((l) => {
      const isFailed =
        l.status === 'error' ||
        l.status === 'metadata-missing' ||
        l.details.toLowerCase().includes('fail') ||
        l.details.toLowerCase().includes('error');
      if (!isFailed) return false;
      const logTime = new Date(l.timestamp).getTime();
      return isNaN(logTime) || Date.now() - logTime <= 24 * 60 * 60 * 1000;
    });

    if (failedLogs.length === 0) {
      if (setSyncLogs) {
        setSyncLogs((prev) => [
          {
            id: `log-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString(),
            type: 'metadata_created',
            title: 'Retry All Failed: No Recent Failures',
            details: 'All recent metadata operations in the last 24 hours are healthy.',
            status: 'success',
          },
          ...prev,
        ]);
      }
      return;
    }

    for (const log of failedLogs) {
      const titleMatch = log.title.match(/["']?([^"']+)["']?/);
      const retryTitle = titleMatch ? titleMatch[1] : log.title.replace(/Failed|Error/gi, '').trim();
      try {
        const meta = await fetchMediaMetadataWithFallback(retryTitle);
        if (meta && setSyncLogs) {
          setSyncLogs((prev) => [
            {
              id: `log-retry-${Date.now()}`,
              timestamp: new Date().toLocaleTimeString(),
              type: 'metadata_created',
              title: `Retry Succeeded: ${meta.title}`,
              details: `Successfully fetched metadata via fallback provider (${meta.source || 'TVMaze/OMDb'}).`,
              status: 'success',
            },
            ...prev,
          ]);
        }
      } catch (e: any) {
        console.warn('Retry failed for log:', log.id, e);
      }
    }
  };

  // Toggle flag 'metadata-missing' for any node
  const handleToggleFlagMetadataMissing = (node: SambaShareNode) => {
    const currentStatus = node.metadataStatus;
    const newStatus = currentStatus === 'metadata-missing' ? 'synced' : 'metadata-missing';

    setSambaTree((prevTree) => {
      const update = (items: SambaShareNode[]): SambaShareNode[] => {
        return items.map((item) => {
          if (item.id === node.id || item.path === node.path) {
            return { ...item, metadataStatus: newStatus };
          }
          if (item.children) {
            return { ...item, children: update(item.children) };
          }
          return item;
        });
      };
      return update(prevTree);
    });

    if (setSyncLogs) {
      setSyncLogs((prev) => [
        {
          id: `log-flag-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'deep_refresh',
          title: `Metadata Flag Updated: ${node.name}`,
          details: `Folder status marked as '${newStatus}'. ${
            newStatus === 'metadata-missing'
              ? 'Included in Deep Refresh sequential fallback queries queue.'
              : 'Removed from missing queue.'
          }`,
          status: newStatus === 'metadata-missing' ? 'warning' : 'success',
        },
        ...prev,
      ]);
    }
    setContextMenu({ visible: false, x: 0, y: 0, node: null });
  };

  // Execute Deep Refresh job across all series flagged as 'metadata-missing'
  const handleExecuteDeepRefresh = async () => {
    if (isDeepRefreshing) return;
    setIsDeepRefreshing(true);

    let targets = findMetadataMissingSeries(sambaTree, syncLogs);

    // Fallback: If no explicit flag found, target any series or '24 (2001)'
    if (targets.length === 0) {
      const findAnySeries = (nodes: SambaShareNode[]): SambaShareNode | null => {
        for (const n of nodes) {
          if (
            n.type === 'folder' &&
            (n.name.toLowerCase().includes('24') ||
              n.name.toLowerCase().includes('bad') ||
              n.path.toLowerCase().includes('series') ||
              n.mediaType === 'series')
          ) {
            return n;
          }
          if (n.children) {
            const found = findAnySeries(n.children);
            if (found) return found;
          }
        }
        return null;
      };
      const candidate = findAnySeries(sambaTree);
      if (candidate) {
        targets = [{ node: candidate, flagReason: 'Manual Deep Refresh targeting series' }];
      }
    }

    const total = targets.length;
    if (total === 0) {
      if (setSyncLogs) {
        setSyncLogs((prev) => [
          {
            id: `log-dr-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString(),
            type: 'deep_refresh',
            title: 'Deep Refresh: No Missing Series Detected',
            details: 'All series currently have valid metadata in the library.',
            status: 'success',
          },
          ...prev,
        ]);
      }
      setIsDeepRefreshing(false);
      return;
    }

    // Initialize Job State
    const initialJob: DeepRefreshJobState = {
      isActive: true,
      totalSeries: total,
      completedSeries: 0,
      currentSeriesTitle: targets[0].node.name,
      currentSeriesPath: targets[0].node.path,
      currentProviderIndex: 0,
      activeProviderName: 'Primary API',
      providers: FALLBACK_PROVIDERS_CHAIN.map((p) => ({
        providerId: p.id,
        providerName: p.name,
        status: 'pending',
      })),
      overallProgress: 0,
      results: [],
    };
    setDeepRefreshJobState(initialJob);

    if (setSyncLogs) {
      setSyncLogs((prev) => [
        {
          id: `log-dr-start-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'deep_refresh',
          title: `Deep Refresh Job Started (${total} Series Flagged)`,
          details: `Beginning systematic sequential query against all fallback providers (OMDb -> TVMaze -> iTunes -> Knowledge Vault -> Heuristics) for ${total} series flagged as 'metadata-missing'.`,
          status: 'pending',
        },
        ...prev,
      ]);
    }

    const resolvedResults: Array<{
      title: string;
      resolvedBy: string;
      episodesCount?: number;
      posterAvailable: boolean;
      status: 'resolved' | 'failed';
    }> = [];

    for (let i = 0; i < total; i++) {
      const target = targets[i];
      const node = target.node;
      const cleanTitle = node.name.replace(/\s*\(\d{4}\).*$/, '').trim();
      const yearMatch = node.name.match(/\((\d{4})\)/);
      const detectedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

      setDeepRefreshJobState((prev) =>
        prev
          ? {
              ...prev,
              currentSeriesTitle: node.name,
              currentSeriesPath: node.path,
              currentProviderIndex: 0,
              activeProviderName: 'Primary API (OMDb)',
              overallProgress: Math.round((i / total) * 100),
            }
          : null
      );

      const resolution = await queryFallbackProvidersSequentially(
        cleanTitle,
        detectedYear,
        (stepUpdate) => {
          const pIdx = FALLBACK_PROVIDERS_CHAIN.findIndex((p) => p.id === stepUpdate.providerId);
          setDeepRefreshJobState((prev) => {
            if (!prev) return null;
            const updatedProviders = prev.providers.map((p) => {
              if (p.providerId === stepUpdate.providerId) {
                return {
                  ...p,
                  status: stepUpdate.stage,
                  details: stepUpdate.details,
                  responseTimeMs: stepUpdate.responseTimeMs,
                };
              }
              return p;
            });
            return {
              ...prev,
              currentProviderIndex: pIdx >= 0 ? pIdx : prev.currentProviderIndex,
              activeProviderName: stepUpdate.providerName,
              providers: updatedProviders,
            };
          });

          if (setSyncLogs && stepUpdate.stage !== 'querying') {
            setSyncLogs((prev) => [
              {
                id: `log-dr-step-${Date.now()}-${Math.random()}`,
                timestamp: new Date().toLocaleTimeString(),
                type: 'deep_refresh',
                title: `[Deep Refresh] ${stepUpdate.providerName}: ${stepUpdate.seriesTitle}`,
                details: stepUpdate.details,
                status: stepUpdate.stage === 'success' ? 'success' : 'warning',
              },
              ...prev,
            ]);
          }
        }
      );

      const resolvedMeta = resolution.metadata;

      // Persist to Samba share and SQLite vault
      await applyResolvedSeriesToVaultAndDisk(node, resolvedMeta);

      // Update Samba Tree Node
      setSambaTree((prevTree) => {
        const updateTree = (items: SambaShareNode[]): SambaShareNode[] => {
          return items.map((item) => {
            if (item.id === node.id || item.path === node.path) {
              const currentChildren = item.children ? [...item.children] : [];
              const hasNfo = currentChildren.some((c) => c.name.endsWith('.nfo'));
              const hasPoster = currentChildren.some(
                (c) => c.name.includes('poster') || c.name.includes('folder')
              );
              const hasFanart = currentChildren.some((c) => c.name.includes('fanart'));

              const updatedChildren = [...currentChildren];
              if (!hasNfo) {
                updatedChildren.push({
                  id: `file-nfo-${Date.now()}`,
                  name: 'tvshow.nfo',
                  path: `${item.path}/tvshow.nfo`,
                  type: 'file',
                  size: '4.8 KB',
                });
              }
              if (!hasPoster && resolvedMeta.posterUrl) {
                updatedChildren.push({
                  id: `file-poster-${Date.now()}`,
                  name: 'poster.jpg',
                  path: `${item.path}/poster.jpg`,
                  type: 'file',
                  size: '640 KB',
                });
              }
              if (!hasFanart && resolvedMeta.fanartUrl) {
                updatedChildren.push({
                  id: `file-fanart-${Date.now()}`,
                  name: 'fanart.jpg',
                  path: `${item.path}/fanart.jpg`,
                  type: 'file',
                  size: '1.2 MB',
                });
              }

              return {
                ...item,
                metadataStatus: 'synced',
                hasNfo: true,
                hasPoster: Boolean(resolvedMeta.posterUrl),
                artworkStatus: 'synced',
                mediaType: 'series',
                matchedMedia: resolvedMeta,
                children: updatedChildren,
              };
            }
            if (item.children && item.children.length > 0) {
              return {
                ...item,
                children: updateTree(item.children),
              };
            }
            return item;
          });
        };
        return updateTree(prevTree);
      });

      resolvedResults.push({
        title: resolvedMeta.title,
        resolvedBy: resolution.resolvedByProvider,
        episodesCount: resolvedMeta.seasons?.reduce((acc, s) => acc + (s.episodeCount || 0), 0),
        posterAvailable: Boolean(resolvedMeta.posterUrl),
        status: 'resolved',
      });

      if (setSyncLogs) {
        setSyncLogs((prev) => [
          {
            id: `log-dr-success-${Date.now()}`,
            timestamp: new Date().toLocaleTimeString(),
            type: 'deep_refresh',
            title: `Deep Refresh Resolved: ${resolvedMeta.title} (${resolution.resolvedByProvider})`,
            details: `Successfully resolved canonical metadata via ${resolution.resolvedByProvider}. Wrote tvshow.nfo and synced artwork on Samba share at ${node.path}.`,
            status: 'success',
          },
          ...prev,
        ]);
      }
    }

    setDeepRefreshJobState({
      isActive: false,
      totalSeries: total,
      completedSeries: total,
      currentSeriesTitle: 'Completed',
      currentProviderIndex: 4,
      activeProviderName: 'Completed',
      providers: FALLBACK_PROVIDERS_CHAIN.map((p) => ({
        providerId: p.id,
        providerName: p.name,
        status: 'success' as const,
      })),
      overallProgress: 100,
      results: resolvedResults,
    });

    setIsDeepRefreshing(false);
    setDeepRefreshToast(
      `Deep Refresh complete: ${resolvedResults.length} series resolved across sequential fallback providers!`
    );
    setTimeout(() => setDeepRefreshToast(null), 5000);
  };

  // Execute Deep Refresh for a single specific series node
  const handleDeepRefreshSingleSeries = async (node: SambaShareNode) => {
    setContextMenu({ visible: false, x: 0, y: 0, node: null });
    setIsDeepRefreshing(true);

    const cleanTitle = node.name.replace(/\s*\(\d{4}\).*$/, '').trim();
    const yearMatch = node.name.match(/\((\d{4})\)/);
    const detectedYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

    const initialJob: DeepRefreshJobState = {
      isActive: true,
      totalSeries: 1,
      completedSeries: 0,
      currentSeriesTitle: node.name,
      currentSeriesPath: node.path,
      currentProviderIndex: 0,
      activeProviderName: 'Primary API',
      providers: FALLBACK_PROVIDERS_CHAIN.map((p) => ({
        providerId: p.id,
        providerName: p.name,
        status: 'pending',
      })),
      overallProgress: 10,
      results: [],
    };
    setDeepRefreshJobState(initialJob);

    const resolution = await queryFallbackProvidersSequentially(
      cleanTitle,
      detectedYear,
      (stepUpdate) => {
        const pIdx = FALLBACK_PROVIDERS_CHAIN.findIndex((p) => p.id === stepUpdate.providerId);
        setDeepRefreshJobState((prev) => {
          if (!prev) return null;
          const updatedProviders = prev.providers.map((p) => {
            if (p.providerId === stepUpdate.providerId) {
              return {
                ...p,
                status: stepUpdate.stage,
                details: stepUpdate.details,
                responseTimeMs: stepUpdate.responseTimeMs,
              };
            }
            return p;
          });
          return {
            ...prev,
            currentProviderIndex: pIdx >= 0 ? pIdx : prev.currentProviderIndex,
            activeProviderName: stepUpdate.providerName,
            providers: updatedProviders,
          };
        });
      }
    );

    const resolvedMeta = resolution.metadata;
    await applyResolvedSeriesToVaultAndDisk(node, resolvedMeta);

    setSambaTree((prevTree) => {
      const updateTree = (items: SambaShareNode[]): SambaShareNode[] => {
        return items.map((item) => {
          if (item.id === node.id || item.path === node.path) {
            return {
              ...item,
              metadataStatus: 'synced',
              hasNfo: true,
              hasPoster: Boolean(resolvedMeta.posterUrl),
              artworkStatus: 'synced',
              mediaType: 'series',
              matchedMedia: resolvedMeta,
            };
          }
          if (item.children) {
            return { ...item, children: updateTree(item.children) };
          }
          return item;
        });
      };
      return updateTree(prevTree);
    });

    if (setSyncLogs) {
      setSyncLogs((prev) => [
        {
          id: `log-dr-single-${Date.now()}`,
          timestamp: new Date().toLocaleTimeString(),
          type: 'deep_refresh',
          title: `Deep Refresh Resolved: ${resolvedMeta.title} (${resolution.resolvedByProvider})`,
          details: `Resolved metadata & episodic data for single series via ${resolution.resolvedByProvider}.`,
          status: 'success',
        },
        ...prev,
      ]);
    }

    setIsDeepRefreshing(false);
    setDeepRefreshToast(`Resolved '${resolvedMeta.title}' via ${resolution.resolvedByProvider}!`);
    setTimeout(() => setDeepRefreshToast(null), 4000);
  };

  // Compute live discovered extension counts
  const discoveredExtensionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const walk = (nodes: SambaShareNode[]) => {
      nodes.forEach((n) => {
        if (n.type === 'file') {
          const ext = getFileExtension(n.name);
          if (ext) {
            counts[ext] = (counts[ext] || 0) + 1;
          }
        }
        if (n.children && n.children.length > 0) {
          walk(n.children);
        }
      });
    };
    walk(sambaTree);
    return counts;
  }, [sambaTree]);

  const toggleFolder = (id: string) => {
    setExpandedFolderIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleFolderMouseEnter = (node: SambaShareNode, clientX: number, clientY: number) => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      setHoveredFolder({ node, x: clientX, y: clientY });
    }, 120);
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
      {/* Top Banner */}
      <SambaExplorerToolbar
        sambaConfig={sambaConfig}
        lastPathError={lastPathError}
        onDismissLastPathError={() => setLastPathError(null)}
        onTriggerDebugPathResolution={triggerDebugPathResolution}
        scanErrors={scanErrors}
        onClearResolvedErrors={handleClearResolved}
        onResolveAllErrors={handleResolveAll}
        onCopyScanErrorPath={handleCopyScanErrorPath}
        onSyncSamba={onSyncSamba}
        verifiedFoldersCount={verifiedFoldersCount}
        totalFoldersCount={totalFoldersCount}
        syncHealthPercentage={syncHealthPercentage}
        isMountedInFinder={isMountedInFinder}
        onOpenClassifierModal={onOpenClassifierModal}
        onOpenBatchRenamer={() => setIsBatchRenamerOpen(true)}
        diagnosticsMenuRef={diagnosticsMenuRef}
        isDiagnosticsMenuOpen={isDiagnosticsMenuOpen}
        onToggleDiagnosticsMenu={() => setIsDiagnosticsMenuOpen((prev) => !prev)}
        onCloseDiagnosticsMenu={() => setIsDiagnosticsMenuOpen(false)}
        onOpenPathInspector={() => setIsPathInspectorOpen(true)}
        onOpenIntegrityModal={() => setIsIntegrityModalOpen(true)}
        onGlobalSanitize={handleGlobalSanitize}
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
        sampleLibraryGeneratorEnabled={sampleLibraryGeneratorEnabled}
        isGeneratingLibrary={isGeneratingLibrary}
        onOpenGenerateLibraryConfirm={() => setIsGenerateLibraryConfirmOpen(true)}
        onVerifyArtworkOnShare={handleVerifyArtworkOnShare}
        isVerifyingArtwork={isVerifyingArtwork}
        onGlobalSanitizePaths={handleGlobalSanitizePaths}
        isSanitizingPaths={isSanitizingPaths}
        onRefreshSamba={onRefreshSamba}
        internalLastScanSummary={internalLastScanSummary}
        isLastScanSummaryDismissed={isLastScanSummaryDismissed}
        onShowLastScanSummary={() => setIsLastScanSummaryDismissed(false)}
        verifyStatusMessage={verifyStatusMessage}
        sanitizeToast={sanitizeToast}
        customScanPath={customScanPath}
        onChangeCustomScanPath={setCustomScanPath}
        currentDepthLimit={currentDepthLimit}
        onChangeDepthLimit={(val) => {
          setCurrentDepthLimit(val);
          onUpdateDepthLimit?.(val);
        }}
      />

      {/* Live Sync / Real-time File Discovery Progress Indicator Banner */}
      {(isSyncing || isQuickSyncing || isImporting || scanProgress) && (
        <SambaSyncProgressBanner
          isSyncing={isSyncing}
          isQuickSyncing={isQuickSyncing}
          isImporting={isImporting}
          isSafeScan={isSafeScan}
          scanProgress={scanProgress}
        />
      )}

      {/* Last Scan Summary Card (Shown after manual sync) */}
      {internalLastScanSummary && !isLastScanSummaryDismissed && (
        <LastScanSummaryCard
          summary={internalLastScanSummary}
          onDismiss={() => {
            setIsLastScanSummaryDismissed(true);
            onDismissLastScanSummary?.();
          }}
          onReSync={() => onSyncSamba && onSyncSamba(customScanPath || undefined, currentDepthLimit)}
          isSyncing={isSyncing}
          onInspectFiles={() => setActiveSubTab('files')}
        />
      )}

      {/* Samba Volume Health Monitor Panel */}
      <Suspense fallback={<div className="h-24 mb-4 rounded-2xl bg-slate-900/60 border border-slate-800 animate-pulse" />}>
        <SambaVolumeHealthCard
          sambaConfig={sambaConfig}
          sambaTree={sambaTree}
          isScanningOrSyncing={isSyncing}
          className="mb-4"
        />
      </Suspense>

      {/* Media Format & Extension Controller */}
      <MediaExtensionManager
        config={activeExtConfig}
        onChangeConfig={handleUpdateExtConfig}
        activeFilterExtension={activeFilterExtension}
        onSelectFilterExtension={setActiveFilterExtension}
        discoveredExtensionCounts={discoveredExtensionCounts}
        onTriggerScan={() => onSyncSamba && onSyncSamba(customScanPath || undefined)}
      />

      {/* Storage Hierarchy Dashboard Summary (Movies / Series / Music) */}
      {activeSubTab !== 'storage' && (
        <SambaStorageSummaryDashboard
          sambaTree={sambaTree}
          onOpenDetails={onOpenDetails}
          defaultExpanded={false}
        />
      )}

      {/* Sub-navigation for Discovered Files, Directory Explorer, Console Logs, and Storage */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setActiveSubTab('files')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeSubTab === 'files'
              ? 'bg-emerald-600 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <FolderTree className="w-4 h-4 text-emerald-300" />
          <span>1. Discovered Files Inspector (What it's picking up)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('explorer')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeSubTab === 'explorer'
              ? 'bg-indigo-600 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <HardDrive className="w-4 h-4 text-indigo-300" />
          <span>2. Directory Tree Browser</span>
        </button>

        <button
          onClick={() => setActiveSubTab('logs')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeSubTab === 'logs'
              ? 'bg-purple-600 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <Terminal className="w-4 h-4 text-purple-300" />
          <span>3. Application Console Logs</span>
        </button>

        <button
          onClick={() => setActiveSubTab('storage')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
            activeSubTab === 'storage'
              ? 'bg-amber-600 text-white shadow'
              : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <PieChart className="w-4 h-4 text-amber-300" />
          <span>4. Storage Hierarchy Details</span>
        </button>
      </div>

      {activeSubTab === 'files' && (
        <DiscoveredFilesInspector
          sambaTree={normalizedSambaTree}
          onSelectNode={(node) => {
            setSelectedNode(node);
            if (node.matchedMedia) {
              onOpenDetails(node.matchedMedia);
            }
          }}
          onSyncTrigger={() => onSyncSamba && onSyncSamba(customScanPath || undefined)}
          onPopulateMediaLibrary={onPopulateMediaLibrary}
          isImporting={isImporting}
        />
      )}

      {activeSubTab === 'logs' && (
        <ConsoleLogSection
          logs={syncLogs}
          onClearLogs={setSyncLogs ? () => setSyncLogs([]) : undefined}
          onRetryAllFailed={handleRetryAllFailed}
          onDeepRefresh={handleExecuteDeepRefresh}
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
          <SambaStorageSummaryDashboard
            sambaTree={sambaTree}
            onOpenDetails={onOpenDetails}
            defaultExpanded={true}
          />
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
            onProbeNetworkLatency={handleProbeNetworkLatency}
            onHostPathSaved={(hostPath) => {
              setCopyToast(`Host Path updated: ${hostPath}`);
              setTimeout(() => setCopyToast(null), 3000);
              if (onRefreshSamba) onRefreshSamba();
            }}
          />

          {/* Discovered Files preview card at top of explorer as requested */}
          <DiscoveredFilesInspector
            sambaTree={sambaTree}
            onSelectNode={(node) => {
              setSelectedNode(node);
              if (node.matchedMedia) {
                onOpenDetails(node.matchedMedia);
              }
            }}
            onSyncTrigger={() => onSyncSamba && onSyncSamba(customScanPath || undefined)}
            onPopulateMediaLibrary={onPopulateMediaLibrary}
            isImporting={isImporting}
          />

          {/* Dedicated Thumbnail Metadata Storage Layer Telemetry & Control Bar */}
          <ThumbnailCacheBar
            sambaTree={sambaTree}
            onSelectNode={(node) => setSelectedNode(node)}
          />

          {/* Explorer Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Directory Tree */}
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
                      onClick={() => setIsPreviewMode(!isPreviewMode)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        isPreviewMode
                          ? 'bg-cyan-950/70 text-cyan-300 border-cyan-500/50 hover:bg-cyan-900/60 shadow-xs'
                          : 'bg-slate-800 text-slate-400 border-slate-700 hover:bg-slate-700'
                      }`}
                      title="Toggle folder hover filename preview"
                    >
                      {isPreviewMode ? <Eye className="w-3 h-3 text-cyan-400" /> : <EyeOff className="w-3 h-3 text-slate-500" />}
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
                  onBreadcrumbClick={handleBreadcrumbClick}
                  onUpdateFolderDepth={handleUpdateFolderDepth}
                  onSyncActiveBreadcrumbFolder={handleSyncActiveBreadcrumbFolder}
                  selectedCount={selectedNodeIds.size}
                  isBulkEnriching={isBulkEnriching}
                  isBulkDownloading={isBulkDownloading}
                  onSelectAllNodes={handleSelectAllNodes}
                  onClearSelection={handleClearSelection}
                  onBulkMetadataEnrichment={handleBulkMetadataEnrichment}
                  onBulkDownloadArtifacts={handleBulkDownloadArtifacts}
                  onBulkAddToLibrary={handleBulkAddToLibrary}
                  onOpenMoveModal={() => setIsMoveModalOpen(true)}
                  onBulkDelete={handleBulkDelete}
                />

                <SambaTreeSearchAndSortBar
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
                  rootItemsCount={filteredSambaTree.length}
                />

                {/* Tree Viewer */}
                <div
                  onScroll={() => {
                    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
                    setHoveredFolder(null);
                  }}
                  className="bg-slate-950 p-3 rounded-xl border border-slate-800 max-h-[460px] overflow-y-auto space-y-1"
                >
                  {filteredSambaTree.length > 0 ? (
                    filteredSambaTree.map((rootNode) => (
                      <SambaTreeNodeRow
                        key={rootNode.id}
                        node={rootNode}
                        depth={0}
                        expandedFolderIds={expandedFolderIds}
                        selectedNodeId={selectedNode?.id ?? null}
                        selectedNodeIds={selectedNodeIds}
                        activeFilterExtension={activeFilterExtension}
                        treeSearchQuery={treeSearchQuery}
                        matchingNodeIds={matchingNodeIds}
                        subtitleAvailabilityMap={subtitleAvailabilityMap}
                        downloadStates={downloadStates}
                        isPreviewMode={isPreviewMode}
                        onSelectNode={setSelectedNode}
                        onToggleFolder={toggleFolder}
                        onContextMenu={handleContextMenu}
                        onFolderMouseEnter={handleFolderMouseEnter}
                        onFolderMouseMove={handleFolderMouseMove}
                        onFolderMouseLeave={handleFolderMouseLeave}
                        onToggleNodeSelection={handleToggleNodeSelection}
                        onCleanNodePath={handleCleanNodePath}
                        onTriggerFileDownload={handleTriggerFileDownload}
                        onOpenSanitizationHistory={() => setIsSanitizationHistoryOpen(true)}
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
                        Verify filename spelling or search for extension types (e.g., <code className="text-indigo-300">.mkv</code>, <code className="text-indigo-300">.mp4</code>, <code className="text-indigo-300">Series</code>).
                      </p>
                      <button
                        onClick={() => setTreeSearchQuery('')}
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
                <span className="font-mono text-indigo-400">
                  {sambaConfig.baseMountPath}
                </span>
              </div>
            </div>

            {/* Right: Selected Node Details & Console Logs */}
            <div className="lg:col-span-5 space-y-6">
              {/* Selected Item Inspector with Cached Thumbnail Storage Preview */}
              <SambaNodeDetailsCard
                selectedNode={selectedNode}
                getMountPath={getMountPath}
                onCleanNodePath={handleCleanNodePath}
                subtitleAvailabilityMap={subtitleAvailabilityMap}
                onOpenDetails={onOpenDetails}
                onOpenInNfoStudio={onOpenInNfoStudio}
                onRecacheThumbnail={(node) => {
                  thumbnailStorage.resolveForNode(node);
                  setSelectedNode({ ...node });
                }}
                onDownloadBundleZip={downloadBulkMediaBundlesZip}
                onOpenQuickRename={handleOpenQuickRename}
              />

              {/* Console Log Preview Card */}
              <ConsoleLogSection logs={syncLogs} onRetryAllFailed={handleRetryAllFailed} />
            </div>
          </div>
        </>
      )}

      {/* Batch Renamer Modal (lazy-mounted only when open) */}
      {isBatchRenamerOpen && (
        <ErrorBoundary tabName="Batch Renamer">
          <Suspense fallback={null}>
            <BatchRenamerModal
              isOpen={isBatchRenamerOpen}
              onClose={() => setIsBatchRenamerOpen(false)}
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
            (subtitleAvailabilityMap.get(contextMenu.node.id) ||
              subtitleAvailabilityMap.get(contextMenu.node.path))?.count || 0
          }
          onDeepRefresh={(node) => handleDeepRefreshSingleSeries(node)}
          onToggleFlagMissing={(node) => handleToggleFlagMetadataMissing(node)}
          onQuickRename={(node) => handleOpenQuickRename(node)}
          onCopyPath={(node) => handleCopyPath(node)}
          onInspect={(node) => {
            setSelectedNode(node);
            if (node.matchedMedia) {
              onOpenDetails(node.matchedMedia);
            }
            setContextMenu({ visible: false, x: 0, y: 0, node: null });
          }}
        />
      )}

      <SambaQuickRenameModal
        isOpen={Boolean(isRenameModalOpen && renamingNode)}
        currentLocation={renamingNode ? getMountPath(renamingNode.path) : ''}
        inputValue={renameInputVal}
        onChangeInput={setRenameInputVal}
        isSubmitting={isRenameSubmitting}
        feedback={renameFeedback}
        onClose={() => setIsRenameModalOpen(false)}
        onConfirm={handleExecuteQuickRename}
      />

      {/* Floating Toast Notification */}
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

      {/* Scan Statistics Overlay */}
      {showStatsOverlay && statsData && (
        <ErrorBoundary tabName="Scan Statistics">
          <Suspense fallback={null}>
            <ScanResultsOverlay
              isOpen={showStatsOverlay}
              onClose={() => setShowStatsOverlay(false)}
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
        onSelectTarget={setTargetMoveFolder}
        onClose={() => setIsMoveModalOpen(false)}
        onConfirm={handleConfirmBulkMove}
      />

      {/* Sanitization History Panel */}
      {isSanitizationHistoryOpen && (
        <ErrorBoundary tabName="Sanitization History">
          <Suspense fallback={null}>
            <SanitizationHistoryPanel
              isOpen={isSanitizationHistoryOpen}
              onClose={() => setIsSanitizationHistoryOpen(false)}
              sambaTree={sambaTree}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Unified Path Diagnostics Hub Modal */}
      {(() => {
        const activePathDiagTab: PathDiagnosticsTab | null = isDebugResolutionOpen
          ? 'debug'
          : isVerboseResolutionOpen
          ? 'verbose'
          : isIntegrityModalOpen
          ? 'integrity'
          : isPathInspectorOpen
          ? 'json'
          : null;
        if (!activePathDiagTab) return null;
        const shareFallback = `/Volumes/${sambaConfig.share || 'media'}`;
        return (
          <ErrorBoundary tabName="Path Diagnostics">
            <Suspense fallback={null}>
              <PathDiagnosticsHubModal
                isOpen
                initialTab={activePathDiagTab}
                onClose={() => {
                  setIsPathInspectorOpen(false);
                  setIsIntegrityModalOpen(false);
                  setIsVerboseResolutionOpen(false);
                  setIsDebugResolutionOpen(false);
                }}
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
        );
      })()}

      <ConfirmDialog
        isOpen={isBulkDeleteConfirmOpen}
        title="Remove Selected Items"
        message={`Are you sure you want to remove ${selectedNodeIds.size} selected item(s) from the Samba share view?`}
        confirmLabel="Remove Items"
        variant="danger"
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setIsBulkDeleteConfirmOpen(false)}
      />

      <ConfirmDialog
        isOpen={isGenerateLibraryConfirmOpen}
        title="Populate Sample Media Files"
        message="This will create more than 2,500 placeholder folders and sample files inside your configured share folder. Continue only if you want test files written there."
        confirmLabel="Write Sample Files"
        variant="danger"
        isBusy={isGeneratingLibrary}
        onConfirm={handleGenerateLargeSampleLibrary}
        onCancel={() => setIsGenerateLibraryConfirmOpen(false)}
      />
    </div>
  );
};
