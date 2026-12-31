export interface ScanDiffReport {
  isInitialBaseline: boolean;
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  addedPaths: string[];
  removedPaths: string[];
  truncated: boolean;
}

const SNAPSHOT_STORAGE_KEY = 'samba_vault_scan_path_snapshots_v1';
const MAX_DISPLAY_PATHS = 25;

export function extractScanItemPaths(rawItems: Array<{ rel_path?: string; is_dir?: boolean }>): string[] {
  const seen = new Set<string>();
  for (const item of rawItems) {
    if (!item || item.is_dir) continue;
    const raw = (item.rel_path || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
    if (raw) seen.add(raw);
  }
  return Array.from(seen).sort();
}

export function computeScanDiffReport(
  previousPaths: string[] | null,
  currentPaths: string[],
  displayLimit: number = MAX_DISPLAY_PATHS
): ScanDiffReport {
  const uniqueCurrent = Array.from(new Set(currentPaths.filter(Boolean))).sort();
  if (!previousPaths) {
    return {
      isInitialBaseline: true,
      addedCount: uniqueCurrent.length,
      removedCount: 0,
      unchangedCount: 0,
      addedPaths: uniqueCurrent.slice(0, displayLimit),
      removedPaths: [],
      truncated: uniqueCurrent.length > displayLimit,
    };
  }

  const prevSet = new Set(previousPaths.filter(Boolean));
  const currSet = new Set(uniqueCurrent);

  const added: string[] = [];
  const removed: string[] = [];
  let unchangedCount = 0;

  for (const p of uniqueCurrent) {
    if (prevSet.has(p)) {
      unchangedCount += 1;
    } else {
      added.push(p);
    }
  }

  for (const p of prevSet) {
    if (!currSet.has(p)) {
      removed.push(p);
    }
  }

  removed.sort();

  return {
    isInitialBaseline: false,
    addedCount: added.length,
    removedCount: removed.length,
    unchangedCount,
    addedPaths: added.slice(0, displayLimit),
    removedPaths: removed.slice(0, displayLimit),
    truncated: added.length > displayLimit || removed.length > displayLimit,
  };
}

function readSnapshotMap(): Record<string, string[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string[]>)
      : {};
  } catch {
    return {};
  }
}

export function loadPreviousScanSnapshot(scanRootPath: string): string[] | null {
  const map = readSnapshotMap();
  const key = (scanRootPath || 'default').trim().toLowerCase();
  const entry = map[key];
  return Array.isArray(entry) ? entry : null;
}

export function saveScanSnapshot(scanRootPath: string, paths: string[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const map = readSnapshotMap();
    const key = (scanRootPath || 'default').trim().toLowerCase();
    // Cap stored snapshot entries per root to avoid exceeding localStorage quota
    const nextMap: Record<string, string[]> = {
      ...map,
      [key]: paths.slice(0, 6000),
    };
    localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(nextMap));
  } catch {
    // ignore storage quota errors
  }
}
