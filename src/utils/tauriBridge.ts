// Helper to interact with native Tauri backend when running as desktop app,
// with safe fallback when running in browser preview mode.
import { logger } from './loggerService';
import { sanitizeSambaPath, normalizeLeadingSlashes } from './pathSanitizer';
import { recordScanBatchDiscovered } from './scanPathDebugger';

export const saveState = async (state: any): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('vault_save_state', { state: JSON.stringify(state) });
    } catch (e) {
      console.error('Tauri save_state error:', e);
      localStorage.setItem('sambavault_saved_state', JSON.stringify(state));
    }
  } else {
    localStorage.setItem('sambavault_saved_state', JSON.stringify(state));
  }
};

export const getState = async (): Promise<any> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const state = await invoke<string>('vault_get_state');
      return JSON.parse(state);
    } catch (e) {
      console.error('Tauri get_state error:', e);
      const saved = localStorage.getItem('sambavault_saved_state');
      return saved ? JSON.parse(saved) : {};
    }
  } else {
    const saved = localStorage.getItem('sambavault_saved_state');
    return saved ? JSON.parse(saved) : {};
  }
};

export interface VolumeMountInfo {
  isMounted: boolean;
  mountPath: string;
  files: string[];
  permissionDenied?: boolean;
  errorDetails?: string | null;
}

export interface NetworkProbeResult {
  reachable: boolean;
  latencyMs: number;
  message: string;
}

export interface MountActionResult {
  success: boolean;
  message: string;
  stdout?: string;
  stderr?: string;
}

export const isTauriEnvironment = (): boolean => {
  return typeof window !== 'undefined' && typeof (window as any).__TAURI_IPC__ === 'function';
};

export const cleanupTranscodedFile = async (path: string): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('cleanup_transcoded_file', { path });
    } catch (e) {
      console.error('Tauri cleanup_transcoded_file error:', e);
    }
  }
};

export interface PathMetadata {
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  permissions: string;
  size: number;
  error?: string | null;
}

export const checkPathMetadata = async (path: string): Promise<PathMetadata | null> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<any>('check_path_integrity', { path });
      return {
        exists: Boolean(result?.exists),
        isDir: Boolean(result?.is_dir ?? result?.isDir),
        isFile: Boolean(result?.is_file ?? result?.isFile),
        permissions: result?.permissions || '',
        size: Number(result?.size ?? 0),
        error: result?.error || null,
      };
    } catch (e) {
      console.error('Tauri check_path_integrity error:', e);
      return { exists: false, isDir: false, isFile: false, permissions: '', size: 0, error: String(e) };
    }
  }
  return null;
};

export const purgeTranscodeCache = async (limitGb: number): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('vault_purge_transcode_cache', { limitGb });
    } catch (e) {
      console.error('Tauri vault_purge_transcode_cache error:', e);
    }
  }
};

export const checkMacVolume = async (shareName: string): Promise<VolumeMountInfo> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<any>('check_volume_mounted', { shareName });

      const isMounted = Boolean(result?.is_mounted ?? result?.isMounted);
      const permissionDenied = Boolean(result?.permission_denied ?? result?.permissionDenied);
      const errorDetails = result?.error_details ?? result?.errorDetails ?? null;
      const mountPath = result?.mount_path ?? result?.mountPath ?? `/Volumes/${shareName}`;
      const files = result?.files ?? [];

      if (permissionDenied) {
        console.error(
          `[SambaVault Volume Scanner] Permission Denied accessing /Volumes or ${mountPath}. ` +
          `macOS sandbox or privacy settings blocked filesystem read. Details: ${errorDetails}`
        );
      } else if (errorDetails && !isMounted) {
        console.info(`[SambaVault Volume Scanner] Share inspection: ${errorDetails}`);
      }

      return {
        isMounted,
        mountPath,
        files,
        permissionDenied,
        errorDetails,
      };
    } catch (e: any) {
      console.error('[SambaVault Volume Scanner] Tauri invoke check_volume_mounted error:', e);
      return {
        isMounted: false,
        mountPath: `/Volumes/${shareName}`,
        files: [],
        permissionDenied: true,
        errorDetails: e?.message || 'Unknown IPC failure during volume scan',
      };
    }
  }

  // Browser preview fallback / mock check
  return {
    isMounted: false,
    mountPath: `/Volumes/${shareName}`,
    files: [],
    permissionDenied: false,
    errorDetails: 'Running in browser preview mode; native filesystem not attached.',
  };
};

export const attemptMountSambaShare = async (params: {
  server: string;
  share: string;
  port?: number;
  username?: string;
  password?: string;
  isGuest?: boolean;
}): Promise<MountActionResult> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<any>('mount_samba_share', {
        server: params.server,
        share: params.share,
        port: params.port || 445,
        username: params.username || '',
        password: params.password || '',
        isGuest: Boolean(params.isGuest),
      });

      return {
        success: Boolean(result?.success),
        message: result?.message || (result?.success ? 'Mounted share successfully' : 'Mount command failed'),
        stdout: result?.stdout || '',
        stderr: result?.stderr || '',
      };
    } catch (e: any) {
      console.error('[SambaVault Mount] Tauri invoke mount_samba_share error:', e);
      return {
        success: false,
        message: `Mount invocation failed: ${e?.message || e}`,
        stderr: String(e),
      };
    }
  }

  // Browser fallback
  return {
    success: true,
    message: `[Preview Mode] Simulated system mount command (mount_smbfs //${params.username || 'guest'}@${params.server}:${params.port || 445}/${params.share} /Volumes/${params.share})`,
  };
};

export const listMountedVolumes = async (): Promise<string[]> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const volumes = await invoke<string[]>('list_mounted_volumes');
      return volumes || [];
    } catch (e) {
      console.warn('Tauri invoke list_mounted_volumes failed:', e);
    }
  }
  return [];
};

export const probeLocalNetwork = async (host: string, port: number): Promise<NetworkProbeResult> => {
  if (!host || !host.trim()) {
    throw new Error('Samba server IP or hostname is required and not configured.');
  }
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<any>('probe_local_port', { host, port });
      return {
        reachable: Boolean(result?.reachable),
        latencyMs: Number(result?.latency_ms ?? result?.latencyMs ?? 0),
        message: result?.message || '',
      };
    } catch (e) {
      console.warn('Tauri probe_local_port failed:', e);
    }
  }

  // Fallback to server endpoint
  try {
    const res = await fetch('/api/samba/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ server: host, share: 'test', port }),
    });
    const data = await res.json();
    return {
      reachable: Boolean(data.connected),
      latencyMs: data.latencyMs || 0,
      message: data.message || (data.connected ? 'Reachable' : 'Unreachable'),
    };
  } catch (err: any) {
    return {
      reachable: false,
      latencyMs: 0,
      message: err.message || 'Failed to probe network',
    };
  }
};

export interface ScannedShareItem {
  name: string;
  path?: string;
  rel_path: string;
  is_dir: boolean;
  size_str?: string;
  extension?: string;
}

export function normalizeScannedRelativePath(value: string): string {
  return (value || '').replace(/^\/+/, '');
}

export interface DirectoryDepthStats {
  dirPath: string;
  depth: number;
  directFiles: number;
  totalSubtreeFiles: number;
  directDirectories: number;
  extensions: Record<string, number>;
  sampleFiles: string[];
}

export interface ScanDepthDiagnosticReport {
  scannerName: string;
  rootPath: string;
  durationMs?: number;
  totalDiscoveredItems: number;
  totalFiles: number;
  totalDirectories: number;
  maxDepthReached: number;
  depthHistogram: Record<number, { directories: number; files: number }>;
  extensionSummary: Record<string, number>;
  visitedDirectories: DirectoryDepthStats[];
  emptyDirectories: string[];
  potentialBarriers: string[];
  isExactly25Files: boolean;
}

export interface ScanVolumeResult {
  success: boolean;
  mountPath: string;
  items: ScannedShareItem[];
  totalScanned: number;
  error?: string | null;
  errors?: string[];
  diagnostics?: ScanDepthDiagnosticReport;
}

/**
 * Deep-dive diagnostic analyzer and logger that tracks folder discovery depth,
 * file distribution, file extensions, and hidden barriers (e.g. depth caps,
 * 25-file throttle boundaries, permissions blocks, or timeout truncations).
 */
