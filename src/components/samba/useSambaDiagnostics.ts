import { useState, useEffect } from 'react';
import type { SambaShareNode } from '../../types';
import { sanitizeSambaPath, sanitizeFilename } from '../../utils/pathSanitizer';
import { cleanPathValue } from '../../utils/sambaExplorerHelpers';
import { sanitizationTracker } from '../../utils/sanitizationTracker';
import { logger } from '../../utils/loggerService';
import { checkLocalFileAvailability } from '../../utils/tauriBridge';

export interface UseSambaDiagnosticsOptions {
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  selectedNode: SambaShareNode | null;
  setSelectedNode: React.Dispatch<React.SetStateAction<SambaShareNode | null>>;
  onSyncSamba?: (customScanPath?: string, depthLimit?: number) => Promise<void>;
  onRefreshSamba: () => void;
  setCopyToast: (msg: string | null) => void;
  closeContextMenu: () => void;
}

export function useSambaDiagnostics({
  setSambaTree,
  selectedNode,
  setSelectedNode,
  onSyncSamba,
  onRefreshSamba,
  setCopyToast,
  closeContextMenu,
}: UseSambaDiagnosticsOptions) {
  const [lastPathError, setLastPathError] = useState<{
    path: string;
    resolvedPath: string;
    message?: string;
  } | null>(null);

  useEffect(() => {
    const handlePathError = (e: Event) => {
      const customEvent = e as CustomEvent<{
        path?: string;
        resolvedPath?: string;
        message?: string;
      }>;
      if (customEvent.detail?.path) {
        setLastPathError({
          path: customEvent.detail.path,
          resolvedPath: customEvent.detail.resolvedPath || customEvent.detail.path,
          message: customEvent.detail.message,
        });
      }
    };
    window.addEventListener('sambavault-path-error', handlePathError);
    return () => window.removeEventListener('sambavault-path-error', handlePathError);
  }, []);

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
    scanErrors.forEach((path) => onSyncSamba?.(path));
    setCopyToast(`Triggered sync for ${scanErrors.length} errors.`);
    setTimeout(() => setCopyToast(null), 2000);
  };

  const handleClearResolved = async () => {
    const saved = localStorage.getItem('samba_vault_last_scan_errors');
    if (!saved) return;
    const errors: string[] = JSON.parse(saved);

    const stillFailing: string[] = [];
    for (const errPath of errors) {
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

  const handleCleanNodePath = (_targetNodeId: string) => {
    const updateNodes = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes.map((node) => {
        sanitizationTracker.recordTransform(node.path, {
          nodeName: node.name,
          nodeType: node.type,
          source: 'Manual Fix',
        });
        const newPath = cleanPathValue(node.path);
        const newName = node.type === 'file' ? sanitizeFilename(node.name) : sanitizeSambaPath(node.name);
        return {
          ...node,
          name: newName,
          path: newPath,
          children: node.children ? updateNodes(node.children) : undefined,
        };
      });
    };
    setSambaTree((prev) => updateNodes(prev));
    if (selectedNode) {
      setSelectedNode(updateNodes([selectedNode])[0]);
    }
  };

  const handleGlobalSanitize = () => {
    const sanitizeNodesRecursive = (nodes: SambaShareNode[]): SambaShareNode[] => {
      return nodes.map((node) => {
        sanitizationTracker.recordTransform(node.path, {
          nodeName: node.name,
          nodeType: node.type,
          source: 'Global Sanitizer',
        });
        const cleanedPath = (node.path || '')
          .replace(/\\/g, '/')
          .replace(/\/+/g, '/')
          .replace(/^\/+/, '')
          .replace(/^Volumes\/[^\/]+\//, '');
        const newPath = cleanPathValue(cleanedPath);
        const newName = node.type === 'file' ? sanitizeFilename(node.name) : sanitizeSambaPath(node.name);
        return {
          ...node,
          name: newName,
          path: newPath,
          children: node.children ? sanitizeNodesRecursive(node.children) : undefined,
        };
      });
    };

    setSambaTree((prev) => sanitizeNodesRecursive(prev));
    if (selectedNode) {
      setSelectedNode(sanitizeNodesRecursive([selectedNode])[0]);
    }

    logger.success(
      'Global Path Sanitizer successfully bulk-scanned and repaired formatting errors across entire Samba tree.',
      'Scanner'
    );
    setCopyToast('Global Path Sanitizer: All paths successfully bulk-sanitized & repaired!');
    setTimeout(() => setCopyToast(null), 3500);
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
      .catch((err) => {
        console.warn('[SambaExplorer] Failed checking /api/health:', err);
      });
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
        setSanitizeToast(
          `Global Path Sanitizer: Fixed ${data.fixedCount} paths successfully across SQLite and vault state!`
        );
        setTimeout(() => setSanitizeToast(null), 6000);
        onRefreshSamba();
      } else {
        setSanitizeToast(`Sanitization failed: ${data.message || 'Unknown error'}`);
        setTimeout(() => setSanitizeToast(null), 4000);
      }
    } catch (e: unknown) {
      console.error('Error running global path sanitizer:', e);
      const msg = e instanceof Error ? e.message : 'Network error';
      setSanitizeToast(`Error: ${msg}`);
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
        if (onSyncSamba) onSyncSamba();
      } else {
        setCopyToast(data.error || data.message || 'Sample library generator is currently disabled.');
        setTimeout(() => setCopyToast(null), 4500);
      }
    } catch (e: unknown) {
      console.error('Failed to generate large library:', e);
      const msg = e instanceof Error ? e.message : 'Network error';
      setCopyToast(`Failed to populate sample library: ${msg}`);
      setTimeout(() => setCopyToast(null), 4500);
    } finally {
      setIsGeneratingLibrary(false);
    }
  };

  const [renamingNode, setRenamingNode] = useState<SambaShareNode | null>(null);
  const [renameInputVal, setRenameInputVal] = useState('');
  const [isRenameModalOpen, setIsRenameModalOpen] = useState(false);
  const [isRenameSubmitting, setIsRenameSubmitting] = useState(false);
  const [renameFeedback, setRenameFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleOpenQuickRename = (node: SambaShareNode) => {
    setRenamingNode(node);
    setRenameInputVal(node.name);
    setRenameFeedback(null);
    setIsRenameModalOpen(true);
    closeContextMenu();
  };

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
      const updateNodeInTree = (items: SambaShareNode[]): SambaShareNode[] => {
        return items.map((item) => {
          if (item.id === renamingNode.id) {
            return {
              ...item,
              name: cleanName,
              path: updatedNewPath,
              matchedMedia: item.matchedMedia
                ? {
                    ...item.matchedMedia,
                    title: data.newTitle || item.matchedMedia.title,
                    matchedFilename: cleanName,
                  }
                : undefined,
            };
          }
          if (item.children) {
            return { ...item, children: updateNodeInTree(item.children) };
          }
          return item;
        });
      };

      setSambaTree((prev) => updateNodeInTree(prev));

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
    } catch (err: unknown) {
      console.error('Quick rename error:', err);
      setRenameFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error occurred while renaming file on Samba share',
      });
      setIsRenameSubmitting(false);
    }
  };

  return {
    lastPathError,
    setLastPathError,
    scanErrors,
    handleCopyScanErrorPath,
    handleResolveAll,
    handleClearResolved,
    handleCleanNodePath,
    handleGlobalSanitize,
    isGeneratingLibrary,
    sampleLibraryGeneratorEnabled,
    isGenerateLibraryConfirmOpen,
    setIsGenerateLibraryConfirmOpen,
    isSanitizingPaths,
    sanitizeToast,
    handleGlobalSanitizePaths,
    handleGenerateLargeSampleLibrary,
    renamingNode,
    renameInputVal,
    setRenameInputVal,
    isRenameModalOpen,
    setIsRenameModalOpen,
    isRenameSubmitting,
    renameFeedback,
    handleOpenQuickRename,
    handleExecuteQuickRename,
  };
}
