import { recordScanBatchDiscovered } from '../scanPathDebugger';
import { isTauriEnvironment } from './coreBridge';
import {
  ScannedShareItem,
  ScanVolumeResult,
  logDirectoryTraversalDiagnostics,
  normalizePathRelativeToShareRoot,
  normalizeScannedRelativePath,
  resolveLocalMountPath,
} from './sambaPathDiagnostics';

export {
  type ScannedShareItem,
  type DirectoryDepthStats,
  type ScanDepthDiagnosticReport,
  type ScanVolumeResult,
  normalizeScannedRelativePath,
  logDirectoryTraversalDiagnostics,
  normalizePathRelativeToShareRoot,
  resolveLocalMountPath,
} from './sambaPathDiagnostics';

interface RawTauriScanItem {
  name?: string;
  path?: string;
  rel_path?: string;
  relPath?: string;
  is_dir?: boolean;
  isDir?: boolean;
  size?: number;
  sizeBytes?: number;
  size_str?: string;
  sizeStr?: string;
}

interface RawTauriScanResponse {
  success?: boolean;
  mount_path?: string;
  mountPath?: string;
  total_scanned?: number;
  totalScanned?: number;
  error?: string | null;
  items?: RawTauriScanItem[];
}

interface ScanProgressPayload {
  scanned_count?: number;
  scannedCount?: number;
  current_file?: string;
  currentFile?: string;
  items?: RawTauriScanItem[];
}

