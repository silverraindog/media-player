import { MediaMetadata, MediaScanExtensionConfig, SambaShareNode } from '../types';
import { normalizeFranchiseHierarchy } from '../utils/franchiseHierarchy';
import {
  DEFAULT_MEDIA_SCAN_CONFIG,
  detectMediaType,
  extractMediaFromNodeEntries,
  flattenTreeToEntries,
  mergeMediaMetadataIntoMap,
  NodeExtractionTaskEntry,
  parseTitleAndYear,
} from '../utils/mediaParserCore';
import { createRafLatest, nextAnimationFrame, processInRafChunks } from '../utils/rafBatcher';
import type { RawScannedItemInput, ScannerWorkerRequest, ScannerWorkerResponse } from './mediaScanner.worker';

export interface WorkerPoolProgress {
  processedNodes: number;
  totalNodes: number;
  completedChunks: number;
  totalChunks: number;
  activeWorkers: number;
  discoveredCount: number;
}

export interface WorkerPoolStats {
  poolSize: number;
  activeWorkers: number;
  queuedTasks: number;
  totalTasksCompleted: number;
  isSupported: boolean;
}

interface PooledWorker {
  id: number;
  worker: Worker;
  busy: boolean;
  currentRequestId: number | null;
}

interface QueuedTask {
  request: ScannerWorkerRequest;
  resolve: (response: ScannerWorkerResponse) => void;
  reject: (err: Error) => void;
}

const IDLE_TERMINATE_MS = 30_000;

class MediaScannerWorkerPool {
  private workers: PooledWorker[] = [];
  private taskQueue: QueuedTask[] = [];
  private pendingResolvers = new Map<
    number,
    { workerSlot: PooledWorker; resolve: (res: ScannerWorkerResponse) => void; reject: (err: Error) => void }
  >();
  private nextRequestId = 1;
  private totalTasksCompleted = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly maxWorkers: number;

  constructor() {
    const hwConcurrency =
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : 4;
    this.maxWorkers = Math.min(4, Math.max(2, hwConcurrency - 1));
  }

  public isSupported(): boolean {
    return typeof window !== 'undefined' && typeof Worker !== 'undefined';
  }

  public getStats(): WorkerPoolStats {
    return {
      poolSize: this.maxWorkers,
      activeWorkers: this.workers.filter((w) => w.busy).length,
      queuedTasks: this.taskQueue.length,
      totalTasksCompleted: this.totalTasksCompleted,
      isSupported: this.isSupported(),
    };
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private scheduleIdleShutdown(): void {
    this.clearIdleTimer();
    if (this.workers.length === 0) return;
    if (this.taskQueue.length > 0 || this.pendingResolvers.size > 0) return;

    this.idleTimer = setTimeout(() => {
      if (this.taskQueue.length === 0 && this.pendingResolvers.size === 0) {
        this.terminateAll();
      }
    }, IDLE_TERMINATE_MS);
  }

  private spawnWorkerIfNeeded(): PooledWorker | null {
    if (!this.isSupported()) return null;
    const idleSlot = this.workers.find((w) => !w.busy);
    if (idleSlot) return idleSlot;

    if (this.workers.length < this.maxWorkers) {
      try {
        const worker = new Worker(
          new URL('./mediaScanner.worker.ts', import.meta.url),
          {
            type: 'module',
          }
        );
        const slot: PooledWorker = {
          id: this.workers.length + 1,
          worker,
          busy: false,
          currentRequestId: null,
        };

        worker.onmessage = (event: MessageEvent<ScannerWorkerResponse>) => {
          const response = event.data;
          const pending = this.pendingResolvers.get(response.id);
          if (!pending) return;

          this.pendingResolvers.delete(response.id);
          pending.workerSlot.busy = false;
          pending.workerSlot.currentRequestId = null;
          this.totalTasksCompleted += 1;

          if (response.ok) {
            pending.resolve(response);
          } else {
            const errMsg = 'error' in response ? response.error : undefined;
            pending.reject(new Error(errMsg || 'Worker processing error'));
          }

          this.pumpQueue();
        };

        worker.onerror = (err) => {
          const reqId = slot.currentRequestId;
          slot.busy = false;
          slot.currentRequestId = null;
          if (reqId !== null) {
            const pending = this.pendingResolvers.get(reqId);
            if (pending) {
              this.pendingResolvers.delete(reqId);
              pending.reject(new Error(err?.message || 'Worker crashed during media scan'));
            }
          }
          // Remove broken worker slot and pump queue
          this.workers = this.workers.filter((w) => w !== slot);
          try {
            worker.terminate();
          } catch (termErr) {
            console.warn('[MediaScannerWorkerPool] Failed terminating errored worker:', termErr);
          }
          this.pumpQueue();
        };

        this.workers.push(slot);
        return slot;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`Failed to create media scanner worker: ${message}`);
      }
    }

    return null;
  }

