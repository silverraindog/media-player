import { startTransition, useCallback, useState } from 'react';
import {
  LastScanSummary,
  MediaMetadata,
  MediaScanExtensionConfig,
  SambaConfig,
  SambaShareNode,
  SyncLog,
  SyncProgressState,
} from '../types';
import { extractAllMediaFromSambaTreeAsync } from '../utils/mediaExtractor';
import { normalizeFranchiseHierarchy } from '../utils/franchiseHierarchy';
import { logger } from '../utils/loggerService';
import { createRafLatest } from '../utils/rafBatcher';
import { performFastScan, scanSambaVolume } from '../utils/tauriBridge';
import { mediaScannerWorkerPool } from '../workers/mediaScannerWorkerPool';
import { INITIAL_SYNC_PROGRESS, readStorageJson } from '../utils/appSyncHelpers';
import {
  computeScanDiffReport,
  extractScanItemPaths,
  loadPreviousScanSnapshot,
  saveScanSnapshot,
} from '../utils/scanDiffReport';

export interface UseSambaScanArgs {
  sambaConfig: SambaConfig;
  sambaConfigRef: React.MutableRefObject<SambaConfig>;
  mediaExtensionConfigRef: React.MutableRefObject<MediaScanExtensionConfig>;
  scanDepthLimitRef: React.MutableRefObject<number>;
  isSyncingRef: React.MutableRefObject<boolean>;
  setSambaTree: React.Dispatch<React.SetStateAction<SambaShareNode[]>>;
  upsertMediaItems: (incoming: MediaMetadata[]) => void;
  appendSyncLog: (entry: Omit<SyncLog, 'id' | 'timestamp'>) => void;
  showToast: (msg: string) => void;
}