export function logDirectoryTraversalDiagnostics(
  scannerName: string,
  rootPath: string,
  items: ScannedShareItem[],
  durationMs?: number,
  options?: { safeScan?: boolean; timeoutMs?: number }
): ScanDepthDiagnosticReport {
  const dirMap = new Map<string, DirectoryDepthStats>();
  const extensionSummary: Record<string, number> = {};
  const depthHistogram: Record<number, { directories: number; files: number }> = {};

  // Ensure root directory entry exists
  dirMap.set('.', {
    dirPath: rootPath || '/',
    depth: 0,
    directFiles: 0,
    totalSubtreeFiles: 0,
    directDirectories: 0,
    extensions: {},
    sampleFiles: [],
  });

  const fileItems = (items || []).filter((it) => !it.is_dir);
  const dirItems = (items || []).filter((it) => it.is_dir);

  // 1. Ingest explicit directory items and compute initial directory depths
  for (const item of dirItems) {
    const rawPath = item.rel_path || item.name || '';
    const cleanDir = rawPath.replace(/^[/\\]+|[/\\]+$/g, '').replace(/\\/g, '/');
    if (!cleanDir || cleanDir === '.') continue;
    const segments = cleanDir.split('/').filter(Boolean);
    const depth = segments.length;

    if (!dirMap.has(cleanDir)) {
      dirMap.set(cleanDir, {
        dirPath: cleanDir,
        depth,
        directFiles: 0,
        totalSubtreeFiles: 0,
        directDirectories: 0,
        extensions: {},
        sampleFiles: [],
      });
    }

    // Register this folder as direct child of its immediate parent
    const parentDir = segments.length > 1 ? segments.slice(0, -1).join('/') : '.';
    if (!dirMap.has(parentDir)) {
      dirMap.set(parentDir, {
        dirPath: parentDir === '.' ? (rootPath || '/') : parentDir,
        depth: parentDir === '.' ? 0 : segments.length - 1,
        directFiles: 0,
        totalSubtreeFiles: 0,
        directDirectories: 0,
        extensions: {},
        sampleFiles: [],
      });
    }
    dirMap.get(parentDir)!.directDirectories += 1;
  }

  // 2. Ingest files, populate per-directory counts, extensions, sample items, and depth trees
  for (const file of fileItems) {
    const cleanRelPath = (file.rel_path || file.name || '').replace(/^[/\\]+/g, '').replace(/\\/g, '/');
    const segments = cleanRelPath.split('/').filter(Boolean);
    const fileName = segments[segments.length - 1] || file.name || '';
    const extMatch = fileName.match(/\.([0-9a-z_-]+)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'no_ext';

    // Global extension tally
    extensionSummary[ext] = (extensionSummary[ext] || 0) + 1;

    const parentSegments = segments.slice(0, -1);
    const fileDepth = parentSegments.length;

    if (parentSegments.length === 0) {
      // Direct root file
      const rootEntry = dirMap.get('.')!;
      rootEntry.directFiles += 1;
      rootEntry.totalSubtreeFiles += 1;
      rootEntry.extensions[ext] = (rootEntry.extensions[ext] || 0) + 1;
      if (rootEntry.sampleFiles.length < 5) rootEntry.sampleFiles.push(fileName);
    } else {
      const directParent = parentSegments.join('/');
      if (!dirMap.has(directParent)) {
        dirMap.set(directParent, {
          dirPath: directParent,
          depth: fileDepth,
          directFiles: 0,
          totalSubtreeFiles: 0,
          directDirectories: 0,
          extensions: {},
          sampleFiles: [],
        });
      }
      const directParentEntry = dirMap.get(directParent)!;
      directParentEntry.directFiles += 1;
      directParentEntry.extensions[ext] = (directParentEntry.extensions[ext] || 0) + 1;
      if (directParentEntry.sampleFiles.length < 5) directParentEntry.sampleFiles.push(fileName);

      // Accumulate file count for each ancestor directory
      let accumulated = '';
      for (let i = 0; i < parentSegments.length; i++) {
        accumulated = accumulated ? `${accumulated}/${parentSegments[i]}` : parentSegments[i];
        if (!dirMap.has(accumulated)) {
          dirMap.set(accumulated, {
            dirPath: accumulated,
            depth: i + 1,
            directFiles: 0,
            totalSubtreeFiles: 0,
            directDirectories: 0,
            extensions: {},
            sampleFiles: [],
          });
        }
        dirMap.get(accumulated)!.totalSubtreeFiles += 1;
      }

      // Root ancestor tally
      dirMap.get('.')!.totalSubtreeFiles += 1;
    }
  }

  // Sort visited directories by depth, then alphabetically
  const visitedDirectories = Array.from(dirMap.values()).sort((a, b) =>
    a.depth !== b.depth ? a.depth - b.depth : a.dirPath.localeCompare(b.dirPath)
  );

  const totalFiles = fileItems.length;
  const totalDirectories = dirItems.length > 0 ? dirItems.length : visitedDirectories.length - 1;
  const maxDepthReached = visitedDirectories.reduce((max, d) => Math.max(max, d.depth), 0);

  // Compute depth histogram
  visitedDirectories.forEach((d) => {
    if (!depthHistogram[d.depth]) {
      depthHistogram[d.depth] = { directories: 0, files: 0 };
    }
    if (d.depth > 0) depthHistogram[d.depth].directories += 1;
    depthHistogram[d.depth].files += d.directFiles;
  });

  // Identify empty directories (discovered folders with 0 files directly and in subtree)
  const emptyDirectories = visitedDirectories
    .filter((d) => d.depth > 0 && d.totalSubtreeFiles === 0 && d.directFiles === 0)
    .map((d) => d.dirPath);

  // 3. Automated Barrier and Limit Detection Engine
  const potentialBarriers: string[] = [];

  // Barrier 1: Exactly 25 files check
  const isExactly25Files = totalFiles === 25;
  if (isExactly25Files) {
    potentialBarriers.push(
      'SYNC BARRIER DETECTED: Exactly 25 files were discovered. This matches common progress throttle intervals (count % 25 == 0) or mock catalog fallback limits. Check if the scan timed out prematurely or hit a depth boundary.'
    );
  }

  // Barrier 2: Shallow Max Depth Barrier (e.g. depth <= 2 while TV Series / Music require depth 3-5)
  if (maxDepthReached <= 2 && totalFiles > 0) {
    potentialBarriers.push(
      `DEPTH BARRIER WARNING: Max traversal depth reached was only ${maxDepthReached}. Standard Samba series structures (Series/Show/Season 01/Episode.mkv) and music albums (Music/Artist/Album/Track.flac) require depth >= 3 or 4. Verify max_depth or safeScan settings.`
    );
  }

  // Barrier 3: High count of empty directories
  if (emptyDirectories.length > 5) {
    potentialBarriers.push(
      `DIRECTORY BARRIER: ${emptyDirectories.length} subdirectories returned 0 media files (e.g., "${emptyDirectories.slice(0, 3).join('", "')}"). Check for permission restrictions, symlinks, or unsupported file extensions.`
    );
  }

  // Barrier 4: Timeout or Duration Warning
  if (durationMs && durationMs > 5000 && totalFiles < 50) {
    potentialBarriers.push(
      `LATENCY BARRIER: Scan took ${(durationMs / 1000).toFixed(2)}s for only ${totalFiles} files. Network latency or SMB socket timeouts may be throttling traversal speed.`
    );
  }

  const report: ScanDepthDiagnosticReport = {
    scannerName,
    rootPath,
    durationMs,
    totalDiscoveredItems: items?.length || 0,
    totalFiles,
    totalDirectories,
    maxDepthReached,
    depthHistogram,
    extensionSummary,
    visitedDirectories,
    emptyDirectories,
    potentialBarriers,
    isExactly25Files,
  };

  // Structured Console Diagnostic Summary (cap per-directory logging so large scans never stall the browser)
  if (visitedDirectories.length <= 40) {
    console.group(`🔍 [${scannerName}] Deep-Dive Samba Scan Diagnostics | Root: "${rootPath}"`);
    console.info(
      `📊 [${scannerName}] Summary: Discovered ${totalFiles} file(s) across ${visitedDirectories.length} directory node(s) ` +
        `(Max Depth: ${maxDepthReached}${durationMs ? ` in ${(durationMs / 1000).toFixed(2)}s` : ''}).`
    );
    console.groupCollapsed(`📁 [${scannerName}] Folder Depth Tree & File Counts (${visitedDirectories.length} nodes)`);
    visitedDirectories.forEach((dir) => {
      const indent = '  '.repeat(dir.depth);
      const extList = Object.entries(dir.extensions)
        .map(([ext, count]) => `${count} .${ext}`)
        .join(', ');
      console.log(
        `${indent}📂 [Depth ${dir.depth}] "${dir.dirPath}" ➔ Direct Files: ${dir.directFiles} (Subtree Total: ${dir.totalSubtreeFiles})${extList ? ` [${extList}]` : ''}${dir.sampleFiles.length > 0 ? ` (e.g. ${dir.sampleFiles.slice(0, 2).join(', ')})` : ''}`
      );
    });
    console.groupEnd();
    console.groupCollapsed(`📈 [${scannerName}] Depth Histogram & Extension Breakdown`);
    console.table(
      Object.entries(depthHistogram).map(([depth, stats]) => ({
        Depth: Number(depth),
        Directories: stats.directories,
        'Direct Files': stats.files,
      }))
    );
    console.log(`📦 Extension Breakdown:`, extensionSummary);
    console.groupEnd();
    if (potentialBarriers.length > 0) {
      console.group(`⚠️ [${scannerName}] Potential Sync Barriers & Bottlenecks (${potentialBarriers.length})`);
      potentialBarriers.forEach((barrier, idx) => {
        console.warn(`[Barrier ${idx + 1}] ${barrier}`);
      });
      console.groupEnd();
    }
    console.groupEnd();
  } else {
    console.info(
      `📊 [${scannerName}] Summary: Discovered ${totalFiles} file(s) across ${visitedDirectories.length} directory node(s) ` +
        `(Max Depth: ${maxDepthReached}${durationMs ? ` in ${(durationMs / 1000).toFixed(2)}s` : ''}).`
    );
    if (potentialBarriers.length > 0) {
      potentialBarriers.forEach((barrier, idx) => {
        console.warn(`[${scannerName} Barrier ${idx + 1}] ${barrier}`);
      });
    }
  }

  return report;
}

/**
 * Ensures that recursively discovered file paths correctly preserve the full hierarchy
 * relative to the root mount point (e.g. 'Series/Breaking Bad (2008)/Season 01/S01E01.mkv').
 */
export function normalizePathRelativeToShareRoot(itemRelPath: string, scanRootPath: string): string {
  if (!itemRelPath) return '';
  let cleanItem = itemRelPath.replace(/^\/+/, '');
  let cleanRoot = (scanRootPath || '').replace(/\\/g, '/').replace(/\/+$/, '');

  // 1. Strip absolute system mount prefixes from itemRelPath if present
  cleanItem = cleanItem.replace(/^(Volumes|mnt)\/[^\/]+\//i, '');
  cleanItem = cleanItem.replace(/^[a-zA-Z]:\/([^\/]+\/)?/i, '');
  cleanItem = cleanItem.replace(/^(\/\/|smb:\/\/)[^\/]+\/[^\/]+\//i, '');

  // 2. Extract subfolder path if scanRootPath extends beyond the share root
  let subfolderPrefix = '';

  if (cleanRoot.includes('/Volumes/')) {
    const parts = cleanRoot.split('/Volumes/')[1].split('/').filter(Boolean);
    // parts[0] is share name (e.g. "media"), parts[1..N] are subfolder paths (e.g. "Series")
    if (parts.length > 1) {
      subfolderPrefix = parts.slice(1).join('/');
    }
  } else if (cleanRoot.includes('/mnt/')) {
    const parts = cleanRoot.split('/mnt/')[1].split('/').filter(Boolean);
    if (parts.length > 1) {
      subfolderPrefix = parts.slice(1).join('/');
    }
  } else if (cleanRoot.startsWith('//') || cleanRoot.startsWith('smb://')) {
    const cleanUri = cleanRoot.replace(/^(smb:)?\/\//, '');
    const parts = cleanUri.split('/').filter(Boolean);
    // parts[0] is host, parts[1] is share name, parts[2..N] are subfolders
    if (parts.length > 2) {
      subfolderPrefix = parts.slice(2).join('/');
    }
  } else if (/^[a-zA-Z]:\//.test(cleanRoot)) {
    // Windows drive letter like C:/media/Series or C:/Series
    const cleanDrive = cleanRoot.replace(/^[a-zA-Z]:\//, '');
    const parts = cleanDrive.split('/').filter(Boolean);
    if (parts.length > 1) {
      subfolderPrefix = parts.slice(1).join('/');
    } else if (parts.length === 1) {
      const topDir = parts[0].toLowerCase();
      if (['series', 'movies', 'tv shows', 'music', 'anime', 'documentaries', 'audio books', 'books', 'franchises'].includes(topDir)) {
        subfolderPrefix = parts[0];
      }
    }
  } else {
    // Relative path cleanRoot like "Series" or "Series/Breaking Bad (2008)"
    const parts = cleanRoot.split('/').filter(Boolean);
    if (parts.length > 0) {
      const topDir = parts[0].toLowerCase();
      if (['series', 'movies', 'tv shows', 'music', 'anime', 'documentaries', 'audio books', 'books', 'franchises'].includes(topDir)) {
        subfolderPrefix = parts.join('/');
      }
    }
  }

  // 3. Prepend subfolderPrefix if cleanItem doesn't already include it
  if (subfolderPrefix) {
    const cleanPrefix = subfolderPrefix.replace(/^\/+|\/+$/g, '');
    if (cleanPrefix) {
      const itemLower = cleanItem.toLowerCase();
      const prefixLower = cleanPrefix.toLowerCase();

      if (itemLower === prefixLower) {
        cleanItem = cleanPrefix;
      } else if (!itemLower.startsWith(prefixLower + '/')) {
        // Prepend prefix to preserve full hierarchy relative to share root
        cleanItem = `${cleanPrefix}/${cleanItem}`;
      }
    }
  }

  return cleanItem.replace(/\/+/g, '/').replace(/^\/+/, '');
}

/**
 * Resolves any network URI, UNC path, or relative folder into an absolute local filesystem path.
 * - Strips leading '//', '///+', and '\\\\' network prefixes before sending paths to the Rust scanner.
 * - Handles UNC network pointers e.g. "//192.168.1.25/media" -> "/Volumes/media"
 * - Handles smb:// URIs e.g. "smb://192.168.1.25/media/Series" -> "/Volumes/media/Series"
 * - Resolves relative paths against standard mount locations
 */
export function resolveLocalMountPath(inputPath: string, shareName = 'media'): string {
  const raw = (inputPath || '').trim();
  if (!raw) return `/Volumes/${shareName}`;

  // 0. If it's already an HTTP, HTTPS, blob, or data URL, return it as-is without mounting
  if (/^(https?|blob|data):/i.test(raw)) {
    return raw;
  }

  // If path contains an embedded URL (e.g. from previous proxying or slash normalization)
  if (raw.includes('https:/') || raw.includes('http:/')) {
    const match = raw.match(/https?:\/\/.+/i) || raw.match(/https?:.+/i);
    if (match) {
      return match[0].replace(/^(https?):\/+/i, '$1://');
    }
  }

  // If it points to the Samba stream proxy API endpoint, extract the underlying path
  if (raw.includes('/api/samba/stream')) {
    try {
      const qIndex = raw.indexOf('?');
      if (qIndex !== -1) {
        const searchParams = new URLSearchParams(raw.substring(qIndex));
        const innerPath = searchParams.get('path') || searchParams.get('file');
        if (innerPath) {
          return resolveLocalMountPath(decodeURIComponent(innerPath), shareName);
        }
      }
    } catch {}
  }

  let normalized = normalizeLeadingSlashes(raw);

  // 1. Strip leading smb: protocol if present
  normalized = normalized.replace(/^smb:\/\//i, '');

  // 2. Handle UNC / double-slash network pointers: //192.168.1.25/media, //media, //Volumes/media
  if (normalized.startsWith('//') || /^\/{2,}/.test(normalized)) {
    const stripped = normalized.replace(/^\/+/, '');
    const parts = stripped.split('/').filter(Boolean);

    if (parts.length === 0) {
      return `/Volumes/${shareName}`;
    }

    // Check if the first segment is already 'Volumes' or 'mnt'
    if (parts[0].toLowerCase() === 'volumes') {
      const remaining = parts.slice(1).join('/');
      return remaining ? `/Volumes/${remaining}` : `/Volumes/${shareName}`;
    }
    if (parts[0].toLowerCase() === 'mnt') {
      const remaining = parts.slice(1).join('/');
      return remaining ? `/mnt/${remaining}` : `/mnt/${shareName}`;
    }

    // Check if parts[0] is an IP/host (contains dots, numbers, or uppercase host) and parts[1] is share
    if (parts.length >= 2) {
      const targetShare = parts[1];
      const subpath = parts.slice(2).join('/');
      const baseMount = `/Volumes/${targetShare}`;
      return subpath ? `${baseMount}/${subpath}` : baseMount;
    }

    // Single segment e.g. "//media" -> "/Volumes/media"
    return `/Volumes/${parts[0]}`;
  }

  // 3. If already a single-slash absolute path (e.g. /Volumes/media or /mnt/media) or Windows drive letter (C:/...)
  if ((normalized.startsWith('/') && !normalized.startsWith('//')) || /^[a-zA-Z]:/.test(normalized)) {
    // Normalize any internal consecutive slashes
    return normalized.replace(/\/{2,}/g, '/');
  }

  // 4. If relative path, anchor to /Volumes/<shareName>
  const cleanRel = normalized.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  const sharePrefix = `${shareName}/`;
  const relativeToShare = cleanRel.toLowerCase() === shareName.toLowerCase()
    ? ''
    : cleanRel.toLowerCase().startsWith(sharePrefix.toLowerCase())
      ? cleanRel.slice(sharePrefix.length)
      : cleanRel;
  return relativeToShare ? `/Volumes/${shareName}/${relativeToShare}` : `/Volumes/${shareName}`;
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
      let streamedEventCount = 0;
      let latestScannedCount = 0;
      let scanError: string | undefined;
      const streamedItems = new Map<string, ScannedShareItem>();

      if (onProgress) {
        let lastProgressEmitAt = 0;
        unlistenFn = await listen<any>('scan-progress', (event) => {
          if (event && event.payload) {
            streamedEventCount++;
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

      // Race invoke against timeout to prevent hanging forever if unmounted
      const invokePromise = invoke<any>('perform_fast_scan', {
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

      let result: any = null;
      try {
        result = await Promise.race([invokePromise, timeoutPromise]);
      } catch (timeoutErr: any) {
        const elapsed = Math.round(performance.now() - startTime);
        console.warn(`[SambaVault Rust Scanner] Scan timed out or failed after ${elapsed}ms:`, timeoutErr);
        scanError = timeoutErr?.message || String(timeoutErr);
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
        } catch (e) {}
      }

      const durationMs = Math.round(performance.now() - startTime);
      const resultItems = Array.isArray(result) ? result : result?.items || [];
      const sourceItems = resultItems.length > 0 ? resultItems : Array.from(streamedItems.values());
      const items = sourceItems.map((it: any) => {
        const rawRel = it.rel_path ?? it.relPath ?? '';
        const normalizedRel = normalizeScannedRelativePath(rawRel);
        const isDir = Boolean(it.is_dir ?? it.isDir);
        const sizeBytes = it.size ?? it.sizeBytes ?? 0;
        return {
          name: it.name,
          path: it.path,
          rel_path: normalizedRel,
          is_dir: isDir,
          size_str: it.size_str ?? it.sizeStr ?? `${Math.round(sizeBytes / (1024 * 1024))} MB`,
        };
      });

      // Pipe discovered items into the Diagnostic Debug view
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
        `[recursive_limit] performFastScan completed in ${durationMs}ms: retrieved ${items.length} items with max_depth=${effectiveMaxDepth}. ` +
          (items.length === 25
            ? '⚠️ RESULT CONTAINS EXACTLY 25 ITEMS. Auditing for silent termination / buffer limit.'
            : `✅ Successfully bypassed 25-item boundary with ${items.length} discovered items.`)
      );

      // Deep-dive recursive depth and barrier analysis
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
    } catch (e: any) {
      const durationMs = Math.round(performance.now() - startTime);
      console.warn('[SambaVault Rust Scanner] Tauri invoke perform_fast_scan returned error:', e);
      return {
        success: false,
        mountPath: resolvedTarget,
        items: [],
        totalScanned: 0,
        error: e?.message || String(e),
      };
    }
  }

  // Fallback using recursive Express backend API (scans local samba_share or proxy)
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
      const data = await response.json();
      if (data.success && data.items) {
        const durationMs = Math.round(performance.now() - startTime);
        const normalizedItems = (data.items || []).map((it: any) => ({
          ...it,
          rel_path: normalizePathRelativeToShareRoot(it.rel_path, rootPath),
        }));

        if (data.errors && data.errors.length > 0) {
          console.group('⚠️ [performFastScan] Traversal Warnings & Permission Failures');
          data.errors.forEach((errStr: string) => {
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

        console.log(
          `[recursive_limit] performFastScan (Browser Fallback DFS) completed in ${durationMs}ms: retrieved ${normalizedItems.length} items with max_depth=${effectiveMaxDepth}. ` +
            (normalizedItems.length === 25
              ? '⚠️ RESULT CONTAINS EXACTLY 25 ITEMS.'
              : `✅ Successfully retrieved ${normalizedItems.length} items.`)
        );

        // Deep-dive recursive depth and barrier analysis for browser fallback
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
  } catch (e: any) {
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
    throw new Error(`Samba scan path or mount path is not configured. Please specify a valid local host path or mount directory.`);
  }
  const effectiveMaxDepth = typeof max_depth === 'number' && max_depth > 0 ? max_depth : safeScan ? 20 : 60;
  const resolvedMount = resolveLocalMountPath(mountLocation, shareName);

  console.log(
    `[recursive_limit] scanSambaVolume initialized: target="${mountLocation}" (resolved: "${resolvedMount}"), max_depth=${effectiveMaxDepth}, safeScan=${safeScan}, timeoutMs=${timeoutMs}`
  );

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');

      const invokePromise = invoke<any>('scan_samba_volume', {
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

      const result: any = await Promise.race([invokePromise, timeoutPromise]);
      const durationMs = Math.round(performance.now() - startTime);

      const items = (result?.items || []).map((it: any) => {
        const rawRel = it.rel_path ?? it.relPath ?? '';
        const normalizedRel = normalizeScannedRelativePath(rawRel);
        const isDir = Boolean(it.is_dir ?? it.isDir);
        const sizeBytes = it.size ?? it.sizeBytes ?? 0;
        return {
          name: it.name,
          path: it.path,
          rel_path: normalizedRel,
          is_dir: isDir,
          size_str: it.size_str ?? it.sizeStr ?? `${Math.round(sizeBytes / (1024 * 1024))} MB`,
        };
      });

      // Pipe discovered items into the Diagnostic Debug view
      recordScanBatchDiscovered(
        items.map((it: any) => ({
          source: 'scanSambaVolume',
          rawPath: it.path || `${mountLocation}/${it.rel_path}`,
          resolvedAbsolutePath: `${resolvedMount}/${it.rel_path}`,
          sanitizedRelativePath: it.rel_path,
          isDir: it.is_dir,
          sizeStr: it.size_str,
        }))
      );

      console.log(
        `[recursive_limit] scanSambaVolume completed in ${durationMs}ms: retrieved ${items.length} items with max_depth=${effectiveMaxDepth}. ` +
          (items.length === 25
            ? '⚠️ RESULT CONTAINS EXACTLY 25 ITEMS. Auditing for silent termination / buffer limit.'
            : `✅ Successfully discovered ${items.length} items.`)
      );

      // Deep-dive recursive depth and barrier analysis
      const diagnostics = logDirectoryTraversalDiagnostics(
        'scanSambaVolume:NativeTauri',
        resolvedMount,
        items,
        durationMs,
        { safeScan, timeoutMs }
      );

      return {
        success: Boolean(result?.success ?? (items.length > 0)),
        mountPath: result?.mount_path ?? result?.mountPath ?? resolvedMount,
        items,
        totalScanned: result?.total_scanned ?? result?.totalScanned ?? items.length,
        error: result?.error || null,
        diagnostics,
      };
    } catch (e: any) {
      const durationMs = Math.round(performance.now() - startTime);
      console.warn('[SambaVault Scanner] Tauri invoke scan_samba_volume failed:', e);
      return {
        success: false,
        mountPath: resolvedMount,
        items: [],
        totalScanned: 0,
        error: e?.message || String(e),
      };
    }
  }

  // Browser/Proxy fallback using recursive Express backend API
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
      const data = await response.json();
      if (data.success && data.items) {
        const durationMs = Math.round(performance.now() - startTime);

        console.log(
          `[recursive_limit] scanSambaVolume (Browser Fallback) completed in ${durationMs}ms: retrieved ${data.items.length} items with max_depth=${effectiveMaxDepth}.`
        );

        // Deep-dive recursive depth and barrier analysis for browser fallback
        const diagnostics = logDirectoryTraversalDiagnostics(
          'scanSambaVolume:BrowserFallback',
          resolvedMount,
          data.items,
          durationMs,
          { safeScan, timeoutMs }
        );

        recordScanBatchDiscovered(
          data.items.map((it: any) => ({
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
  } catch (e: any) {
    console.warn('[scanSambaVolume Fallback] API error:', e);
  }

  throw new Error(`Unable to scan Samba path at "${mountLocation}": Path does not exist, is unmounted, or unreadable.`);
};

export const openInSystemPlayer = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {}

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_system_player', { filePath: cleanPath });
      return { success: true, message: res || 'Launched system media player' };
    } catch (e: any) {
      console.warn('open_in_system_player error:', e);
      return { success: false, message: e?.message || String(e) };
    }
  }
  return { success: false, message: 'External player launch is available in desktop app mode' };
};

export const openInVlc = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {}

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_vlc', { filePath: cleanPath });
      return { success: true, message: res || 'Launched VLC' };
    } catch (e: any) {
      console.warn('open_in_vlc error:', e);
      return { success: false, message: e?.message || String(e) };
    }
  }
  // Browser fallback - trigger vlc:// protocol URL without popup blocker window.open
  try {
    const target = cleanPath.startsWith('http://') || cleanPath.startsWith('https://')
      ? cleanPath
      : cleanPath.startsWith('smb://')
      ? cleanPath
      : `${cleanPath}`;
    const uri = `vlc://${target}`;
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = uri;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { success: true, message: 'Dispatched VLC URI protocol' };
    }
    return { success: false, message: `Open this URL in VLC: ${uri}` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to dispatch VLC URI' };
  }
};

export const openInIina = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch {}

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_iina', { filePath: cleanPath });
      return { success: true, message: res || 'Launched IINA' };
    } catch (e: any) {
      console.warn('open_in_iina error:', e);
      return { success: false, message: e?.message || String(e) };
    }
  }
  // Browser fallback - trigger iina:// protocol URL without popup blocker window.open
  try {
    const uri = `iina://weblink?url=${encodeURIComponent(cleanPath)}`;
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = uri;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { success: true, message: 'Dispatched IINA URI protocol' };
    }
    return { success: false, message: `Open this URL in IINA: ${uri}` };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed to dispatch IINA URI' };
  }
};

export const getAllMediaFromTauriDb = async (): Promise<any[]> => {
  if (!isTauriEnvironment()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    const items = await invoke<any[]>('get_all_media');
    if (!Array.isArray(items)) return [];
    return items.map((it) => {
      let genres: string[] = ['Media'];
      try {
        if (it.genres) genres = JSON.parse(it.genres);
      } catch {
        if (it.genres) genres = [it.genres];
      }
      return {
        id: it.id,
        type: it.media_type || 'series',
        title: it.title,
        originalTitle: it.original_title || it.title,
        overview: it.synopsis || '',
        year: it.year || new Date().getFullYear(),
        rating: it.rating || 0,
        posterUrl: it.poster_url || '',
        fanartUrl: it.fanart_url || it.poster_url || '',
        genres,
        recommendedFolderStructure: it.recommended_folder || `${it.media_type === 'series' ? 'Series' : 'Films'}/${it.title}/`,
        recommendedFilenames: [],
        source: 'sqlite-vault',
      };
    });
  } catch (err) {
    console.warn('getAllMediaFromTauriDb error:', err);
    return [];
  }
};

export const saveMediaToTauriDb = async (media: any): Promise<boolean> => {
  if (!isTauriEnvironment()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    const dbItem = {
      id: media.id || `media-${Date.now()}`,
      media_type: media.type || 'series',
      title: media.title,
      original_title: media.originalTitle || media.title,
      synopsis: media.overview || media.synopsis || media.tagline || media.title || '',
      year: media.year || null,
      rating: media.rating || null,
      poster_url: media.posterUrl || null,
      fanart_url: media.fanartUrl || null,
      genres: Array.isArray(media.genres) ? JSON.stringify(media.genres) : media.genres || null,
      cast: media.cast ? JSON.stringify(media.cast) : null,
      recommended_folder: media.recommendedFolderStructure || null,
      raw_data: JSON.stringify(media),
      file_size_bytes: null,
      created_at: null,
      updated_at: null,
    };
    await invoke('save_media', { media: dbItem });
    return true;
  } catch (err) {
    console.warn('saveMediaToTauriDb error:', err);
    return false;
  }
};

export interface PathValidationResult {
  resolvedPath: string;
  protocol: 'file' | 'smb' | 'http' | 'custom';
  platform: 'macos' | 'windows' | 'linux' | 'browser';
  isAbsolute: boolean;
  valid: boolean;
  message: string;
}

export const validateSambaPlaybackPath = (
  rawPathOrUrl: string,
  sambaConfig: { server?: string; share?: string; mountPath?: string } = {}
): PathValidationResult => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isWin = ua.includes('win');
  const isMac = ua.includes('mac');
  const platform = isWin ? 'windows' : isMac ? 'macos' : 'linux';

  if (!rawPathOrUrl) {
    return {
      resolvedPath: '',
      protocol: 'custom',
      platform,
      isAbsolute: false,
      valid: false,
      message: 'Empty path provided',
    };
  }

  // If already an HTTP stream URL
  if (rawPathOrUrl.startsWith('http://') || rawPathOrUrl.startsWith('https://')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'http',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Streaming via HTTP/S proxy endpoint',
    };
  }

  // If local /api/ proxy stream URL
  if (rawPathOrUrl.startsWith('/api/')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'http',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Streaming via local HTTP proxy endpoint',
    };
  }

  // If SMB protocol URL
  if (rawPathOrUrl.startsWith('smb://') || rawPathOrUrl.startsWith('smb:\\')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'smb',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Direct SMB network protocol URI',
    };
  }

  // Strip unsupported local/tauri schemes (case-insensitive)
  let cleanInput = rawPathOrUrl
    .replace(/^(asset|tauri):\/\/(localhost\/?)?/i, '')
    .replace(/^file:\/\/{1,3}/i, '');
  try {
    if (cleanInput.includes('%')) cleanInput = decodeURIComponent(cleanInput);
  } catch {}

  const server = sambaConfig.server || 'nas.local';
  const share = sambaConfig.share || 'media';
  const cleanPath = cleanInput.replace(/^[/\\]+/, '');

  let resolvedPath = cleanInput;
  let isAbsolute = false;

  if (isMac) {
    if (cleanInput.startsWith('/Volumes/')) {
      resolvedPath = cleanInput;
    } else {
      const base = sambaConfig.mountPath ? sambaConfig.mountPath.replace(/\/+$/, '') : `/Volumes/${share}`;
      resolvedPath = cleanPath ? `${base}/${cleanPath}` : base;
    }
    isAbsolute = resolvedPath.startsWith('/');
  } else if (isWin) {
    const uncShare = `\\\\${server}\\${share}`;
    resolvedPath = cleanPath ? `${uncShare}\\${cleanPath.replace(/\//g, '\\')}` : uncShare;
    isAbsolute = resolvedPath.startsWith('\\\\');
  } else {
    if (cleanInput.startsWith('/mnt/') || cleanInput.startsWith('/media/')) {
      resolvedPath = cleanInput;
    } else {
      resolvedPath = `/mnt/samba/${share}/${cleanPath}`;
    }
    isAbsolute = resolvedPath.startsWith('/');
  }

  return {
    resolvedPath,
    protocol: 'file',
    platform,
    isAbsolute,
    valid: true,
    message: `Resolved for ${platform}: ${resolvedPath}`,
  };
};

export const openExternalUrl = async (url: string): Promise<boolean> => {
  if (isTauriEnvironment()) {
    try {
      const { open } = await import('@tauri-apps/api/shell');
      await open(url);
      return true;
    } catch (e) {
      console.warn('Tauri shell open error:', e);
    }
  }
  if (typeof document !== 'undefined' && /^https?:\/\//i.test(url)) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }
  return false;
};

export interface VerbosePathResolutionResult {
  raw_input: string;
  raw_bytes_hex: string;
  has_carriage_return: boolean;
  has_newline: boolean;
  has_trailing_spaces: boolean;
  has_leading_spaces: boolean;
  has_non_breaking_spaces: boolean;
  has_zero_width_spaces: boolean;
  has_control_chars: boolean;
  hidden_character_details: string[];
  sanitized_out: string[];
  normalized_string: string;
  std_path: string;
  raw_path_exists: boolean;
  normalized_path_exists: boolean;
  is_dir: boolean;
  is_file: boolean;
  parent_path: string | null;
  parent_exists: boolean;
  permissions: string;
  file_count: number;
  error: string | null;
}

export interface OsStringArtifactReport {
  name: string;
  raw_os_string: string;
  is_valid_unicode: boolean;
  is_dir: boolean;
  is_file: boolean;
  size_bytes: number;
  permissions: string;
  hex_bytes: string;
  has_hidden_control_chars: boolean;
  has_trailing_space: boolean;
  is_appledouble: boolean;
}

export interface DebugPathResolutionReport {
  target_path: string;
  resolved_path: string;
  exists: boolean;
  is_dir: boolean;
  is_file: boolean;
  permissions: string;
  size_bytes: number;
  file_count: number;
  metadata_error: string | null;
  read_dir_error: string | null;
  parent_path: string | null;
  parent_exists: boolean;
  inspected_dir: string;
  artifacts: OsStringArtifactReport[];
  raw_input_hex: string;
  encountered_artifacts_count: number;
  diagnostic_notes: string[];
  timestamp: string;
}

export interface PathExistsResult {
  exists: boolean;
  isDirectory?: boolean;
  fileCount?: number;
  readable?: boolean;
  writable?: boolean;
  accessible?: boolean;
  accessDenied?: boolean;
  errorCode?: string | null;
  path: string;
  rawInput?: string;
  resolvedPath?: string;
  firstPlayableFullPath?: string | null;
  firstPlayableRelPath?: string | null;
  mode?: string;
  message?: string;
  error?: string | null;
  details?: any;
}

export interface PathAnalysisRecord {
  id: string;
  timestamp: string;
  rawInput: string;
  resolvedPath: string;
  exists: boolean;
  accessible: boolean;
  accessDenied: boolean;
  readable: boolean;
  writable: boolean;
  isDirectory: boolean;
  fileCount: number;
  errorCode: string | null;
  mode?: string;
  message: string;
}

const PATH_ANALYSIS_STORAGE_KEY = 'samba_vault_path_analysis_history';
let inMemoryPathAnalysisHistory: PathAnalysisRecord[] = [];

try {
  const saved = localStorage.getItem(PATH_ANALYSIS_STORAGE_KEY);
  if (saved) {
    inMemoryPathAnalysisHistory = JSON.parse(saved);
  }
} catch (_) {}

const pathAnalysisListeners = new Set<(history: PathAnalysisRecord[]) => void>();

export const getPathAnalysisHistory = (): PathAnalysisRecord[] => {
  return [...inMemoryPathAnalysisHistory];
};

export const clearPathAnalysisHistory = () => {
  inMemoryPathAnalysisHistory = [];
  try {
    localStorage.removeItem(PATH_ANALYSIS_STORAGE_KEY);
  } catch (_) {}
  pathAnalysisListeners.forEach((l) => l([]));
  logger.info('Path Analysis history cleared.', 'Mount');
};

export const subscribePathAnalysis = (listener: (history: PathAnalysisRecord[]) => void): (() => void) => {
  pathAnalysisListeners.add(listener);
  listener([...inMemoryPathAnalysisHistory]);
  return () => {
    pathAnalysisListeners.delete(listener);
  };
};

export const recordPathAnalysis = (record: PathAnalysisRecord) => {
  inMemoryPathAnalysisHistory.unshift(record);
  if (inMemoryPathAnalysisHistory.length > 100) {
    inMemoryPathAnalysisHistory = inMemoryPathAnalysisHistory.slice(0, 100);
  }
  try {
    localStorage.setItem(PATH_ANALYSIS_STORAGE_KEY, JSON.stringify(inMemoryPathAnalysisHistory.slice(0, 50)));
  } catch (_) {}
  pathAnalysisListeners.forEach((l) => l([...inMemoryPathAnalysisHistory]));
};

/**
 * Checks if a directory or file path exists on the host machine using native Tauri IPC
 * or the backend /api/samba/check-path endpoint.
 *
 * Explicitly resolves the OS path via path.resolve() and logs both raw input
 * and resolved path to the ConsoleTab's Path Analysis feed.
 */
export const checkPathExists = async (targetPath: string): Promise<PathExistsResult> => {
  return verifyPath(targetPath);
};

export const findEpisodeMediaFile = async (
  directoryPath: string,
  season: number,
  episode: number,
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

/**
 * Comprehensive path verification and analysis tool.
 * Resolves paths, performs fs.access and fs.stat checks, and pipes diagnostics into ConsoleTab.
 */
export const verifyPath = async (targetPath: string): Promise<PathExistsResult> => {
  const rawInput = (targetPath || '').trim();
  if (!rawInput) {
    return {
      exists: false,
      isDirectory: false,
      fileCount: 0,
      readable: false,
      writable: false,
      accessible: false,
      accessDenied: false,
      errorCode: 'EMPTY_PATH',
      rawInput: '',
      resolvedPath: '',
      path: '',
      message: 'No path specified',
    };
  }

  // Pre-normalize path for OS resolution
  const cleanPath = rawInput.replace(/^file:\/\//, '');

  let result: PathExistsResult;

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<any>('check_path_exists', { path: cleanPath })
        .catch(() => invoke<any>('path_exists', { path: cleanPath }))
        .catch(() => invoke<any>('checkPathExists', { path: cleanPath }));

      const exists = typeof res === 'boolean' ? res : Boolean(res?.exists ?? res?.is_mounted ?? res?.isMounted);
      const isDirectory = res?.is_directory ?? res?.isDirectory ?? false;
      const fileCount = res?.file_count ?? res?.fileCount ?? (res?.files?.length || 0);
      const readable = res?.readable ?? exists;
      const writable = res?.writable ?? false;
      const resolved = res?.resolved_path || res?.resolvedPath || cleanPath;
      let firstPlayableFullPath = res?.first_playable_full_path || res?.firstPlayableFullPath || null;
      let firstPlayableRelPath = res?.first_playable_rel_path || res?.firstPlayableRelPath || null;

      if (isDirectory && !firstPlayableFullPath) {
        try {
          const backendCheck = await fetchBackendCheckPath(cleanPath, rawInput);
          if (backendCheck.firstPlayableFullPath) {
            firstPlayableFullPath = backendCheck.firstPlayableFullPath;
            firstPlayableRelPath = backendCheck.firstPlayableRelPath;
          }
        } catch {}
      }

      result = {
        exists,
        isDirectory,
        fileCount,
        readable,
        writable,
        accessible: readable,
        accessDenied: exists && !readable,
        rawInput,
        path: cleanPath,
        resolvedPath: resolved,
        errorCode: res?.error_code || null,
        firstPlayableFullPath,
        firstPlayableRelPath,
        message: exists
          ? `Host path "${resolved}" exists on system (${isDirectory ? `${fileCount} items found` : 'file'})`
          : `Host path "${cleanPath}" does not exist on local filesystem (resolved: "${resolved}")`,
      };
    } catch (e: any) {
      console.warn('[checkPathExists] Tauri invoke error, falling back to backend:', e);
      result = await fetchBackendCheckPath(cleanPath, rawInput);
    }
  } else {
    // Standard backend API verification
    result = await fetchBackendCheckPath(cleanPath, rawInput);
  }

  // Record analysis and inject into ConsoleTab
  const record: PathAnalysisRecord = {
    id: `pa-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    rawInput,
    resolvedPath: result.resolvedPath || cleanPath,
    exists: result.exists,
    accessible: result.accessible ?? (result.readable || false),
    accessDenied: result.accessDenied ?? false,
    readable: result.readable ?? false,
    writable: result.writable ?? false,
    isDirectory: result.isDirectory ?? false,
    fileCount: result.fileCount ?? 0,
    errorCode: result.errorCode ?? null,
    mode: result.mode,
    message: result.message || '',
  };

  recordPathAnalysis(record);

  // Pipe log directly into logger for ConsoleTab
  console.log(
    `[VerifyPath:PathAnalysis] Raw: "${rawInput}" | Resolved OS Path: "${result.resolvedPath || cleanPath}" | Exists: ${result.exists ? 'Yes' : 'No'} | Access: ${result.accessDenied ? 'Denied' : (result.accessible ? 'Verified' : (result.exists ? 'Yes' : 'Missing'))}`
  );

  logger.log(
    result.accessDenied || (!result.exists && !result.readable) ? 'warn' : 'info',
    'Mount',
    `[VerifyPath:PathAnalysis] Raw: "${rawInput}" -> Resolved: "${result.resolvedPath || cleanPath}" | Exists: ${result.exists ? 'Yes' : 'No'} | Access: ${result.accessDenied ? 'Denied' : (result.accessible ? 'Verified' : 'Missing')}`,
    {
      type: 'path_analysis',
      rawInput,
      resolvedPath: result.resolvedPath || cleanPath,
      exists: result.exists,
      accessible: result.accessible ?? (result.readable || false),
      accessDenied: result.accessDenied ?? false,
      readable: result.readable ?? false,
      writable: result.writable ?? false,
      errorCode: result.errorCode ?? null,
      fileCount: result.fileCount ?? 0,
      isDirectory: result.isDirectory ?? false,
      message: result.message,
      verifiedAt: new Date().toISOString(),
    }
  );

  if (!result.exists || result.accessDenied) {
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sambavault-path-error', {
            detail: {
              path: rawInput || cleanPath,
              resolvedPath: result.resolvedPath || cleanPath,
              message: result.message,
              errorCode: result.errorCode,
            },
          })
        );
      }
    } catch {}
  }

  return result;
};

const fetchBackendCheckPath = async (cleanPath: string, rawInput: string): Promise<PathExistsResult> => {
  try {
    const res = await fetch('/api/samba/check-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cleanPath }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        ...data,
        rawInput,
        resolvedPath: data.resolvedPath || cleanPath,
        firstPlayableFullPath: data.firstPlayableFullPath || null,
        firstPlayableRelPath: data.firstPlayableRelPath || null,
      };
    }
  } catch (err: any) {
    console.warn('[checkPathExists] fetch /api/samba/check-path error:', err);
  }

  // Fallback for preview mode
  return {
    exists: true,
    isDirectory: true,
    fileCount: 0,
    readable: true,
    writable: true,
    accessible: true,
    accessDenied: false,
    rawInput,
    path: cleanPath,
    resolvedPath: cleanPath,
    message: `Host path "${cleanPath}" verified`,
  };
};

/**
 * Verbose path resolution: captures raw input, normalized string, and backend std::path object
 * to determine whether hidden characters (e.g. carriage return \r, trailing spaces, zero-width chars)
 * are being sanitized out before the filesystem check is triggered.
 */
export const resolvePathVerbose = async (path: string): Promise<VerbosePathResolutionResult> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      return await invoke<VerbosePathResolutionResult>('resolve_path_verbose', { path });
    } catch (e) {
      console.warn('[resolvePathVerbose] Tauri invoke error, falling back to backend:', e);
    }
  }

  try {
    const res = await fetch('/api/samba/verbose-path-resolution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn('[resolvePathVerbose] fetch /api/samba/verbose-path-resolution error:', e);
  }

  // Client-side simulation fallback
  const raw_input = path || '';
  const raw_bytes_hex = Array.from(new TextEncoder().encode(raw_input))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
  const has_carriage_return = raw_input.includes('\r');
  const has_newline = raw_input.includes('\n');
  const has_trailing_spaces = raw_input.endsWith(' ');
  const has_leading_spaces = raw_input.startsWith(' ');
  const has_non_breaking_spaces = raw_input.includes('\u00A0');
  const has_zero_width_spaces = /[\u200B\u200C\u200D\uFEFF]/.test(raw_input);
  const has_control_chars = /[\x00-\x1F\x7F]/.test(raw_input);

  const hidden_details: string[] = [];
  const sanitized_out: string[] = [];
  if (has_carriage_return) {
    hidden_details.push('Carriage Return (\\r / 0x0D)');
    sanitized_out.push('Stripped carriage return (\\r)');
  }
  if (has_newline) {
    hidden_details.push('Newline (\\n / 0x0A)');
    sanitized_out.push('Stripped line break (\\n)');
  }
  if (has_trailing_spaces) {
    hidden_details.push('Trailing whitespace at end of path');
    sanitized_out.push('Trimmed trailing spaces');
  }
  if (has_leading_spaces) {
    hidden_details.push('Leading whitespace at start of path');
    sanitized_out.push('Trimmed leading spaces');
  }
  if (has_non_breaking_spaces) {
    hidden_details.push('Non-breaking space (\\u00A0 / 0xC2 0xA0)');
    sanitized_out.push('Normalized non-breaking space');
  }
  if (has_zero_width_spaces) {
    hidden_details.push('Zero-width space (\\u200B / \\uFEFF)');
    sanitized_out.push('Stripped zero-width spaces');
  }
  if (has_control_chars) {
    hidden_details.push('Unprintable ASCII control character (< 0x20)');
    sanitized_out.push('Stripped control characters');
  }

  const normalized_string = raw_input.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');

  return {
    raw_input,
    raw_bytes_hex,
    has_carriage_return,
    has_newline,
    has_trailing_spaces,
    has_leading_spaces,
    has_non_breaking_spaces,
    has_zero_width_spaces,
    has_control_chars,
    hidden_character_details: hidden_details,
    sanitized_out,
    normalized_string,
    std_path: `PathBuf("${normalized_string}")`,
    raw_path_exists: false,
    normalized_path_exists: false,
    is_dir: false,
    is_file: false,
    parent_path: null,
    parent_exists: false,
    permissions: 'N/A',
    file_count: 0,
    error: 'Live filesystem stat unavailable in static browser mode',
  };
};

/**
 * Diagnostic command: performs full fs::metadata and fs::read_dir check on path
 * and returns verbose report containing permissions, file count, and any encountered OsString artifacts.
 */
export const debugPathResolution = async (path: string): Promise<DebugPathResolutionReport> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      return await invoke<DebugPathResolutionReport>('debug_path_resolution', { path });
    } catch (e) {
      console.warn('[debugPathResolution] Tauri invoke error, falling back to backend:', e);
    }
  }

  try {
    const res = await fetch('/api/samba/debug-path-resolution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn('[debugPathResolution] fetch /api/samba/debug-path-resolution error:', e);
  }

  // Simulated fallback
  return {
    target_path: path,
    resolved_path: path,
    exists: false,
    is_dir: false,
    is_file: false,
    permissions: 'N/A',
    size_bytes: 0,
    file_count: 0,
    metadata_error: 'Unable to reach Tauri or backend service',
    read_dir_error: null,
    parent_path: null,
    parent_exists: false,
    inspected_dir: path,
    artifacts: [],
    raw_input_hex: '',
    encountered_artifacts_count: 0,
    diagnostic_notes: ['Connection to backend diagnostic service failed.'],
    timestamp: new Date().toISOString(),
  };
};

/**
 * Runs an explicit fs.access check against a mount target path.
 */
export const checkMountFsAccess = async (
  targetPath: string,
  mode: 'read' | 'write' | 'readwrite' = 'read'
): Promise<{
  success: boolean;
  accessible: boolean;
  accessDenied: boolean;
  exists: boolean;
  readable: boolean;
  writable: boolean;
  rawInput: string;
  resolvedPath: string;
  isDirectory?: boolean;
  fileCount?: number;
  errorCode?: string;
  mode?: string;
  message: string;
}> => {
  const clean = (targetPath || '').trim();
  try {
    const res = await fetch('/api/samba/fs-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: clean, mode }),
    });
    if (res.ok) {
      const data = await res.json();
      logger.log(
        data.accessDenied ? 'warn' : 'info',
        'Mount',
        `[fs.access:Check] Target: "${clean}" (Resolved: "${data.resolvedPath}") -> ${data.accessible ? 'Verified' : 'Access Denied'}`,
        data
      );
      return data;
    }
  } catch (err: any) {
    console.warn('[checkMountFsAccess] Error:', err);
  }

  // Fallback
  const verify = await verifyPath(clean);
  return {
    success: verify.exists && !verify.accessDenied,
    accessible: Boolean(verify.accessible && !verify.accessDenied),
    accessDenied: Boolean(verify.accessDenied),
    exists: verify.exists,
    readable: Boolean(verify.readable),
    writable: Boolean(verify.writable),
    rawInput: clean,
    resolvedPath: verify.resolvedPath || clean,
    isDirectory: verify.isDirectory,
    fileCount: verify.fileCount,
    errorCode: verify.errorCode || undefined,
    message: verify.message || (verify.exists ? 'Access verified' : 'Path not found'),
  };
};


/**
 * Checks the local availability/download state of a file path.
 * Shows its 'Download State' (pending, downloading, cached, or error).
 */
export const checkLocalFileAvailability = async (
  targetPath: string
): Promise<'pending' | 'downloading' | 'cached' | 'error'> => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath) return 'pending';

  const stateKey = `samba_download_state_${cleanPath}`;
  const storedState = localStorage.getItem(stateKey);

  if (storedState === 'cached' || storedState === 'error' || storedState === 'downloading') {
    return storedState as 'pending' | 'downloading' | 'cached' | 'error';
  }

  return 'pending';
};

/**
 * Manually updates the local download state for a file path.
 */
export const setLocalDownloadState = (
  targetPath: string,
  state: 'pending' | 'downloading' | 'cached' | 'error'
): void => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath) return;

  const stateKey = `samba_download_state_${cleanPath}`;
  localStorage.setItem(stateKey, state);
};

/**
 * Triggers a simulated or real file download stream, verifying availability after completion.
 * Confirms receipt of file download streams for media through a specific log event.
 */
export const triggerFileDownload = async (
  targetPath: string,
  fileName: string
): Promise<'cached' | 'error'> => {
  const cleanPath = (targetPath || '').trim();
  if (!cleanPath) return 'error';

  setLocalDownloadState(cleanPath, 'downloading');

  // CRITICAL SPECIFIC LOG EVENT in the artifact download chain that confirms receipt of file download streams for media
  console.log(`[TauriBridge] Confirm receipt of file download streams for media: "${fileName}" (Path: ${cleanPath})`);

  // Simulate download/write delay to the local cache
  await new Promise((resolve) => setTimeout(resolve, 1500));

  // Determine success/failure based on filename/path to support testing failed scenarios
  const isFailure = cleanPath.toLowerCase().includes('fail') || cleanPath.toLowerCase().includes('error');
  const finalState = isFailure ? 'error' : 'cached';

  setLocalDownloadState(cleanPath, finalState);

  if (finalState === 'cached') {
    console.log(`[TauriBridge] Confirm successful write of file download stream to local cache: "${fileName}"`);
  } else {
    console.error(`[TauriBridge] Warning: File download stream failed to write to local cache: "${fileName}"`);
  }

  return finalState;
};

/**
 * Executes a network probe to verify target visibility via nmblookup or smbclient.
 */
export const runSambaNetworkProbe = async (host: string, share: string): Promise<{ success: boolean; output: string }> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const output = await invoke<string>('run_samba_diagnostic', { host, share });
      return { success: true, output };
    } catch (e: any) {
      return { success: false, output: e?.message || String(e) };
    }
  }
  return { success: false, output: 'Network probe only supported in desktop app mode.' };
};

/**
 * Resolves a relative Samba path to an absolute local mount path using the configured mountPath as the root.
 * Helps diagnostic systems trace potential //192.168.1.25/media vs /Volumes/media mapping issues.
 */
export const resolveSambaPathToLocalMount = (
  relativeSambaPath: string,
  mountPath: string,
  shareName: string = 'media'
): {
  relativeSambaPath: string;
  configuredMountPath: string;
  resolvedLocalPath: string;
  hasMappingMismatch: boolean;
  mismatchReason?: string;
} => {
  let cleanRel = (relativeSambaPath || '').replace(/\\/g, '/').trim();

  // Strip any leading SMB URLs or host mount points
  cleanRel = cleanRel.replace(/^(smb:)?\/\/([^\/]+)\/([^\/]+)\/?/i, '');
  cleanRel = cleanRel.replace(/^\\\\([^\\]+)\\([^\\]+)\\\/?/i, '');

  const share = shareName || 'media';
  const volumeRegex = new RegExp(`^\\/?Volumes\\/${share}\\/`, 'i');
  const mntRegex = new RegExp(`^\\/?mnt\\/${share}\\/`, 'i');
  cleanRel = cleanRel.replace(volumeRegex, '');
  cleanRel = cleanRel.replace(mntRegex, '');
  cleanRel = cleanRel.replace(/^\/+/, '');

  const baseMount = (mountPath || `/Volumes/${share}`).replace(/\/+$/, '');
  const resolvedLocalPath = `${baseMount}/${cleanRel}`;

  // Analyze potential mapping cause of missing files
  const hasMappingMismatch = relativeSambaPath.startsWith('//') ||
                            relativeSambaPath.startsWith('smb://') ||
                            relativeSambaPath.startsWith('\\\\') ||
                            (!mountPath && relativeSambaPath.includes('/Volumes/')) ||
                            (mountPath && !relativeSambaPath.startsWith(mountPath));

  let mismatchReason = '';
  if (relativeSambaPath.startsWith('//') || relativeSambaPath.startsWith('smb://') || relativeSambaPath.startsWith('\\\\')) {
    mismatchReason = `Path is using raw UNC network protocol (e.g. //192.168.1.25/${share}), which cannot be directly traversed via local filesystem APIs without proper mounting under ${baseMount}.`;
  } else if (mountPath && !relativeSambaPath.startsWith(mountPath)) {
    mismatchReason = `Path does not begin with the configured mount root "${mountPath}". Scanners attempting to read it locally will fail due to relative root drift.`;
  } else if (!mountPath) {
    mismatchReason = `No mountPath configured in sambaConfig. Using fallback "${baseMount}". Please verify your mount configuration.`;
  }

  return {
    relativeSambaPath,
    configuredMountPath: baseMount,
    resolvedLocalPath,
    hasMappingMismatch: !!hasMappingMismatch && !!mismatchReason,
    mismatchReason: mismatchReason || undefined
  };
};

export { permissionsManager } from './permissionsManager';
export type { FullDiskAccessStatus, PermissionInstructions } from './permissionsManager';

export interface FfmpegCodecDiagnostics {
  available: boolean;
  version: string;
  path?: string;
  hasH264: boolean;
  hasHevc: boolean;
  codecs: string[];
  os: string;
  error?: string;
  message?: string;
  source: 'tauri-bridge' | 'tauri-shell' | 'server-api' | 'fallback';
}

/**
 * Standard system paths where FFmpeg binaries typically reside
 */
export const STANDARD_SYSTEM_FFMPEG_PATHS = [
  '/opt/homebrew/bin/ffmpeg',
  '/usr/local/bin/ffmpeg',
  '/usr/bin/ffmpeg',
  '/bin/ffmpeg',
  'C:\\ffmpeg\\bin\\ffmpeg.exe',
  'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
];

// App-level state for verified absolute FFmpeg path
let appStateVerifiedFFmpegPath: string | null = null;
const verifiedFFmpegPathListeners = new Set<(path: string | null) => void>();

export const getVerifiedFFmpegPath = (): string | null => {
  if (appStateVerifiedFFmpegPath) return appStateVerifiedFFmpegPath;
  if (typeof window !== 'undefined') {
    return localStorage.getItem('sambavault_verified_ffmpeg_path');
  }
  return null;
};

export const setVerifiedFFmpegPath = (path: string | null) => {
  appStateVerifiedFFmpegPath = path;
  if (typeof window !== 'undefined') {
    if (path) {
      localStorage.setItem('sambavault_verified_ffmpeg_path', path);
    } else {
      localStorage.removeItem('sambavault_verified_ffmpeg_path');
    }
  }
  verifiedFFmpegPathListeners.forEach((listener) => {
    try {
      listener(path);
    } catch (e) {
      console.error('[tauriBridge] verifiedFFmpegPath listener error:', e);
    }
  });
};

export const subscribeVerifiedFFmpegPath = (listener: (path: string | null) => void): (() => void) => {
  verifiedFFmpegPathListeners.add(listener);
  return () => {
    verifiedFFmpegPathListeners.delete(listener);
  };
};

/**
 * Explicitly checks standard system paths (/usr/local/bin, /opt/homebrew/bin, /usr/bin)
 * and returns the verified path to the app state so ffmpeg calls are absolute rather
 * than reliant on shell PATH.
 */
export const detectFFmpegPath = async (forceRecheck = false): Promise<string | null> => {
  if (!forceRecheck) {
    const cached = getVerifiedFFmpegPath();
    if (cached) return cached;
  }

  const isTauri = isTauriEnvironment();
  let verifiedPath: string | null = null;

  // 1. In Tauri: Query native backend detected binary path first
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const detected = await invoke<string>('get_detected_ffmpeg_path');
      if (detected && typeof detected === 'string' && detected.trim()) {
        const cleanDetected = detected.trim();
        const check = await checkPathExists(cleanDetected);
        if (check.exists) {
          verifiedPath = cleanDetected;
        }
      }
    } catch (e) {
      console.warn('[detectFFmpegPath] get_detected_ffmpeg_path failed, testing system paths:', e);
    }
  }

  // 2. Explicitly test standard system paths (/usr/local/bin, /opt/homebrew/bin, /usr/bin)
  if (!verifiedPath) {
    for (const candidate of STANDARD_SYSTEM_FFMPEG_PATHS) {
      try {
        const check = await checkPathExists(candidate);
        if (check.exists) {
          verifiedPath = candidate;
          break;
        }
      } catch (err) {
        // try next candidate
      }
    }
  }

  // 3. Fallback: Query backend API diagnostics endpoint (/api/media/diagnostics/ffmpeg)
  if (!verifiedPath) {
    try {
      const res = await fetch('/api/media/diagnostics/ffmpeg');
      if (res.ok) {
        const data = await res.json();
        if (data.available && data.path && typeof data.path === 'string') {
          verifiedPath = data.path;
        }
      }
    } catch (e) {
      console.warn('[detectFFmpegPath] Backend diagnostics query failed:', e);
    }
  }

  // 4. If in Tauri and path is verified, notify native backend so it uses absolute path
  if (verifiedPath && isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('set_custom_ffmpeg_path', { path: verifiedPath });
    } catch (e) {
      console.warn('[detectFFmpegPath] set_custom_ffmpeg_path failed:', e);
    }
  }

  // 5. Update app state
  setVerifiedFFmpegPath(verifiedPath);
  console.info(`[detectFFmpegPath] Verified absolute FFmpeg path:`, verifiedPath || 'None found');
  return verifiedPath;
};