  private pumpQueue(): void {
    while (this.taskQueue.length > 0) {
      let slot: PooledWorker | null;
      try {
        slot = this.spawnWorkerIfNeeded();
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        this.terminateAll(error);
        return;
      }
      if (!slot) break;

      const task = this.taskQueue.shift()!;
      slot.busy = true;
      slot.currentRequestId = task.request.id;
      this.pendingResolvers.set(task.request.id, {
        workerSlot: slot,
        resolve: task.resolve,
        reject: task.reject,
      });
      try {
        slot.worker.postMessage(task.request);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.terminateAll(new Error(`Failed to send media scanner task to worker: ${message}`));
        return;
      }
    }

    this.scheduleIdleShutdown();
  }

  private enqueueRequest(request: ScannerWorkerRequest): Promise<ScannerWorkerResponse> {
    this.clearIdleTimer();
    return new Promise((resolve, reject) => {
      this.taskQueue.push({ request, resolve, reject });
      this.pumpQueue();
    });
  }

  public terminateAll(error: Error = new Error('Worker pool terminated')): void {
    this.clearIdleTimer();
    for (const slot of this.workers) {
      try {
        slot.worker.terminate();
      } catch (termErr) {
        console.warn('[MediaScannerWorkerPool] Failed terminating worker during shutdown:', termErr);
      }
    }
    this.workers = [];
    for (const pending of this.pendingResolvers.values()) {
      pending.reject(error);
    }
    this.pendingResolvers.clear();
    while (this.taskQueue.length > 0) {
      const t = this.taskQueue.shift();
      t?.reject(error);
    }
  }

  /**
   * Flattens a Samba tree into worker task entries while yielding across animation frames for large trees.
   */
  private async flattenTreeToEntriesChunked(nodes: SambaShareNode[]): Promise<NodeExtractionTaskEntry[]> {
    const result: NodeExtractionTaskEntry[] = [];
    const stack: Array<{ node: SambaShareNode; parentPath: string }> = [];
    for (let i = nodes.length - 1; i >= 0; i--) {
      stack.push({ node: nodes[i], parentPath: '' });
    }

    const YIELD_EVERY = 500;
    let ops = 0;

    while (stack.length > 0) {
      const current = stack.pop()!;
      const { node, parentPath: pPath } = current;
      const fullPath = node.path || (pPath ? `${pPath}/${node.name}` : node.name);

      const shallowNode: SambaShareNode =
        node.type === 'folder' && node.children
          ? {
              ...node,
              children: node.children.map((c) => ({ ...c, children: undefined })),
            }
          : { ...node, children: undefined };

      result.push({ node: shallowNode, parentPath: pPath });

      if (node.children && node.children.length > 0) {
        for (let i = node.children.length - 1; i >= 0; i--) {
          stack.push({ node: node.children[i], parentPath: fullPath });
        }
      }

      if (++ops >= YIELD_EVERY && stack.length > 0) {
        ops = 0;
        await nextAnimationFrame();
      }
    }

    return result;
  }