interface TauriGlobalCarrier {
  __TAURI__?: {
    invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    core?: {
      invoke?: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  };
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function mapRawScanItem(it: RawTauriScanItem): ScannedShareItem {
  const rawRel = it.rel_path ?? it.relPath ?? '';
  const normalizedRel = normalizeScannedRelativePath(rawRel);
  const isDir = Boolean(it.is_dir ?? it.isDir);
  const sizeBytes = it.size ?? it.sizeBytes ?? 0;
  return {
    name: it.name || normalizedRel.split('/').pop() || normalizedRel,
    path: it.path,
    rel_path: normalizedRel,
    is_dir: isDir,
    size_str: it.size_str ?? it.sizeStr ?? `${Math.round(sizeBytes / (1024 * 1024))} MB`,
  };
}

export const performFastScan = async (
  rootPath: string,
  onProgress?: (scannedCount: number, currentFile: string) => void,
  timeoutMs = 180000,
  safeScan = false,
  max_depth?: number
): Promise<ScanVolumeResult> => {
  const startTime = performance.now();
  const effectiveMaxDepth = typeof max_depth === 'number' && max_depth > 0 ? max_depth : safeScan ? 20 : 60;
  const resolvedTarget = resolveLocalMountPath(rootPath);

  console.log(
    `[recursive_limit] performFastScan initialized: target="${rootPath}" (resolved: "${resolvedTarget}"), max_depth=${effectiveMaxDepth}, safeScan=${safeScan}, timeoutMs=${timeoutMs}`
  );

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const { listen } = await import('@tauri-apps/api/event');

      let unlistenFn: (() => void) | null = null;
      let latestScannedCount = 0;
      let scanError: string | undefined;
      const streamedItems = new Map<string, ScannedShareItem>();

      if (onProgress) {
        let lastProgressEmitAt = 0;
        unlistenFn = await listen<ScanProgressPayload>('scan-progress', (event) => {
          if (event && event.payload) {
            const count = event.payload.scanned_count ?? event.payload.scannedCount ?? 0;
            latestScannedCount = Math.max(latestScannedCount, count);
            const file = event.payload.current_file ?? event.payload.currentFile ?? '';
            const eventItems = event.payload.items ?? [];
            for (const item of eventItems) {
              const relPath = normalizeScannedRelativePath(item.rel_path ?? item.relPath ?? '');
              if (!relPath) continue;
              const size = item.size ?? item.sizeBytes ?? 0;
              streamedItems.set(relPath, {
                name: item.name || relPath.split('/').pop() || relPath,
                path: item.path,
                rel_path: relPath,
                is_dir: Boolean(item.is_dir ?? item.isDir),
                size_str: item.size_str ?? item.sizeStr ?? `${Math.round(size / (1024 * 1024))} MB`,
              });
            }
            const now = performance.now();
            if (now - lastProgressEmitAt >= 120) {
              lastProgressEmitAt = now;
              onProgress(count, file);
            }
          }
        });
      }

      const invokePromise = invoke<RawTauriScanItem[] | RawTauriScanResponse>('perform_fast_scan', {
        rootPath: resolvedTarget,
        root_path: resolvedTarget,
        safeScan,
        safe_scan: safeScan,
        maxDepth: effectiveMaxDepth,
        max_depth: effectiveMaxDepth,
      });
      let timeoutId: number | undefined;
      const timeoutPromise = new Promise<never>((_, reject) =>
        timeoutId = window.setTimeout(() => reject(new Error(`Native scan timed out after ${timeoutMs}ms`)), timeoutMs)
      );

      let result: RawTauriScanItem[] | RawTauriScanResponse | null = null;
      try {
        result = await Promise.race([invokePromise, timeoutPromise]);
      } catch (timeoutErr: unknown) {
        const elapsed = Math.round(performance.now() - startTime);
        console.warn(`[SambaVault Rust Scanner] Scan timed out or failed after ${elapsed}ms:`, timeoutErr);
        scanError = getErrorMessage(timeoutErr);
        if (streamedItems.size === 0) {
          console.warn(
            `[recursive_limit] Native scan interrupted at elapsed ${elapsed}ms with no streamed items. Check for backend timeout or unmounted SMB socket.`
          );
          throw timeoutErr;
        }
        console.warn(
          `[recursive_limit] Returning ${streamedItems.size} streamed items from the incomplete native scan.`
        );
      } finally {
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);
        try {
          unlistenFn?.();
        } catch (e) {
          console.warn('[sambaScannerBridge] Failed unlistening Tauri scan-progress listener:', e);
        }
      }

      const durationMs = Math.round(performance.now() - startTime);
      const resultItems = Array.isArray(result) ? result : result?.items || [];
      const sourceItems: Array<RawTauriScanItem | ScannedShareItem> =
        resultItems.length > 0 ? resultItems : Array.from(streamedItems.values());
      const items = sourceItems.map(mapRawScanItem);

      recordScanBatchDiscovered(
        items.map((it) => ({
          source: 'performFastScan',
          rawPath: it.path || `${rootPath}/${it.rel_path}`,
          resolvedAbsolutePath: `${resolvedTarget}/${it.rel_path}`,
          sanitizedRelativePath: it.rel_path,
          isDir: it.is_dir,
          sizeStr: it.size_str,
        }))
      );

      console.log(
        `[recursive_limit] performFastScan completed in ${durationMs}ms: retrieved ${items.length} items with max_depth=${effectiveMaxDepth}.`
      );

      const diagnostics = logDirectoryTraversalDiagnostics(
        'performFastScan:NativeTauri',
        resolvedTarget,
        items,
        durationMs,
        { safeScan, timeoutMs }
      );

      return {
        success: true,
        mountPath: resolvedTarget,
        items,
        totalScanned: Math.max(items.length, latestScannedCount),
        error: scanError,
        errors: scanError ? [scanError] : [],
        diagnostics,
      };
    } catch (e: unknown) {
      console.warn('[SambaVault Rust Scanner] Tauri invoke perform_fast_scan returned error:', e);
      return {
        success: false,
        mountPath: resolvedTarget,
        items: [],
        totalScanned: 0,
        error: getErrorMessage(e),
      };
    }
  }

  try {
    const response = await fetch('/api/samba/scan-volume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sharePath: resolvedTarget,
        mountPath: resolvedTarget,
        safeScan,
        max_depth: effectiveMaxDepth,
        maxDepth: effectiveMaxDepth,
      }),
    });
    if (response.ok) {
      const data = (await response.json()) as {
        success?: boolean;
        items?: ScannedShareItem[];
        errors?: string[];
        totalScanned?: number;
      };
      if (data.success && data.items) {
        const durationMs = Math.round(performance.now() - startTime);
        const normalizedItems: ScannedShareItem[] = data.items.map((it) => ({
          ...it,
          rel_path: normalizePathRelativeToShareRoot(it.rel_path, rootPath),
        }));

        if (data.errors && data.errors.length > 0) {
          console.group('⚠️ [performFastScan] Traversal Warnings & Permission Failures');
          data.errors.forEach((errStr) => {
            console.warn(`[Directory Skipped / Blocked] ${errStr}`);
          });
          console.groupEnd();
        }

        if (onProgress && normalizedItems.length > 0) {
          let lastFileRel = '';
          let fileCount = 0;
          for (let idx = 0; idx < normalizedItems.length; idx++) {
            if (!normalizedItems[idx].is_dir) {
              fileCount++;
              lastFileRel = normalizedItems[idx].rel_path || '';
            }
          }
          onProgress(fileCount || normalizedItems.length, lastFileRel);
        }

        const diagnostics = logDirectoryTraversalDiagnostics(
          'performFastScan:BrowserFallback',
          rootPath,
          normalizedItems,
          durationMs,
          { safeScan, timeoutMs }
        );

        return {
          success: true,
          mountPath: rootPath,
          items: normalizedItems,
          totalScanned: data.totalScanned || normalizedItems.length,
          diagnostics,
          errors: data.errors || [],
        };
      }
    }
  } catch (e: unknown) {
    console.warn('[performFastScan Fallback] API error:', e);
  }

  return {
    success: false,
    mountPath: rootPath,
    items: [],
    totalScanned: 0,
    error: 'Preview mode API fallback failed.',
  };
};

