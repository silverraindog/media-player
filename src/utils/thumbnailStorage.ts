import {
  SambaShareNode,
  ThumbnailCacheStats,
  ThumbnailMetadata,
  ThumbnailSource,
} from '../types';

export type StorageCallback = (stats: ThumbnailCacheStats) => void;
export type { SambaShareNode, ThumbnailCacheStats, ThumbnailMetadata };

const DOMINANT_PALETTE = [
  '#1e1b4b',
  '#0f172a',
  '#172554',
  '#31102f',
  '#042f2e',
  '#1e293b',
  '#2e1065',
  '#082f49',
];

function pickDominantColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return DOMINANT_PALETTE[Math.abs(hash) % DOMINANT_PALETTE.length];
}

function buildFallbackSvgDataUrl(title: string, color: string): string {
  const safeTitle = (title || 'Media')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .slice(0, 26);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360" viewBox="0 0 240 360"><rect width="240" height="360" fill="${color}"/><rect x="16" y="16" width="208" height="328" rx="12" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="2"/><text x="120" y="180" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="14" font-weight="600" text-anchor="middle">${safeTitle}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// In-memory tiered thumbnail metadata cache storage implementation
class ThumbnailStorage {
  private _cache: Map<string, ThumbnailMetadata> = new Map();
  private _storageSizeBytes = 0;
  private _listeners: Set<StorageCallback> = new Set();
  private _stats: ThumbnailCacheStats = {
    totalCached: 0,
    hitCount: 0,
    missCount: 0,
    hitRatio: 1,
    avgLoadTimeMs: 4,
    storageSizeBytes: 0,
    memoryTierCount: 0,
    localTierCount: 0,
    sqliteTierCount: 0,
    lastSyncedAt: Date.now(),
  };

  public getStats(): ThumbnailCacheStats {
    const totalRequests = this._stats.hitCount + this._stats.missCount;
    const hitRatio = totalRequests > 0 ? Math.min(1, this._stats.hitCount / totalRequests) : 1;

    return {
      ...this._stats,
      totalCached: this._cache.size,
      memoryTierCount: this._cache.size,
      localTierCount: this._cache.size,
      storageSizeBytes: this._storageSizeBytes,
      hitRatio,
    };
  }

  private _notify(): void {
    const stats = this.getStats();
    this._listeners.forEach((cb) => {
      try {
        cb(stats);
      } catch (err) {
        console.error('ThumbnailStorage listener error:', err);
      }
    });
  }

  public subscribe(callback: StorageCallback): () => void {
    this._listeners.add(callback);
    callback(this.getStats());
    return () => {
      this._listeners.delete(callback);
    };
  }

  public get(pathOrId: string): ThumbnailMetadata | undefined {
    if (!pathOrId) return undefined;
    const existing = this._cache.get(pathOrId);
    if (existing) {
      this._cache.delete(pathOrId);
      this._cache.set(pathOrId, existing);
    }
    return existing;
  }

  public resolveForNode(node: SambaShareNode, parentPath = ''): ThumbnailMetadata {
    const mediaPath =
      node.path || (parentPath ? `${parentPath}/${node.name}` : node.name) || node.id;
    const existing = this._cache.get(mediaPath);
    if (existing) {
      existing.hitCount += 1;
      existing.lastAccessedAt = Date.now();
      this._cache.delete(mediaPath);
      this._cache.set(mediaPath, existing);
      this._stats.hitCount += 1;
      return existing;
    }

    this._stats.missCount += 1;

    const title = node.matchedMedia?.title || node.name || 'Unknown Media';
    const colorDominant = pickDominantColor(title);
    const sidecarPosterChild = node.children?.find(
      (c) =>
        c.type === 'file' &&
        (c.name.toLowerCase() === 'poster.jpg' ||
          c.name.toLowerCase() === 'folder.jpg' ||
          c.name.toLowerCase() === 'cover.jpg')
    );

    let source: ThumbnailSource = 'generated_fallback';
    let thumbnailUrl = buildFallbackSvgDataUrl(title, colorDominant);
    let format: ThumbnailMetadata['format'] = 'svg';
    let fileSizeBytes = 2048;

    if (node.matchedMedia?.posterUrl) {
      source =
        node.matchedMedia.source === 'curated-database' ? 'curated_library' : 'matched_media';
      thumbnailUrl = node.matchedMedia.posterUrl;
      format = thumbnailUrl.endsWith('.png')
        ? 'png'
        : thumbnailUrl.endsWith('.webp')
        ? 'webp'
        : 'jpg';
      fileSizeBytes = 64000;
    } else if (sidecarPosterChild || node.hasPoster) {
      source = 'sidecar_poster';
      const posterPath = sidecarPosterChild?.path || `${mediaPath}/poster.jpg`;
      thumbnailUrl = `/api/samba/stream?path=${encodeURIComponent(posterPath)}`;
      format = 'jpg';
      fileSizeBytes = 48000;
    }

    const now = Date.now();
    const metadata: ThumbnailMetadata = {
      id: mediaPath,
      mediaPath,
      title,
      mediaType: node.matchedMedia?.type || node.mediaType || 'generic',
      thumbnailUrl,
      fanartUrl: node.matchedMedia?.fanartUrl,
      width: 800,
      height: 1200,
      aspectRatio: 'poster',
      colorDominant,
      source,
      fileSizeBytes,
      format,
      cachedAt: now,
      lastAccessedAt: now,
      hitCount: 1,
      cacheTier: 'memory_lru',
      resolutionLabel: node.matchedMedia?.resolution || '800 × 1200 (2:3)',
      isSidecarLocal: Boolean(sidecarPosterChild || node.hasPoster),
    };

    if (this._cache.size >= 2500) {
      const oldestKey = this._cache.keys().next().value;
      if (oldestKey !== undefined) {
        const evicted = this._cache.get(oldestKey);
        this._cache.delete(oldestKey);
        if (evicted) {
          this._storageSizeBytes = Math.max(0, this._storageSizeBytes - (evicted.fileSizeBytes || 0));
        }
      }
    }

    const previous = this._cache.get(mediaPath);
    if (previous) {
      this._storageSizeBytes = Math.max(0, this._storageSizeBytes - (previous.fileSizeBytes || 0));
    }
    this._cache.set(mediaPath, metadata);
    this._storageSizeBytes += metadata.fileSizeBytes || 0;
    this._updateStats();
    return metadata;
  }

  public prewarmSambaTree(sambaTree: SambaShareNode[]): Promise<{ cached: number }> {
    return new Promise<{ cached: number }>((resolve) => {
      const candidates: Array<{ node: SambaShareNode; parentPath: string }> = [];

      const traverse = (nodes: SambaShareNode[], parentPath: string) => {
        for (const node of nodes) {
          if (candidates.length >= 250) break;
          if (node.matchedMedia || node.hasPoster || node.type === 'file') {
            candidates.push({ node, parentPath });
          }
          if (node.children && node.children.length > 0) {
            traverse(node.children, node.path || parentPath);
          }
        }
      };

      if (Array.isArray(sambaTree) && sambaTree.length > 0) {
        traverse(sambaTree, '');
      }

      let cached = 0;
      for (const item of candidates) {
        const key =
          item.node.path ||
          (item.parentPath ? `${item.parentPath}/${item.node.name}` : item.node.name) ||
          item.node.id;
        const already = this._cache.has(key);
        this.resolveForNode(item.node, item.parentPath);
        if (!already) {
          cached++;
        }
      }

      this._stats.lastSyncedAt = Date.now();
      this._updateStats();
      this._notify();
      resolve({ cached });
    });
  }

  public clearCache(): Promise<void> {
    return new Promise((resolve) => {
      this._cache.clear();
      this._storageSizeBytes = 0;
      this._stats.totalCached = 0;
      this._stats.hitCount = 0;
      this._stats.missCount = 0;
      this._stats.storageSizeBytes = 0;
      this._stats.memoryTierCount = 0;
      this._stats.localTierCount = 0;
      this._stats.sqliteTierCount = 0;
      this._stats.lastSyncedAt = Date.now();
      this._notify();
      resolve();
    });
  }

  public getAllCachedItems(): ThumbnailMetadata[] {
    return Array.from(this._cache.values());
  }

  private _updateStats(): void {
    this._stats.totalCached = this._cache.size;
    this._stats.memoryTierCount = this._cache.size;
    this._stats.localTierCount = this._cache.size;
    this._stats.storageSizeBytes = this._storageSizeBytes;
  }

  public setStat(
    key: 'memoryTierCount' | 'hitRatio' | 'avgLoadTimeMs',
    value: number
  ): void {
    this._stats[key] = value;
    this._updateStats();
    this._notify();
  }
}

export const thumbnailStorage = new ThumbnailStorage();