  /**
   * Converts raw flat scan results into a nested SambaShareNode[] tree off the main thread,
   * with a chunked requestAnimationFrame fallback when workers are unavailable.
   */
  public async buildTreeFromItemsWithWorker(
    items: RawScannedItemInput[],
    effectivePrefix: string
  ): Promise<{ roots: SambaShareNode[]; fileCount: number; folderCount: number }> {
    if (!Array.isArray(items) || items.length === 0) {
      return { roots: [], fileCount: 0, folderCount: 0 };
    }

    if (this.isSupported() && items.length >= 150) {
      try {
        const reqId = this.nextRequestId++;
        const response = await this.enqueueRequest({
          id: reqId,
          type: 'BUILD_TREE_FROM_ITEMS',
          payload: { items, effectivePrefix },
        });
        if (response.ok && response.type === 'BUILD_TREE_RESULT') {
          return {
            roots: response.roots,
            fileCount: response.fileCount,
            folderCount: response.folderCount,
          };
        }
      } catch {
        // Fall through to chunked rAF fallback
      }
    }

    const nodeMap = new Map<string, SambaShareNode>();
    const roots: SambaShareNode[] = [];
    let fileCount = 0;
    let folderCount = 0;

    const ensureFolderPath = (segments: string[], fullPathPrefix: string) => {
      let parentList = roots;
      let accRel = '';
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        accRel = accRel ? `${accRel}/${seg}` : seg;
        let folderNode = nodeMap.get(accRel);
        if (!folderNode) {
          folderNode = {
            id: `folder-${accRel.replace(/[^a-zA-Z0-9]/g, '-')}`,
            name: seg,
            path: fullPathPrefix ? `${fullPathPrefix}/${accRel}` : accRel,
            type: 'folder',
            children: [],
          };
          nodeMap.set(accRel, folderNode);
          parentList.push(folderNode);
        }
        if (!folderNode.children) folderNode.children = [];
        parentList = folderNode.children;
      }
      return parentList;
    };

    await processInRafChunks(items, 400, (slice) => {
      for (let i = 0; i < slice.length; i++) {
        const item = slice[i];
        const cleanRel = (item.rel_path || item.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanRel) continue;
        const parts = cleanRel.split('/').filter(Boolean);
        if (item.is_dir) {
          folderCount++;
          ensureFolderPath(parts, effectivePrefix);
        } else {
          fileCount++;
          const parentSegments = parts.slice(0, -1);
          const targetList = parentSegments.length > 0 ? ensureFolderPath(parentSegments, effectivePrefix) : roots;
          targetList.push({
            id: `file-${cleanRel.replace(/[^a-zA-Z0-9]/g, '-')}`,
            name: item.name || parts[parts.length - 1],
            path: item.path || `${effectivePrefix}/${cleanRel}`,
            type: 'file',
            size: item.size_str,
          });
        }
      }
    });

