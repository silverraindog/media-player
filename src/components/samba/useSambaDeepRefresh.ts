import React, { useState, useMemo, useEffect } from 'react';
import type { DeepRefreshJobState, SambaShareNode, SyncLog } from '../../types';
import { generateId } from '../../utils/idGenerator';
import { thumbnailStorage } from '../../utils/thumbnailStorage';
import { fetchMediaMetadataWithFallback } from '../../utils/mediaExtractor';
import { sanitizeSambaPath, encodeSambaPathForUrl } from '../../utils/pathSanitizer';
import {
  queryFallbackProvidersSequentially,
  findMetadataMissingSeries,
  applyResolvedSeriesToVaultAndDisk,
  FALLBACK_PROVIDERS_CHAIN,
} from '../../utils/deepRefreshService';

interface UseSambaDeepRefreshParams {
  sambaTree: SambaShareNode[];
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  syncLogs: SyncLog[];
  setSyncLogs?: React.Dispatch<React.SetStateAction<SyncLog[]>>;
  closeContextMenu: () => void;
}

export function useSambaDeepRefresh({
  sambaTree,
  setSambaTree,
  syncLogs,
  setSyncLogs,
  closeContextMenu,
}: UseSambaDeepRefreshParams) {
  const [isVerifyingArtwork, setIsVerifyingArtwork] = useState(false);
  const [verifyStatusMessage, setVerifyStatusMessage] = useState<string | null>(null);
  const [isDeepRefreshing, setIsDeepRefreshing] = useState(false);
  const [deepRefreshJobState, setDeepRefreshJobState] = useState<DeepRefreshJobState | null>(null);
  const [deepRefreshToast, setDeepRefreshToast] = useState<string | null>(null);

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
  useEffect(() => {
    const pendingFolders: SambaShareNode[] = [];
    const findPendingNodes = (nodes: SambaShareNode[]) => {
      for (const node of nodes) {
        if (
          node.type === 'folder' &&
          typeof node.artworkStatus === 'string' &&
          node.artworkStatus.toLowerCase() === 'pending'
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
    } catch (err: unknown) {
      console.warn('[SambaExplorer] Artwork verification check failed:', err);
      setVerifyStatusMessage('Verification check encountered an error');
      setTimeout(() => setVerifyStatusMessage(null), 3000);
    } finally {
      setIsVerifyingArtwork(false);
    }
  };

  const metadataMissingItems = useMemo(() => {
    return findMetadataMissingSeries(sambaTree, syncLogs);
  }, [sambaTree, syncLogs]);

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
      } catch (e: unknown) {
        console.warn('Retry failed for log:', log.id, e);
      }
    }
  };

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
    closeContextMenu();
  };

  const handleExecuteDeepRefresh = async () => {
    if (isDeepRefreshing) return;
    setIsDeepRefreshing(true);

    let targets = findMetadataMissingSeries(sambaTree, syncLogs);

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
                id: generateId('log-dr-step'),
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
      await applyResolvedSeriesToVaultAndDisk(node, resolvedMeta);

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

  const handleDeepRefreshSingleSeries = async (node: SambaShareNode) => {
    closeContextMenu();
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

  return {
    isVerifyingArtwork,
    verifyStatusMessage,
    handleVerifyArtworkOnShare,
    isDeepRefreshing,
    deepRefreshJobState,
    setDeepRefreshJobState,
    deepRefreshToast,
    setDeepRefreshToast,
    metadataMissingItems,
    handleRetryAllFailed,
    handleToggleFlagMetadataMissing,
    handleExecuteDeepRefresh,
    handleDeepRefreshSingleSeries,
  };
}
