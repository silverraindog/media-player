import { SambaShareNode, ThumbnailCacheStats, ThumbnailMetadata } from '../types';

// In-memory cache storage implementation
class ThumbnailStorage {
  private _cache: Map<string, ThumbnailMetadata> = new Map();
  private _stats: Partial<ThumbnailCacheStats> = {
    memoryTierCount: 0,
    totalCached: 0,
    hitCount: 0,
    missCount: 0,
    storageSizeBytes: 0,
    hitRatio: 0.5,
    avgLoadTimeMs: 100,
  };

  public getStats(): ThumbnailCacheStats {
    return {
      ...this._stats,
      memoryTierCount: this._cache.size,
      // Calculate storage size from cached thumbnails
      storageSizeBytes: this._cache.values().reduce((sum, item) => sum + item.thumbnailSize, 0),
      // Average hit ratio (mocked for demo)
      hitRatio: Math.min(1, (this._stats.hitCount / (this._stats.hitCount + this._stats.missCount)) || 0.5),
    };
  }

  public subscribe(callback: (newStats: ThumbnailCacheStats) => void): () => void {
    return () => {
      callback(this.getStats());
    };
  }

  public prewarmSambaTree(sambaTree: SambaShareNode[]): Promise<{ cached: number }> {
    // In a real implementation, this would scan the Samba share and cache thumbnails
    const simulatedCaching = new Promise<{ cached: number }>((resolve) => {
      setTimeout(() => {
        // Simulate caching some items
        let cached = 0;
        if (sambaTree && sambaTree.length > 0) {
          // Mock: cache a few items for demonstration
          const itemsToCache = sambaTree.slice(0, Math.min(sambaTree.length, 10));
          this._cache.clear();
          itemsToCache.forEach((item: SambaShareNode) => {
            const metadata: ThumbnailMetadata = {
              id: item.path,
              title: item.name || 'unknown',
              thumbnailUrl: `/thumbnails/${item.path}`,
              mediaPath: item.path,
              resolutionLabel: item.resolution || 'HD',
              hitCount: 0,
              colorDominant: '#3b82f6',
              source: item.source || 'local',
            };
            this._cache.set(metadata.id, metadata);
            this._stats.totalCached++;
            cached++;
          });
        }
        resolve({ cached });
      }, 1000);
    });

    return simulatedCaching;
  }

  public clearCache(): Promise<void> {
    return new Promise((resolve) => {
      this._cache.clear();
      this._stats.totalCached = 0;
      this._stats.hitCount = 0;
      this._stats.missCount = 0;
      this._stats.storageSizeBytes = 0;
      resolve();
    });
  }

  public getAllCachedItems(): ThumbnailMetadata[] {
    return Array.from(this._cache.values());
  }

  private _updateStats() {
    // Recalculate stats from cache
    this._stats.totalCached = this._cache.size;
    this._stats.storageSizeBytes = this._cache.values().reduce((sum, item) => sum + item.thumbnailSize, 0);
  }

  public setStat(key: keyof ThumbnailCacheStats, value: number | string) {
    if (['memoryTierCount', 'hitRatio', 'avgLoadTimeMs'].includes(key)) {
      this._stats[key] = value;
      this._updateStats();
    }
  }
}

export const thumbnailStorage = new ThumbnailStorage();

// Exports for direct module access
export type StorageCallback = (stats: ThumbnailCacheStats) => void;

export interface SambaShareNode {
  name: string;
  path: string;
  resolution?: string;
  source: string;
}

export interface ThumbnailMetadata {
  id: string;
  title: string;
  thumbnailUrl: string;
  mediaPath: string;
  resolutionLabel: string;
  hitCount: number;
  colorDominant: string;
  source: string;
}