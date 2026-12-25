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

    const parentDir = segments.length > 1 ? segments.slice(0, -1).join('/') : '.';
    if (!dirMap.has(parentDir)) {
      dirMap.set(parentDir, {
        dirPath: parentDir === '.' ? rootPath || '/' : parentDir,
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

  for (const file of fileItems) {
    const cleanRelPath = (file.rel_path || file.name || '').replace(/^[/\\]+/g, '').replace(/\\/g, '/');
    const segments = cleanRelPath.split('/').filter(Boolean);
    const fileName = segments[segments.length - 1] || file.name || '';
    const extMatch = fileName.match(/\.([0-9a-z_-]+)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'no_ext';

    extensionSummary[ext] = (extensionSummary[ext] || 0) + 1;

    const parentSegments = segments.slice(0, -1);
    const fileDepth = parentSegments.length;

    if (parentSegments.length === 0) {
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

      dirMap.get('.')!.totalSubtreeFiles += 1;
    }
  }

  const visitedDirectories = Array.from(dirMap.values()).sort((a, b) =>
    a.depth !== b.depth ? a.depth - b.depth : a.dirPath.localeCompare(b.dirPath)
  );

  const totalFiles = fileItems.length;
  const totalDirectories = dirItems.length > 0 ? dirItems.length : visitedDirectories.length - 1;
  const maxDepthReached = visitedDirectories.reduce((max, d) => Math.max(max, d.depth), 0);

  visitedDirectories.forEach((d) => {
    if (!depthHistogram[d.depth]) {
      depthHistogram[d.depth] = { directories: 0, files: 0 };
    }
    if (d.depth > 0) depthHistogram[d.depth].directories += 1;
    depthHistogram[d.depth].files += d.directFiles;
  });

  const emptyDirectories = visitedDirectories
    .filter((d) => d.depth > 0 && d.totalSubtreeFiles === 0 && d.directFiles === 0)
    .map((d) => d.dirPath);

  const potentialBarriers: string[] = [];

  const isExactly25Files = totalFiles === 25;
  if (isExactly25Files) {
    potentialBarriers.push(
      'SYNC BARRIER DETECTED: Exactly 25 files were discovered. This matches common progress throttle intervals (count % 25 == 0) or mock catalog fallback limits. Check if the scan timed out prematurely or hit a depth boundary.'
    );
  }

  if (maxDepthReached <= 2 && totalFiles > 0) {
    potentialBarriers.push(
      `DEPTH BARRIER WARNING: Max traversal depth reached was only ${maxDepthReached}. Standard Samba series structures (Series/Show/Season 01/Episode.mkv) and music albums (Music/Artist/Album/Track.flac) require depth >= 3 or 4. Verify max_depth or safeScan settings.`
    );
  }

  if (emptyDirectories.length > 5) {
    potentialBarriers.push(
      `DIRECTORY BARRIER: ${emptyDirectories.length} subdirectories returned 0 media files (e.g., "${emptyDirectories.slice(0, 3).join('", "')}"). Check for permission restrictions, symlinks, or unsupported file extensions.`
    );
  }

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
    console.log('📦 Extension Breakdown:', extensionSummary);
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

  void options;
  return report;
}

export function normalizePathRelativeToShareRoot(itemRelPath: string, scanRootPath: string): string {
  if (!itemRelPath) return '';
  let cleanItem = itemRelPath.replace(/^\/+/, '');
  const cleanRoot = (scanRootPath || '').replace(/\\/g, '/').replace(/\/+$/, '');

  cleanItem = cleanItem.replace(/^(Volumes|mnt)\/[^\/]+\//i, '');
  cleanItem = cleanItem.replace(/^[a-zA-Z]:\/([^\/]+\/)?/i, '');
  cleanItem = cleanItem.replace(/^(\/\/|smb:\/\/)[^\/]+\/[^\/]+\//i, '');

  let subfolderPrefix = '';

  if (cleanRoot.includes('/Volumes/')) {
    const parts = cleanRoot.split('/Volumes/')[1].split('/').filter(Boolean);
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
    if (parts.length > 2) {
      subfolderPrefix = parts.slice(2).join('/');
    }
  } else if (/^[a-zA-Z]:\//.test(cleanRoot)) {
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
    const parts = cleanRoot.split('/').filter(Boolean);
    if (parts.length > 0) {
      const topDir = parts[0].toLowerCase();
      if (['series', 'movies', 'tv shows', 'music', 'anime', 'documentaries', 'audio books', 'books', 'franchises'].includes(topDir)) {
        subfolderPrefix = parts.join('/');
      }
    }
  }

  if (subfolderPrefix) {
    const cleanPrefix = subfolderPrefix.replace(/^\/+|\/+$/g, '');
    if (cleanPrefix) {
      const itemLower = cleanItem.toLowerCase();
      const prefixLower = cleanPrefix.toLowerCase();

      if (itemLower === prefixLower) {
        cleanItem = cleanPrefix;
      } else if (!itemLower.startsWith(prefixLower + '/')) {
        cleanItem = `${cleanPrefix}/${cleanItem}`;
      }
    }
  }

  return cleanItem.replace(/\/+/g, '/').replace(/^\/+/, '');
}

export function resolveLocalMountPath(inputPath: string, shareName = 'media'): string {
  const raw = (inputPath || '').trim();
  if (!raw) return `/Volumes/${shareName}`;

  if (/^(https?|blob|data):/i.test(raw)) {
    return raw;
  }

  if (raw.includes('https:/') || raw.includes('http:/')) {
    const match = raw.match(/https?:\/\/.+/i) || raw.match(/https?:.+/i);
    if (match) {
      return match[0].replace(/^(https?):\/+/i, '$1://');
    }
  }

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
    } catch (err) {
      console.warn('[sambaScannerBridge] Failed parsing stream query parameter:', err);
    }
  }

  const normalized = raw.replace(/\\/g, '/').replace(/^smb:\/\//i, '//');

  if (normalized.startsWith('//') || /^\/{2,}/.test(normalized)) {
    const stripped = normalized.replace(/^\/+/, '');
    const parts = stripped.split('/').filter(Boolean);

    if (parts.length === 0) {
      return `/Volumes/${shareName}`;
    }

    if (parts[0].toLowerCase() === 'volumes') {
      const remaining = parts.slice(1).join('/');
      return remaining ? `/Volumes/${remaining}` : `/Volumes/${shareName}`;
    }
    if (parts[0].toLowerCase() === 'mnt') {
      const remaining = parts.slice(1).join('/');
      return remaining ? `/mnt/${remaining}` : `/mnt/${shareName}`;
    }

    if (parts.length >= 2) {
      const targetShare = parts[1];
      const subpath = parts.slice(2).join('/');
      const baseMount = `/Volumes/${targetShare}`;
      return subpath ? `${baseMount}/${subpath}` : baseMount;
    }

    return `/Volumes/${parts[0]}`;
  }

  if ((normalized.startsWith('/') && !normalized.startsWith('//')) || /^[a-zA-Z]:/.test(normalized)) {
    return normalized.replace(/\/{2,}/g, '/');
  }

  const cleanRel = normalized.replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  const sharePrefix = `${shareName}/`;
  const relativeToShare = cleanRel.toLowerCase() === shareName.toLowerCase()
    ? ''
    : cleanRel.toLowerCase().startsWith(sharePrefix.toLowerCase())
      ? cleanRel.slice(sharePrefix.length)
      : cleanRel;
  return relativeToShare ? `/Volumes/${shareName}/${relativeToShare}` : `/Volumes/${shareName}`;
}
