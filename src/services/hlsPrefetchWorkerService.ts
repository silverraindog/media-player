/**
 * Web Worker based Dynamic Pre-Fetch Service for HLS Streams.
 * Lazily spawns a background worker on first prefetch call, deduplicates in-flight URLs,
 * supports AbortController-backed cancellation, and bounds CacheStorage by both entry count and bytes.
 */

const WORKER_CODE = `
const CACHE_NAME = 'sambavault-hls-prefetch-v1';
const MAX_CACHED_SEGMENTS = 60;
const MAX_CACHE_BYTES = 128 * 1024 * 1024; // 128 MB cap
const DEFAULT_SEGMENT_ESTIMATE_BYTES = 2 * 1024 * 1024;
let cacheTrimQueue = Promise.resolve();
const activeControllers = new Map();
const cachedSizes = new Map();

// Rolling latency history (last 10 segment fetches)
const latencyHistory = [];
const MAX_HISTORY = 10;

function abortAllInFlight() {
  for (const controller of activeControllers.values()) {
    try {
      controller.abort();
    } catch (err) {
      console.warn('[HlsPrefetchWorker] Failed aborting in-flight fetch:', err);
    }
  }
  activeControllers.clear();
}

function trimCache(cache) {
  const trim = cacheTrimQueue.then(async () => {
    const keys = await cache.keys();
    let totalBytes = 0;
    const keySizes = [];

    for (const key of keys) {
      let size = cachedSizes.get(key.url);
      if (typeof size !== 'number') {
        try {
          const matched = await cache.match(key);
          const headerLen = matched ? Number(matched.headers.get('content-length')) : 0;
          size = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : DEFAULT_SEGMENT_ESTIMATE_BYTES;
        } catch (err) {
          console.warn('[HlsPrefetchWorker] Failed reading cached segment size:', err);
          size = DEFAULT_SEGMENT_ESTIMATE_BYTES;
        }
        cachedSizes.set(key.url, size);
      }
      totalBytes += size;
      keySizes.push({ key, size });
    }

    const toDelete = [];
    let remainingCount = keySizes.length;
    for (let i = 0; i < keySizes.length; i++) {
      if (remainingCount <= MAX_CACHED_SEGMENTS && totalBytes <= MAX_CACHE_BYTES) {
        break;
      }
      toDelete.push(keySizes[i].key);
      cachedSizes.delete(keySizes[i].key.url);
      totalBytes -= keySizes[i].size;
      remainingCount -= 1;
    }

    const activeUrls = new Set(keys.map((key) => key.url));
    for (const cachedUrl of cachedSizes.keys()) {
      if (!activeUrls.has(cachedUrl)) {
        cachedSizes.delete(cachedUrl);
      }
    }

    if (toDelete.length > 0) {
      await Promise.all(toDelete.map((key) => cache.delete(key)));
    }
  });
  cacheTrimQueue = trim.catch((err) => {
    console.warn('[HlsPrefetchWorker] Failed to trim segment cache:', err);
  });
  return trim;
}

function calculateNetworkJitter() {
  if (latencyHistory.length < 2) {
    return { avgLatencyMs: 50, jitterMs: 0, isHighJitter: false, recommendedCount: 3 };
  }

  const sum = latencyHistory.reduce((acc, val) => acc + val, 0);
  const avgLatencyMs = sum / latencyHistory.length;

  const varianceSum = latencyHistory.reduce((acc, val) => acc + Math.pow(val - avgLatencyMs, 2), 0);
  const jitterMs = Math.sqrt(varianceSum / latencyHistory.length);

  const isHighJitter = avgLatencyMs > 250 || jitterMs > 100;

  let recommendedCount = 3;
  if (isHighJitter || avgLatencyMs > 300) {
    recommendedCount = 8;
  } else if (avgLatencyMs > 150 || jitterMs > 50) {
    recommendedCount = 5;
  }

  return { avgLatencyMs: Math.round(avgLatencyMs), jitterMs: Math.round(jitterMs), isHighJitter, recommendedCount };
}

self.onmessage = async (e) => {
  const { action, segmentUrls, bitrate, isHighBitrate, requestedCount } = e.data || {};

  if (action === 'cancel') {
    abortAllInFlight();
    self.postMessage({ type: 'cancelled' });
    return;
  }

  if (action === 'clear') {
    abortAllInFlight();
    cachedSizes.clear();
    return;
  }

  if (action === 'prefetch' && Array.isArray(segmentUrls)) {
    const HIGH_BITRATE_THRESHOLD = 3000000; // 3 Mbps
    const effectiveHighBitrate = isHighBitrate || (typeof bitrate === 'number' && bitrate >= HIGH_BITRATE_THRESHOLD);

    if (!effectiveHighBitrate) {
      self.postMessage({ type: 'skipped', urls: segmentUrls, reason: 'Bitrate below high-bitrate threshold', bitrate });
      return;
    }

    const netStats = calculateNetworkJitter();
    const countToFetch = Math.min(8, Math.max(3, requestedCount || netStats.recommendedCount));
    const urlsToFetch = segmentUrls.slice(0, countToFetch);

    self.postMessage({
      type: 'started',
      urls: urlsToFetch,
      count: urlsToFetch.length,
      bitrate,
      networkStats: netStats,
    });

    try {
      const cache = await caches.open(CACHE_NAME);
      const prefetchPromises = urlsToFetch.map(async (url) => {
        if (activeControllers.has(url)) {
          return { url, status: 'hit', latencyMs: 0 };
        }
        const fetchStartTime = performance.now();
        const controller = new AbortController();
        activeControllers.set(url, controller);
        try {
          const existing = await cache.match(url);
          if (existing) {
            return { url, status: 'hit', latencyMs: 0 };
          }

          const response = await fetch(url, {
            signal: controller.signal,
            headers: {
              'Priority': 'u=1, i',
              'Request-Priority': 'high',
              'X-Prefetch-Worker': 'true',
            },
          });

          const elapsedMs = Math.round(performance.now() - fetchStartTime);
          latencyHistory.push(elapsedMs);
          if (latencyHistory.length > MAX_HISTORY) {
            latencyHistory.shift();
          }

          if (response.ok) {
            const contentLength = Number(response.headers.get('content-length'));
            const knownBytes = Number.isFinite(contentLength) && contentLength > 0 ? contentLength : undefined;
            cachedSizes.set(url, knownBytes || DEFAULT_SEGMENT_ESTIMATE_BYTES);
            await cache.put(url, response);
            return {
              url,
              status: 'cached',
              bytes: knownBytes,
              latencyMs: elapsedMs,
            };
          }
          return { url, status: 'http_error', code: response.status, latencyMs: elapsedMs };
        } catch (fetchErr) {
          const isAbort = fetchErr && fetchErr.name === 'AbortError';
          const elapsedMs = Math.round(performance.now() - fetchStartTime);
          if (!isAbort) {
            latencyHistory.push(elapsedMs);
            if (latencyHistory.length > MAX_HISTORY) latencyHistory.shift();
          }
          return { url, status: 'failed', error: String(fetchErr), latencyMs: elapsedMs };
        } finally {
          if (activeControllers.get(url) === controller) {
            activeControllers.delete(url);
          }
        }
      });

      const results = await Promise.all(prefetchPromises);
      await trimCache(cache);
      const updatedNetStats = calculateNetworkJitter();

      self.postMessage({
        type: 'completed',
        urls: urlsToFetch,
        results,
        bitrate,
        countFetched: results.length,
        networkStats: updatedNetStats,
      });
    } catch (err) {
      self.postMessage({ type: 'error', urls: urlsToFetch, error: String(err) });
    }
  }
};
`;

