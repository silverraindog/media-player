import { MediaMetadata, MediaType } from '../types';
import {
  nextAnimationFrame,
} from '../utils/rafBatcher';
import type {
  MetadataSearchWorkerRequest,
  MetadataSearchWorkerResponse,
  WorkerBatchResultInput,
  WorkerDefectFlags,
  WorkerSearchableItem,
  WorkerSearchMatch,
} from '../workers/metadataSearch.worker';

const INDEX_CHUNK_SIZE = 350;
const IDLE_TERMINATE_MS = 45_000;

function toSearchableItem(m: MediaMetadata): WorkerSearchableItem {
  return {
    id: m.id,
    title: m.title,
    originalTitle: m.originalTitle,
    year: m.year,
    type: m.type,
    overview: m.overview,
    posterUrl: m.posterUrl,
    genres: Array.isArray(m.genres) ? m.genres : undefined,
    rating: m.rating,
    status: m.status,
    path: m.path,
    folderPath: m.folderPath,
    recommendedFolderStructure: m.recommendedFolderStructure,
  };
}

class MetadataSearchWorkerClient {
  private worker: Worker | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private nextRequestId = 1;
  private currentIndexGen = 0;

  private searchResolvers = new Map<
    number,
    { resolve: (matches: WorkerSearchMatch[]) => void; reject: (err: Error) => void }
  >();
  private batchMatchResolvers = new Map<
    number,
    { resolve: (matched: Array<{ id: string; resultIndex: number }>) => void; reject: (err: Error) => void }
  >();
  private defectTasks = new Map<
    number,
    {
      onChunk: (flags: WorkerDefectFlags[], processed: number, total: number) => void;
      resolve: () => void;
      reject: (err: Error) => void;
    }
  >();
  private indexReadyResolvers = new Map<
    number,
    { resolve: (totalIndexed: number) => void; reject: (err: Error) => void }
  >();

  public isSupported(): boolean {
    return typeof window !== 'undefined' && typeof Worker !== 'undefined';
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer();
    if (!this.worker) return;
    if (
      this.searchResolvers.size > 0 ||
      this.batchMatchResolvers.size > 0 ||
      this.defectTasks.size > 0 ||
      this.indexReadyResolvers.size > 0
    ) {
      return;
    }
    this.idleTimer = setTimeout(() => {
      if (
        this.searchResolvers.size === 0 &&
        this.batchMatchResolvers.size === 0 &&
        this.defectTasks.size === 0 &&
        this.indexReadyResolvers.size === 0
      ) {
        this.terminate();
      }
    }, IDLE_TERMINATE_MS);
  }

  private ensureWorker(): Worker | null {
    if (!this.isSupported()) return null;
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(new URL('../workers/metadataSearch.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<MetadataSearchWorkerResponse>) => {
        this.handleMessage(event.data);
      };
      worker.onerror = (err) => {
        const error = new Error(err?.message || 'Metadata search worker crashed');
        this.rejectAll(error);
        this.terminate();
      };
      this.worker = worker;
      return worker;
    } catch {
      this.worker = null;
      return null;
    }
  }

  private handleMessage(msg: MetadataSearchWorkerResponse): void {
    if (!msg) return;
    switch (msg.type) {
      case 'INDEX_READY': {
        const pending = this.indexReadyResolvers.get(msg.generation);
        if (pending) {
          this.indexReadyResolvers.delete(msg.generation);
          pending.resolve(msg.totalIndexed);
        }
        this.scheduleIdleShutdown();
        break;
      }

      case 'SEARCH_RESULT': {
        const pending = this.searchResolvers.get(msg.requestId);
        if (pending) {
          this.searchResolvers.delete(msg.requestId);
          pending.resolve(msg.matches);
        }
        this.scheduleIdleShutdown();
        break;
      }

      case 'MATCH_BATCH_RESULT': {
        const pending = this.batchMatchResolvers.get(msg.requestId);
        if (pending) {
          this.batchMatchResolvers.delete(msg.requestId);
          pending.resolve(msg.matched);
        }
        this.scheduleIdleShutdown();
        break;
      }

      case 'DEFECTS_CHUNK': {
        const task = this.defectTasks.get(msg.requestId);
        if (task) {
          task.onChunk(msg.flags, msg.processed, msg.total);
        }
        break;
      }

      case 'DEFECTS_COMPLETE': {
        const task = this.defectTasks.get(msg.requestId);
        if (task) {
          this.defectTasks.delete(msg.requestId);
          task.resolve();
        }
        this.scheduleIdleShutdown();
        break;
      }

      case 'ERROR': {
        if (msg.requestId !== undefined) {
          const err = new Error(msg.error);
          this.searchResolvers.get(msg.requestId)?.reject(err);
          this.searchResolvers.delete(msg.requestId);
          this.batchMatchResolvers.get(msg.requestId)?.reject(err);
          this.batchMatchResolvers.delete(msg.requestId);
          this.defectTasks.get(msg.requestId)?.reject(err);
          this.defectTasks.delete(msg.requestId);
        }
        this.scheduleIdleShutdown();
        break;
      }
    }
  }