export function useSambaScan(args: UseSambaScanArgs) {
  const {
    sambaConfig,
    sambaConfigRef,
    mediaExtensionConfigRef,
    scanDepthLimitRef,
    isSyncingRef,
    setSambaTree,
    upsertMediaItems,
    appendSyncLog,
    showToast,
  } = args;

  const [isConnected, setIsConnected] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionDetails, setConnectionDetails] = useState<Record<string, unknown> | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isQuickSyncing, setIsQuickSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<SyncProgressState>(INITIAL_SYNC_PROGRESS);
  const [lastScanSummary, setLastScanSummary] = useState<LastScanSummary | null>(() =>
    readStorageJson<LastScanSummary | null>('samba_vault_last_scan_summary', null)
  );

  const handleTestSambaConnection = useCallback(
    async (overrideConfig?: SambaConfig) => {
      const cfg = overrideConfig || sambaConfig;
      setIsTestingConnection(true);
      try {
        const res = await fetch('/api/samba/test-connection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cfg),
        });
        const data = await res.json().catch(() => ({ success: false }));
        setConnectionDetails(data);
        setIsConnected(Boolean(data.success));
        showToast(data.success ? 'Samba / Host connection verified.' : 'Samba connection offline.');
        return data;
      } catch (err) {
        console.warn('[App] Samba connection test failed:', err);
        setIsConnected(false);
        return { success: false };
      } finally {
        setIsTestingConnection(false);
      }
    },
    [sambaConfig, showToast]
  );

  const handleScanSambaVolume = useCallback(
    async (customPath?: string, customDepthLimit?: number) => {
      if (isSyncingRef.current) return;
      const currentSambaConfig = sambaConfigRef.current;
      const currentMediaExtensionConfig = mediaExtensionConfigRef.current;
      const currentScanDepthLimit = scanDepthLimitRef.current;
      setIsSyncing(true);
      const effectiveDepth =
        typeof customDepthLimit === 'number' && customDepthLimit > 0
          ? customDepthLimit
          : currentScanDepthLimit || currentSambaConfig.depthLimit || 30;
      const rootTarget =
        customPath ||
        currentSambaConfig.hostPath ||
        currentSambaConfig.mountPath ||
        currentSambaConfig.baseMountPath ||
        '/Volumes/media';

      setSyncProgress({
        isActive: true,
        phase: 'scanning',
        currentStep: 1,
        totalSteps: 3,
        currentPath: rootTarget,
        processedCount: 0,
        totalCount: 100,
        phaseDescription: `Scanning ${rootTarget} (max depth ${effectiveDepth})...`,
      });

      const scanProgressRaf = createRafLatest<{ scannedCount: number; currentFile: string }>(
        ({ scannedCount, currentFile }) => {
          setSyncProgress((prev) => ({
            ...prev,
            phase: 'scanning',
            currentPath: currentFile || rootTarget,
            processedCount: Math.min(55, Math.max(5, scannedCount)),
            totalCount: Math.max(100, scannedCount),
            phaseDescription: currentFile
              ? `OSWalk scanning (${scannedCount} items): ${currentFile}`
              : `OSWalk scanning (${scannedCount} items)...`,
          }));
        },
        100
      );

      const workerProgressRaf = createRafLatest<{
        activeWorkers: number;
        processedNodes: number;
        totalNodes: number;
        discoveredCount: number;
        completedChunks: number;
        totalChunks: number;
      }>((poolProgress) => {
        const pct =
          poolProgress.totalChunks > 0
            ? 70 + Math.round((poolProgress.completedChunks / poolProgress.totalChunks) * 28)
            : 95;
        setSyncProgress((prev) => ({
          ...prev,
          phase: 'indexing',
          currentStep: 2,
          processedCount: pct,
          totalCount: 100,
          phaseDescription: `Worker pool (${poolProgress.activeWorkers} threads): ${poolProgress.processedNodes}/${poolProgress.totalNodes} nodes · ${poolProgress.discoveredCount} items`,
        }));
      }, 100);

      try {
        const startedAt = Date.now();
        let scanResult = await performFastScan(
          rootTarget,
          (scannedCount, currentFile) => {
            scanProgressRaf.schedule({ scannedCount, currentFile: currentFile || '' });
          },
          180000,
          false,
          effectiveDepth
        );
        scanProgressRaf.flushNow();

        if (!scanResult?.success) {
          scanResult = await scanSambaVolume(
            currentSambaConfig.share || 'media',
            rootTarget,
            180000,
            false,
            effectiveDepth
          );
        }

        const rawItems = Array.isArray(scanResult?.items) ? scanResult.items : [];
        const scanErrors = Array.isArray(scanResult?.errors)
          ? scanResult.errors
          : scanResult?.error
          ? [scanResult.error]
          : [];
        try {
          localStorage.setItem('samba_vault_last_scan_errors', JSON.stringify(scanErrors));
        } catch (err) {
          console.warn('[App] Failed storing last scan errors in localStorage:', err);
        }

        const baseMount = (
          currentSambaConfig.hostPath ||
          currentSambaConfig.mountPath ||
          currentSambaConfig.baseMountPath ||
          `/Volumes/${currentSambaConfig.share || 'media'}`
        ).replace(/\/+$/, '');
        let effectivePrefix = customPath ? baseMount : (scanResult.mountPath || rootTarget).replace(/\/+$/, '');
        if (rawItems.length > 0) {
          const sampleRel = (rawItems[0].rel_path || '').replace(/\\/g, '/').replace(/^\/+/, '');
          const firstSeg = sampleRel.split('/')[0];
          if (firstSeg && effectivePrefix.toLowerCase().endsWith(`/${firstSeg.toLowerCase()}`)) {
            effectivePrefix = effectivePrefix.slice(0, effectivePrefix.length - firstSeg.length - 1);
          }
        }

        const { roots, fileCount, folderCount } = await mediaScannerWorkerPool.buildTreeFromItemsWithWorker(
          rawItems,
          effectivePrefix
        );

        const normalizedTree = normalizeFranchiseHierarchy(roots);
        if (!customPath || normalizedTree.length > 0) {
          startTransition(() => {
            setSambaTree(normalizedTree);
          });
        }

        setSyncProgress((prev) => ({
          ...prev,
          phase: 'indexing',
          currentStep: 2,
          processedCount: 70,
          totalCount: 100,
          phaseDescription: 'Indexing discovered media & collections...',
        }));

        await new Promise<void>((resolve) => setTimeout(resolve, 0));

        const extracted = await extractAllMediaFromSambaTreeAsync(
          normalizedTree,
          currentMediaExtensionConfig,
          30,
          (poolProgress) => {
            workerProgressRaf.schedule(poolProgress);
          }
        );
        workerProgressRaf.flushNow();

        if (extracted.length > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          startTransition(() => {
            upsertMediaItems(extracted);
          });
        }

        const durationSec = Math.max(0.1, Number(((Date.now() - startedAt) / 1000).toFixed(2)));
        const maxDepthReached = scanResult.diagnostics?.maxDepthReached ?? 0;
        const resolvedScanPath = scanResult.mountPath || rootTarget;
        const scannedPaths = extractScanItemPaths(rawItems);
        const previousSnapshot = customPath ? null : loadPreviousScanSnapshot(resolvedScanPath);
        const diffReport = computeScanDiffReport(previousSnapshot, scannedPaths);
        if (!customPath && scannedPaths.length > 0) {
          saveScanSnapshot(resolvedScanPath, scannedPaths);
        }

        const nextSummary: LastScanSummary = {
          timestamp: new Date().toISOString(),
          totalFilesScanned: fileCount,
          totalFoldersScanned: folderCount,
          processingTimeSeconds: durationSec,
          scanPath: resolvedScanPath,
          scanMode: customPath ? 'Folder Sync' : 'Full Deep Sync',
          depthLimit: effectiveDepth,
          maxDepthReached,
          itemsPerSecond: durationSec > 0 ? Math.round(rawItems.length / durationSec) : rawItems.length,
          bottlenecks: scanErrors,
          status: scanErrors.length > 0 && rawItems.length === 0 ? 'error' : scanErrors.length > 0 ? 'warning' : 'optimal',
          mediaExtractedCount: extracted.length,
          diffReport,
        };
        setLastScanSummary(nextSummary);
        try {
          localStorage.setItem('samba_vault_last_scan_summary', JSON.stringify(nextSummary));
        } catch (storageErr) {
          console.warn('[useSambaScan] Failed persisting last scan summary:', storageErr);
        }

        appendSyncLog({
          type: scanErrors.length > 0 && rawItems.length === 0 ? 'error' : 'connected',
          title: 'Samba Volume Scan Completed',
          details:
            rawItems.length > 0
              ? `Scanned ${rootTarget} (${fileCount} files, +${diffReport.addedCount}/-${diffReport.removedCount} delta, max depth ${maxDepthReached}) and extracted ${extracted.length} media item(s).`
              : scanErrors[0] || `No items found at ${rootTarget}.`,
          status: scanErrors.length > 0 && rawItems.length === 0 ? 'warning' : 'success',
        });
        showToast(
          rawItems.length > 0
            ? `Scan complete: ${fileCount} files (+${diffReport.addedCount}/-${diffReport.removedCount}), ${extracted.length} media indexed.`
            : scanErrors[0] || 'Scan finished with 0 items found.'
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error(`Scan failed: ${msg}`, 'Scanner');
        showToast(`Samba volume scan failed: ${msg || 'Unknown error'}`);
      } finally {
        scanProgressRaf.cancel();
        workerProgressRaf.cancel();
        setIsSyncing(false);
        setSyncProgress(INITIAL_SYNC_PROGRESS);
      }
    },
    [upsertMediaItems, appendSyncLog, showToast]
  );

  const handleQuickSync = useCallback(async () => {
    if (isQuickSyncing) return;
    setIsQuickSyncing(true);
    try {
      await handleScanSambaVolume();
    } finally {
      setIsQuickSyncing(false);
    }
  }, [isQuickSyncing, handleScanSambaVolume]);

  return {
    isConnected,
    setIsConnected,
    isTestingConnection,
    connectionDetails,
    isSyncing,
    isQuickSyncing,
    syncProgress,
    lastScanSummary,
    setLastScanSummary,
    handleTestSambaConnection,
    handleScanSambaVolume,
    handleQuickSync,
  };
}