export interface PrefetchResult {
  url: string;
  status: 'hit' | 'cached' | 'http_error' | 'failed';
  bytes?: number;
  code?: number;
  error?: string;
  latencyMs?: number;
}

export interface NetworkJitterStats {
  avgLatencyMs: number;
  jitterMs: number;
  isHighJitter: boolean;
  recommendedCount: number;
}

export class HlsPrefetchWorkerService {
  private static readonly MAX_TRACKED_URLS = 60;
  private worker: Worker | null = null;
  private initAttempted = false;
  private activePrefetchedUrls = new Set<string>();
  private inFlightUrls = new Set<string>();
  private currentNetworkStats: NetworkJitterStats = {
    avgLatencyMs: 50,
    jitterMs: 0,
    isHighJitter: false,
    recommendedCount: 3,
  };

  private ensureWorker(): Worker | null {
    if (this.worker) return this.worker;
    if (this.initAttempted) return null;
    this.initAttempted = true;

    if (typeof window === 'undefined' || !window.Worker) {
      return null;
    }

    let workerUrl: string | null = null;
    try {
      const blob = new Blob([WORKER_CODE], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      this.worker = new Worker(workerUrl);
      URL.revokeObjectURL(workerUrl);
      workerUrl = null;

      this.worker.onmessage = (e) => {
        const { type, results, urls, networkStats, error } = e.data || {};

        if (networkStats) {
          this.currentNetworkStats = networkStats;
        }

        if (type === 'completed') {
          if (Array.isArray(urls)) {
            urls.forEach((u: string) => this.inFlightUrls.delete(u));
          }
          if (Array.isArray(results)) {
            results.forEach((r: PrefetchResult) => {
              this.inFlightUrls.delete(r.url);
              if (r.status === 'cached' || r.status === 'hit') {
                this.activePrefetchedUrls.delete(r.url);
                this.activePrefetchedUrls.add(r.url);
                while (this.activePrefetchedUrls.size > HlsPrefetchWorkerService.MAX_TRACKED_URLS) {
                  const oldest = this.activePrefetchedUrls.values().next().value;
                  if (oldest !== undefined) {
                    this.activePrefetchedUrls.delete(oldest);
                  } else {
                    break;
                  }
                }
              }
            });
          }
        } else if (type === 'skipped' || type === 'error') {
          if (Array.isArray(urls)) {
            urls.forEach((u: string) => this.inFlightUrls.delete(u));
          }
          if (type === 'error') {
            console.warn('[HlsPrefetchWorker] Worker error during prefetch:', error);
          }
        } else if (type === 'cancelled') {
          this.inFlightUrls.clear();
        }
      };
    } catch (err) {
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
      }
      console.warn('[HlsPrefetchWorker] Failed to create worker:', err);
    }

    return this.worker;
  }