  private rejectAll(error: Error): void {
    for (const p of this.searchResolvers.values()) p.reject(error);
    this.searchResolvers.clear();
    for (const p of this.batchMatchResolvers.values()) p.reject(error);
    this.batchMatchResolvers.clear();
    for (const p of this.defectTasks.values()) p.reject(error);
    this.defectTasks.clear();
    for (const p of this.indexReadyResolvers.values()) p.reject(error);
    this.indexReadyResolvers.clear();
  }

  private post(msg: MetadataSearchWorkerRequest): void {
    this.worker?.postMessage(msg);
  }

  public async indexLibraryChunked(
    items: MediaMetadata[],
    signal?: AbortSignal
  ): Promise<number | null> {
    const worker = this.ensureWorker();
    if (!worker || signal?.aborted) return null;

    this.clearIdleTimer();
    const generation = ++this.currentIndexGen;
    this.post({ type: 'INDEX_BEGIN', generation, replace: true });

    const readyPromise = new Promise<number>((resolve, reject) => {
      this.indexReadyResolvers.set(generation, { resolve, reject });
    });

    for (let i = 0; i < items.length; i += INDEX_CHUNK_SIZE) {
      if (signal?.aborted || generation !== this.currentIndexGen) {
        this.indexReadyResolvers.delete(generation);
        return null;
      }
      const slice = items.slice(i, i + INDEX_CHUNK_SIZE);
      const compactSlice: WorkerSearchableItem[] = [];
      for (let j = 0; j < slice.length; j++) {
        const it = slice[j];
        if (it && it.title) {
          compactSlice.push(toSearchableItem(it));
        }
      }
      if (compactSlice.length > 0) {
        this.post({ type: 'INDEX_CHUNK', generation, items: compactSlice });
      }
      if (i + INDEX_CHUNK_SIZE < items.length) {
        await nextAnimationFrame();
      }
    }

    if (signal?.aborted || generation !== this.currentIndexGen) {
      this.indexReadyResolvers.delete(generation);
      return null;
    }

    this.post({ type: 'INDEX_COMMIT', generation });
    return readyPromise.catch(() => null);
  }

  public async search(
    query: string,
    preferredType: MediaType | 'all' = 'all',
    maxResults = 10,
    signal?: AbortSignal
  ): Promise<WorkerSearchMatch[] | null> {
    const worker = this.ensureWorker();
    if (!worker || signal?.aborted) return null;

    this.clearIdleTimer();
    const requestId = this.nextRequestId++;

    return new Promise<WorkerSearchMatch[] | null>((resolve) => {
      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        if (this.searchResolvers.has(requestId)) {
          this.searchResolvers.delete(requestId);
          this.post({ type: 'CANCEL_SEARCH', requestId });
          resolve(null);
        }
        cleanup();
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      this.searchResolvers.set(requestId, {
        resolve: (matches) => {
          cleanup();
          resolve(matches);
        },
        reject: () => {
          cleanup();
          resolve(null);
        },
      });

      this.post({
        type: 'SEARCH',
        requestId,
        query,
        preferredType,
        maxResults,
      });
    });
  }

  public async matchBatchResults(
    library: MediaMetadata[],
    results: WorkerBatchResultInput[]
  ): Promise<Array<{ id: string; resultIndex: number }> | null> {
    const worker = this.ensureWorker();
    if (!worker) return null;

    this.clearIdleTimer();
    const requestId = this.nextRequestId++;
    const libraryKeys = library.map((m) => ({ id: m.id, title: m.title }));

    return new Promise<Array<{ id: string; resultIndex: number }> | null>((resolve) => {
      this.batchMatchResolvers.set(requestId, {
        resolve: (matched) => resolve(matched),
        reject: () => resolve(null),
      });
      this.post({
        type: 'MATCH_BATCH_RESULTS',
        requestId,
        libraryKeys,
        results,
      });
    });
  }

  public async classifyDefectsChunked(
    items: MediaMetadata[],
    onChunk: (flags: WorkerDefectFlags[], processed: number, total: number) => void,
    signal?: AbortSignal,
    chunkSize = 250
  ): Promise<boolean> {
    const worker = this.ensureWorker();
    if (!worker || signal?.aborted) return false;

    this.clearIdleTimer();
    const requestId = this.nextRequestId++;
    const payloadItems = items.map(toSearchableItem);

    return new Promise<boolean>((resolve) => {
      const cleanup = () => {
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        this.defectTasks.delete(requestId);
        cleanup();
        resolve(false);
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });

      this.defectTasks.set(requestId, {
        onChunk: (flags, processed, total) => {
          if (!signal?.aborted) {
            onChunk(flags, processed, total);
          }
        },
        resolve: () => {
          cleanup();
          resolve(true);
        },
        reject: () => {
          cleanup();
          resolve(false);
        },
      });

      this.post({
        type: 'CLASSIFY_DEFECTS',
        requestId,
        items: payloadItems,
        chunkSize,
      });
    });
  }

  public terminate(): void {
    this.clearIdleTimer();
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch (err) {
        console.warn('[MetadataSearchWorkerClient] Failed terminating worker:', err);
      }
      this.worker = null;
    }
  }
}

export const metadataSearchWorkerClient = new MetadataSearchWorkerClient();