    return { roots, fileCount, folderCount };
  }

  /**
   * Distributes flattened Samba tree node extraction across the Web Worker pool in parallel chunks
   * and merges results cleanly back into deduplicated MediaMetadata[] with rAF-batched progress updates.
   */
  public async extractMediaFromTreeWithPool(
    nodes: SambaShareNode[],
    config: MediaScanExtensionConfig = DEFAULT_MEDIA_SCAN_CONFIG,
    onProgress?: (progress: WorkerPoolProgress) => void
  ): Promise<MediaMetadata[]> {
    if (!nodes || nodes.length === 0) return [];

    const normalizedNodes = normalizeFranchiseHierarchy(nodes);
    const allEntries: NodeExtractionTaskEntry[] =
      normalizedNodes.length > 20
        ? await this.flattenTreeToEntriesChunked(normalizedNodes)
        : flattenTreeToEntries(normalizedNodes);
    if (allEntries.length === 0) return [];

    const rafProgress = onProgress ? createRafLatest<WorkerPoolProgress>(onProgress) : null;

    // For tiny trees (< 40 nodes), extract directly in one fast call without worker overhead
    if (!this.isSupported() || allEntries.length < 40) {
      const items = extractMediaFromNodeEntries(allEntries, config);
      rafProgress?.schedule({
        processedNodes: allEntries.length,
        totalNodes: allEntries.length,
        completedChunks: 1,
        totalChunks: 1,
        activeWorkers: 1,
        discoveredCount: items.length,
      });
      rafProgress?.flushNow();
      return items;
    }

    // Partition entries into balanced chunks across worker pool (aiming for ~2-4 chunks per worker)
    const targetChunks = Math.min(allEntries.length, Math.max(this.maxWorkers * 2, Math.ceil(allEntries.length / 80)));
    const chunkSize = Math.max(25, Math.ceil(allEntries.length / targetChunks));
    const chunks: NodeExtractionTaskEntry[][] = [];
    for (let i = 0; i < allEntries.length; i += chunkSize) {
      chunks.push(allEntries.slice(i, i + chunkSize));
    }

    const mergedMap = new Map<string, MediaMetadata>();
    let completedChunks = 0;
    let processedNodes = 0;

    try {
      const promises = chunks.map(async (chunk) => {
        const reqId = this.nextRequestId++;
        const response = await this.enqueueRequest({
          id: reqId,
          type: 'EXTRACT_NODES_CHUNK',
          payload: {
            entries: chunk,
            config,
          },
        });

        if (response.ok && response.type === 'EXTRACT_RESULT') {
          for (const item of response.items) {
            mergeMediaMetadataIntoMap(mergedMap, item);
          }
          processedNodes += response.processedCount;
        }
        completedChunks += 1;
        rafProgress?.schedule({
          processedNodes,
          totalNodes: allEntries.length,
          completedChunks,
          totalChunks: chunks.length,
          activeWorkers: Math.min(this.maxWorkers, chunks.length),
          discoveredCount: mergedMap.size,
        });
      });

      await Promise.all(promises);
      rafProgress?.flushNow();
      return Array.from(mergedMap.values());
    } catch {
      // Safe fallback to chunked requestAnimationFrame main-thread extraction if worker fails (e.g. CSP restrictions)
      const fallbackMap = new Map<string, MediaMetadata>();
      for (let i = 0; i < chunks.length; i++) {
        const items = extractMediaFromNodeEntries(chunks[i], config);
        for (const item of items) {
          mergeMediaMetadataIntoMap(fallbackMap, item);
        }
        rafProgress?.schedule({
          processedNodes: Math.min(allEntries.length, (i + 1) * chunkSize),
          totalNodes: allEntries.length,
          completedChunks: i + 1,
          totalChunks: chunks.length,
          activeWorkers: 1,
          discoveredCount: fallbackMap.size,
        });
        await nextAnimationFrame();
      }
      rafProgress?.flushNow();
      return Array.from(fallbackMap.values());
    }
  }

  /**
   * Parses large batches of raw scanned file paths / file names in parallel across the Web Worker pool.
   */
  public async parseRawFilesWithPool(
    files: RawScannedItemInput[],
    effectivePrefix: string = ''
  ): Promise<
    Array<{
      path: string;
      name: string;
      title: string;
      year: number;
      season?: number;
      episode?: number;
      mediaType: 'movie' | 'series' | 'album';
    }>
  > {
    if (!files || files.length === 0) return [];

    const parseLocally = (batch: RawScannedItemInput[]) =>
      batch.map((item) => {
        const cleanRel = (item.rel_path || item.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const fullPath = item.path || (effectivePrefix ? `${effectivePrefix}/${cleanRel}` : cleanRel);
        const name = item.name || cleanRel.split('/').pop() || cleanRel;
        const parsed = parseTitleAndYear(name);
        const mediaType = detectMediaType(fullPath);
        return {
          path: fullPath,
          name,
          title: parsed.title,
          year: parsed.year,
          season: parsed.season,
          episode: parsed.episode,
          mediaType,
        };
      });

    if (!this.isSupported() || files.length < 40) {
      return parseLocally(files);
    }

    const chunkSize = Math.max(40, Math.ceil(files.length / (this.maxWorkers * 2)));
    const chunks: RawScannedItemInput[][] = [];
    for (let i = 0; i < files.length; i += chunkSize) {
      chunks.push(files.slice(i, i + chunkSize));
    }

    try {
      const results = await Promise.all(
        chunks.map(async (chunk) => {
          const reqId = this.nextRequestId++;
          const response = await this.enqueueRequest({
            id: reqId,
            type: 'PARSE_RAW_FILES_CHUNK',
            payload: {
              files: chunk,
              effectivePrefix,
            },
          });
          if (response.ok && response.type === 'PARSE_RAW_RESULT') {
            return response.parsedEntries;
          }
          return parseLocally(chunk);
        })
      );
      return results.flat();
    } catch {
      return parseLocally(files);
    }
  }
}

export const mediaScannerWorkerPool = new MediaScannerWorkerPool();
