import React, { useState, useEffect } from 'react';
import type { SambaShareNode } from '../../types';
import { queryFallbackProvidersSequentially, applyResolvedSeriesToVaultAndDisk } from '../../utils/deepRefreshService';
import { triggerFileDownload, setLocalDownloadState } from '../../utils/tauriBridge';
import { downloadBulkMediaBundlesZip } from '../../utils/zipDownloader';
import { logger } from '../../utils/loggerService';

interface UseSambaBulkActionsParams {
  sambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  filteredSambaTree: SambaShareNode[];
  onPopulateMediaLibrary?: () => void;
  setCopyToast: (msg: string | null) => void;
}

export function useSambaBulkActions({
  sambaTree,
  setSambaTree,
  filteredSambaTree,
  onPopulateMediaLibrary,
  setCopyToast,
}: UseSambaBulkActionsParams) {
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [selectedNodesMap, setSelectedNodesMap] = useState<Map<string, SambaShareNode>>(new Map());
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [targetMoveFolder, setTargetMoveFolder] = useState<SambaShareNode | null>(null);
  const [isBulkEnriching, setIsBulkEnriching] = useState(false);
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [downloadStates, setDownloadStates] = useState<Record<string, 'pending' | 'downloading' | 'cached' | 'error'>>({});

  // Synchronize download states whenever the sambaTree changes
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

  const handleToggleNodeSelection = (node: SambaShareNode, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    setSelectedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return next;
    });

    setSelectedNodesMap((prev) => {
      const next = new Map(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.set(node.id, node);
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

  const handleConfirmBulkMove = () => {
    if (!targetMoveFolder || selectedNodeIds.size === 0) return;

    const count = selectedNodeIds.size;
    const itemsToMove = Array.from(selectedNodesMap.values());

    const removeSelected = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes
        .filter((node) => !selectedNodeIds.has(node.id))
        .map((node) => ({
          ...node,
          children: node.children ? removeSelected(node.children) : undefined,
        }));
    };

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

    setSambaTree((prev) => insertIntoTarget(removeSelected(prev)));

    setCopyToast(`Moved ${count} item(s) into ${targetMoveFolder.name}!`);
    setTimeout(() => setCopyToast(null), 3500);
    setIsMoveModalOpen(false);
    setTargetMoveFolder(null);
    handleClearSelection();
  };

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
          () => {}
        );

        const resolvedMeta = resolution.metadata;
        if (resolvedMeta) {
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

  const handleBulkDownloadArtifacts = async () => {
    if (selectedNodeIds.size === 0 || isBulkDownloading) return;
    setIsBulkDownloading(true);
    setCopyToast(`Packaging artifacts for ${selectedNodeIds.size} item(s)...`);

    try {
      const selectedNodes = Array.from(selectedNodesMap.values());
      await downloadBulkMediaBundlesZip(selectedNodes);
      setCopyToast(`Successfully downloaded ZIP package with artifacts for ${selectedNodes.length} item(s)!`);
    } catch (err: unknown) {
      console.error('Bulk artifact download failed:', err);
      const msg = err instanceof Error ? err.message : String(err);
      setCopyToast(`Failed to package bulk artifacts: ${msg}`);
    } finally {
      setIsBulkDownloading(false);
      setTimeout(() => setCopyToast(null), 4500);
      handleClearSelection();
    }
  };

  const handleTriggerFileDownload = async (node: SambaShareNode) => {
    if (node.type !== 'file') return;

    logger.info(`[SambaExplorer] Triggering file download stream for media: "${node.name}"`, 'Samba');

    setDownloadStates((prev) => ({ ...prev, [node.path]: 'downloading' }));
    setLocalDownloadState(node.path, 'downloading');

    try {
      const finalState = await triggerFileDownload(node.path, node.name);

      setDownloadStates((prev) => ({ ...prev, [node.path]: finalState }));

      if (finalState === 'cached') {
        logger.success(`[SambaExplorer] Download completed. File successfully written to local cache: "${node.name}"`, 'Samba');
        setCopyToast(`Successfully downloaded "${node.name}" to local cache!`);
      } else {
        logger.error(`[SambaExplorer] Direct local download unavailable for "${node.name}" (desktop app required).`, 'Samba');
        setCopyToast(`Direct local cache download requires the desktop app for "${node.name}".`);
      }
    } catch (err: unknown) {
      console.error(`Download exception for ${node.name}:`, err);
      const msg = err instanceof Error ? err.message : String(err);
      setDownloadStates((prev) => ({ ...prev, [node.path]: 'error' }));
      setLocalDownloadState(node.path, 'error');
      logger.error(`Download chain failed for "${node.name}": ${msg}`, 'Samba');
      setCopyToast(`Download failed for "${node.name}": ${err instanceof Error ? err.message : 'Unavailable'}`);
    } finally {
      setTimeout(() => setCopyToast(null), 4000);
    }
  };

  return {
    selectedNodeIds,
    selectedNodesMap,
    isBulkDeleteConfirmOpen,
    setIsBulkDeleteConfirmOpen,
    isMoveModalOpen,
    setIsMoveModalOpen,
    targetMoveFolder,
    setTargetMoveFolder,
    isBulkEnriching,
    isBulkDownloading,
    downloadStates,
    handleToggleNodeSelection,
    handleClearSelection,
    handleSelectAllNodes,
    handleBulkDelete,
    handleConfirmBulkDelete,
    handleBulkAddToLibrary,
    handleConfirmBulkMove,
    handleBulkMetadataEnrichment,
    handleBulkDownloadArtifacts,
    handleTriggerFileDownload,
  };
}