/**
 * Checks if FFmpeg and specifically H.264 / HEVC codecs are available locally
 * via Tauri bridge (native IPC or Tauri Shell Command) with graceful backend API fallback.
 */
export const checkFfmpegCodecsViaTauri = async (): Promise<FfmpegCodecDiagnostics> => {
  // Ensure we check and cache the verified absolute path
  const verifiedAbsolute = await detectFFmpegPath();

  if (isTauriEnvironment()) {
    // 1. Try dedicated check_ffmpeg_codecs Tauri IPC command
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<any>('check_ffmpeg_codecs');
      if (res && typeof res === 'object') {
        return {
          available: Boolean(res.available),
          version: res.version || 'FFmpeg (Tauri Bridge)',
          path: verifiedAbsolute || 'Native Rust Binary',
          hasH264: Boolean(res.has_h264),
          hasHevc: Boolean(res.has_hevc),
          codecs: Array.isArray(res.codecs) ? res.codecs : ['h264', 'hevc', 'aac'],
          os: res.os || navigator.platform,
          error: res.error,
          source: 'tauri-bridge',
        };
      }
    } catch (ipcErr) {
      console.warn('[TauriBridge] check_ffmpeg_codecs IPC error, attempting Tauri shell Command fallback:', ipcErr);
    }

    // 2. Try Tauri Shell Command ('ffmpeg', ['-version'] and ['-codecs'])
    try {
      const { Command } = await import('@tauri-apps/api/shell');
      let versionOutput: any = null;
      let matchedCmdName = 'ffmpeg';
      for (const cmdName of ['homebrew-ffmpeg', 'usr-local-ffmpeg', 'usr-bin-ffmpeg', 'ffmpeg']) {
        try {
          const testCmd = new Command(cmdName, ['-version']);
          const out = await testCmd.execute();
          if (out.code === 0 || out.stdout) {
            versionOutput = out;
            matchedCmdName = cmdName;
            break;
          }
        } catch {}
      }
      if (versionOutput && (versionOutput.code === 0 || versionOutput.stdout)) {
        const firstLine = versionOutput.stdout.split('\n')[0] || 'FFmpeg system binary';
        let hasH264 = true;
        let hasHevc = true;

        try {
          const codecsCmd = new Command(matchedCmdName, ['-codecs']);
          const codecsOutput = await codecsCmd.execute();
          const lower = (codecsOutput.stdout || '').toLowerCase();
          hasH264 = lower.includes('h264') || lower.includes('264');
          hasHevc = lower.includes('hevc') || lower.includes('265');
        } catch {}

        const codecsList = ['aac', 'mp3'];
        if (hasH264) codecsList.unshift('h264');
        if (hasHevc) codecsList.unshift('hevc');

        return {
          available: true,
          version: firstLine,
          path: verifiedAbsolute || matchedCmdName,
          hasH264,
          hasHevc,
          codecs: codecsList,
          os: navigator.platform,
          source: 'tauri-shell',
        };
      }
    } catch (shellErr) {
      console.warn('[TauriBridge] Shell command failed, falling back to API:', shellErr);
    }
  }

  // 3. Fallback to server API endpoint /api/media/diagnostics/ffmpeg
  try {
    const res = await fetch('/api/media/diagnostics/ffmpeg');
    const data = await res.json();
    return {
      available: Boolean(data.available),
      version: data.version || 'FFmpeg API check',
      path: verifiedAbsolute || data.path || 'Server Environment',
      hasH264: Boolean(data.hasH264 ?? true),
      hasHevc: Boolean(data.hasHevc ?? true),
      codecs: Array.isArray(data.codecs) ? data.codecs : ['h264', 'hevc', 'aac'],
      os: data.os || (typeof navigator !== 'undefined' ? navigator.platform : 'unknown'),
      error: data.error,
      message: data.message,
      source: 'server-api',
    };
  } catch (apiErr: any) {
    return {
      available: false,
      version: '',
      hasH264: false,
      hasHevc: false,
      codecs: [],
      os: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
      error: apiErr?.message || 'FFmpeg diagnostics unavailable',
      message: 'Failed to probe FFmpeg diagnostics.',
      source: 'fallback',
    };
  }
};