  public getDynamicPreFetchCount(): number {
    return this.currentNetworkStats.recommendedCount || 3;
  }

  public getNetworkJitterStats(): NetworkJitterStats {
    return { ...this.currentNetworkStats };
  }

  public prefetchNextSegments(segmentUrls: string[], bitrate?: number, isHighBitrate = false) {
    if (segmentUrls.length === 0) return;
    const effectiveHighBitrate = isHighBitrate || (typeof bitrate === 'number' && bitrate >= 3000000);
    if (!effectiveHighBitrate) return;

    const dynamicTarget = this.getDynamicPreFetchCount();
    const uncollectedUrls = segmentUrls
      .filter((u) => !this.activePrefetchedUrls.has(u) && !this.inFlightUrls.has(u))
      .slice(0, dynamicTarget);
    if (uncollectedUrls.length === 0) return;

    const worker = this.ensureWorker();
    if (!worker) return;

    uncollectedUrls.forEach((u) => this.inFlightUrls.add(u));
    worker.postMessage({
      action: 'prefetch',
      segmentUrls: uncollectedUrls,
      bitrate: bitrate || 0,
      isHighBitrate,
      requestedCount: dynamicTarget,
    });
  }

  public cancelPrefetch() {
    this.inFlightUrls.clear();
    if (this.worker) {
      this.worker.postMessage({ action: 'cancel' });
    }
  }

  public clearPrefetchCache() {
    this.activePrefetchedUrls.clear();
    this.inFlightUrls.clear();
    if (this.worker) {
      this.worker.postMessage({ action: 'clear' });
    }
    if (typeof window !== 'undefined' && 'caches' in window) {
      caches.delete('sambavault-hls-prefetch-v1').catch((err) => {
        console.warn('[HlsPrefetchWorker] Failed deleting prefetch cache:', err);
      });
    }
  }

  public destroy() {
    this.cancelPrefetch();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initAttempted = false;
    this.clearPrefetchCache();
  }
}

export const hlsPrefetchWorkerService = new HlsPrefetchWorkerService();