export const scanSambaVolume = async (
  shareName: string,
  customPath?: string,
  timeoutMs = 180000,
  safeScan = false,
  max_depth?: number
): Promise<ScanVolumeResult> => {
  const startTime = performance.now();
  const mountLocation = (customPath || '').trim();
  if (!mountLocation) {
    throw new Error('Samba scan path or mount path is not configured. Please specify a valid local host path or mount directory.');
  }
  const effectiveMaxDepth = typeof max_depth === 'number' && max_depth > 0 ? max_depth : safeScan ? 20 : 60;
  const resolvedMount = resolveLocalMountPath(mountLocation, shareName);

  console.log(
    `[recursive_limit] scanSambaVolume initialized: target="${mountLocation}" (resolved: "${resolvedMount}"), max_depth=${effectiveMaxDepth}, safeScan=${safeScan}, timeoutMs=${timeoutMs}`
  );

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');

      const invokePromise = invoke<RawTauriScanResponse>('scan_samba_volume', {
        shareName,
        share_name: shareName,
        customPath: resolvedMount,
        custom_path: resolvedMount,
        safeScan,
        safe_scan: safeScan,
        maxDepth: effectiveMaxDepth,
        max_depth: effectiveMaxDepth,
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`scan_samba_volume timed out after ${timeoutMs}ms`)), timeoutMs)
      );

      const result = await Promise.race([invokePromise, timeoutPromise]);
      const durationMs = Math.round(performance.now() - startTime);

      const items = (result?.items || []).map(mapRawScanItem);

      recordScanBatchDiscovered(
        items.map((it) => ({
          source: 'scanSambaVolume',
          rawPath: it.path || `${mountLocation}/${it.rel_path}`,
          resolvedAbsolutePath: `${resolvedMount}/${it.rel_path}`,
          sanitizedRelativePath: it.rel_path,
          isDir: it.is_dir,
          sizeStr: it.size_str,
        }))
      );

      const diagnostics = logDirectoryTraversalDiagnostics(
        'scanSambaVolume:NativeTauri',
        resolvedMount,
        items,
        durationMs,
        { safeScan, timeoutMs }
      );

      return {
        success: Boolean(result?.success ?? items.length > 0),
        mountPath: result?.mount_path ?? result?.mountPath ?? resolvedMount,
        items,
        totalScanned: result?.total_scanned ?? result?.totalScanned ?? items.length,
        error: result?.error || null,
        diagnostics,
      };
    } catch (e: unknown) {
      console.warn('[SambaVault Scanner] Tauri invoke scan_samba_volume failed:', e);
      return {
        success: false,
        mountPath: resolvedMount,
        items: [],
        totalScanned: 0,
        error: getErrorMessage(e),
      };
    }
  }

  try {
    const response = await fetch('/api/samba/scan-volume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sharePath: resolvedMount,
        mountPath: resolvedMount,
        safeScan,
        max_depth: effectiveMaxDepth,
        maxDepth: effectiveMaxDepth,
      }),
    });
    if (response.ok) {
      const data = (await response.json()) as {
        success?: boolean;
        items?: ScannedShareItem[];
        totalScanned?: number;
      };
      if (data.success && data.items) {
        const durationMs = Math.round(performance.now() - startTime);

        const diagnostics = logDirectoryTraversalDiagnostics(
          'scanSambaVolume:BrowserFallback',
          resolvedMount,
          data.items,
          durationMs,
          { safeScan, timeoutMs }
        );

        recordScanBatchDiscovered(
          data.items.map((it) => ({
            source: 'serverApiScanVolume',
            rawPath: it.path || `${mountLocation}/${it.rel_path}`,
            resolvedAbsolutePath: `${resolvedMount}/${it.rel_path}`,
            sanitizedRelativePath: normalizeScannedRelativePath(it.rel_path),
            isDir: Boolean(it.is_dir),
            sizeStr: it.size_str,
          }))
        );

        return {
          success: true,
          mountPath: resolvedMount,
          items: data.items,
          totalScanned: data.totalScanned || data.items.length,
          diagnostics,
        };
      }
    }
  } catch (e: unknown) {
    console.warn('[scanSambaVolume Fallback] API error:', e);
  }

  throw new Error(`Unable to scan Samba path at "${mountLocation}": Path does not exist, is unmounted, or unreadable.`);
};