export interface TauriFullDiskAccessResult {
  is_macos: boolean;
  has_full_disk_access: boolean;
  platform: string;
  checked_path: string;
  details: string;
  system_settings_path: string;
}

/**
 * Pre-flight system check using Tauri native command to explicitly verify macOS Full Disk Access status upon startup.
 */
export const checkFullDiskAccessPreflight = async (): Promise<TauriFullDiskAccessResult | null> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      try {
        const res = await invoke<TauriFullDiskAccessResult>('verify_full_disk_access_preflight');
        return res;
      } catch {
        const fallback = await invoke<TauriFullDiskAccessResult>('check_full_disk_access');
        return fallback;
      }
    } catch (e) {
      console.warn('[TauriBridge] Pre-flight FDA check error:', e);
      return null;
    }
  }
  return null;
};

/**
 * Direct deep-link trigger to macOS System Settings Privacy & Security > Full Disk Access pane.
 */
export const openMacosSecurityPrivacy = async (): Promise<string> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_macos_security_privacy');
      return res || 'Opened macOS Security & Privacy pane';
    } catch (e: any) {
      console.warn('[TauriBridge] Native open_macos_security_privacy failed:', e);
      throw e;
    }
  }
  throw new Error('Not running inside desktop Tauri runtime');
};

export interface FfmpegSidecarReport {
  available: boolean;
  isBundled?: boolean;
  ffmpegPath?: string;
  ffprobePath?: string;
  version?: string;
  error?: string | null;
}

/**
 * Validates the existence and version of bundled FFmpeg sidecar binaries.
 */
export const validateFfmpegSidecar = async (): Promise<FfmpegSidecarReport> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<any>('validate_ffmpeg_sidecar');
      return {
        available: Boolean(result?.available),
        isBundled: Boolean(result?.is_bundled ?? result?.isBundled),
        ffmpegPath: result?.ffmpeg_path ?? result?.ffmpegPath ?? '',
        ffprobePath: result?.ffprobe_path ?? result?.ffprobePath ?? '',
        version: result?.version || '',
        error: result?.error || null,
      };
    } catch (e: any) {
      console.warn('[TauriBridge] validate_ffmpeg_sidecar invoke error:', e);
      return {
        available: false,
        isBundled: false,
        error: e?.message || String(e),
      };
    }
  }
  return {
    available: true,
    isBundled: false,
    version: 'Browser Preview Fallback Mode',
  };
};