export const findEpisodeMediaFile = async (
  directoryPath: string,
  season: number,
  episode: number
): Promise<string | null> => {
  if (!isTauriEnvironment() || !directoryPath) return null;

  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    return await invoke<string | null>('find_episode_media_file', {
      path: directoryPath,
      season,
      episode,
    });
  } catch (error) {
    console.warn('[findEpisodeMediaFile] Tauri episode search failed:', error);
    return null;
  }
};

export const checkLocalFileAvailability = async (
  targetPath: string
): Promise<'pending' | 'downloading' | 'cached' | 'error'> => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath) return 'pending';

  const stateKey = `samba_download_state_${cleanPath}`;
  const storedState = localStorage.getItem(stateKey);

  if (storedState === 'cached' || storedState === 'error' || storedState === 'downloading') {
    return storedState;
  }

  return 'pending';
};

export const setLocalDownloadState = (
  targetPath: string,
  state: 'pending' | 'downloading' | 'cached' | 'error'
): void => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath || typeof localStorage === 'undefined') return;

  const stateKey = `samba_download_state_${cleanPath}`;
  localStorage.setItem(stateKey, state);
};

export const triggerFileDownload = async (
  targetPath: string,
  fileName: string
): Promise<'cached' | 'error'> => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath) return 'error';

  if (isTauriEnvironment()) {
    try {
      const tauriWin = window as unknown as TauriGlobalCarrier;
      const invoke = tauriWin.__TAURI__?.core?.invoke || tauriWin.__TAURI__?.invoke;
      if (typeof invoke === 'function') {
        setLocalDownloadState(cleanPath, 'downloading');
        await invoke('download_file_to_cache', { path: cleanPath, fileName });
        setLocalDownloadState(cleanPath, 'cached');
        return 'cached';
      }
    } catch (err) {
      console.error(`[TauriBridge] File download failed for "${fileName}":`, err);
      setLocalDownloadState(cleanPath, 'error');
      return 'error';
    }
  }

  console.warn(`[TauriBridge] Local cache download unavailable outside the desktop app for "${fileName}" (${cleanPath}).`);
  setLocalDownloadState(cleanPath, 'error');
  return 'error';
};
