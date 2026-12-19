/**
 * requestAnimationFrame-aligned batching and chunked frame scheduling utilities.
 * Coalesces high-frequency worker/sync/search updates so React commits at most once per frame.
 */

type RafHandle = number | ReturnType<typeof setTimeout>;

function scheduleFrame(cb: () => void): { handle: RafHandle; usedRaf: boolean } {
  if (
    typeof window !== 'undefined' &&
    typeof window.requestAnimationFrame === 'function' &&
    (typeof document === 'undefined' || document.visibilityState !== 'hidden')
  ) {
    return { handle: window.requestAnimationFrame(cb), usedRaf: true };
  }
  return { handle: setTimeout(cb, 16), usedRaf: false };
}

function cancelScheduledFrame(entry: { handle: RafHandle; usedRaf: boolean } | null): void {
  if (!entry) return;
  if (entry.usedRaf && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(entry.handle as number);
  } else {
    clearTimeout(entry.handle as ReturnType<typeof setTimeout>);
  }
}

export interface RafBatcher<T> {
  push: (item: T) => void;
  pushMany: (items: T[]) => void;
  flushNow: () => void;
  cancel: () => void;
  pendingCount: () => number;
}

export interface RafBatcherOptions {
  /** Maximum number of buffered items flushed per animation frame (0 = flush all queued). */
  maxPerFrame?: number;
  /** Minimum delay in ms between flushes when throttling heavy state commits. */
  minIntervalMs?: number;
}

/**
 * Buffers items and flushes them in batches synchronized with requestAnimationFrame.
 */
export function createRafBatcher<T>(
  onFlush: (batch: T[]) => void,
  options: RafBatcherOptions = {}
): RafBatcher<T> {
  const maxPerFrame = options.maxPerFrame && options.maxPerFrame > 0 ? options.maxPerFrame : 0;
  const minIntervalMs = options.minIntervalMs && options.minIntervalMs > 0 ? options.minIntervalMs : 0;

  let queue: T[] = [];
  let scheduled: { handle: RafHandle; usedRaf: boolean } | null = null;
  let lastFlushAt = 0;

  const flushTick = () => {
    scheduled = null;
    if (queue.length === 0) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (minIntervalMs > 0 && lastFlushAt > 0 && now - lastFlushAt < minIntervalMs) {
      scheduled = scheduleFrame(flushTick);
      return;
    }

    lastFlushAt = now;
    const batch = maxPerFrame > 0 && queue.length > maxPerFrame ? queue.splice(0, maxPerFrame) : queue.splice(0, queue.length);
    if (batch.length > 0) {
      onFlush(batch);
    }

    if (queue.length > 0 && !scheduled) {
      scheduled = scheduleFrame(flushTick);
    }
  };

  const ensureScheduled = () => {
    if (!scheduled) {
      scheduled = scheduleFrame(flushTick);
    }
  };

  return {
    push(item: T) {
      queue.push(item);
      ensureScheduled();
    },
    pushMany(items: T[]) {
      if (!items || items.length === 0) return;
      for (let i = 0; i < items.length; i++) {
        queue.push(items[i]);
      }
      ensureScheduled();
    },
    flushNow() {
      cancelScheduledFrame(scheduled);
      scheduled = null;
      if (queue.length === 0) return;
      const batch = queue.splice(0, queue.length);
      lastFlushAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      onFlush(batch);
    },
    cancel() {
      cancelScheduledFrame(scheduled);
      scheduled = null;
      queue = [];
    },
    pendingCount() {
      return queue.length;
    },
  };
}

export interface RafLatest<T> {
  schedule: (value: T) => void;
  flushNow: () => void;
  cancel: () => void;
}

/**
 * Coalesces high-frequency updates so only the latest value is delivered per animation frame.
 */
export function createRafLatest<T>(
  onFlush: (value: T) => void,
  minIntervalMs = 0
): RafLatest<T> {
  let hasValue = false;
  let latestValue!: T;
  let scheduled: { handle: RafHandle; usedRaf: boolean } | null = null;
  let lastFlushAt = 0;

  const flushTick = () => {
    scheduled = null;
    if (!hasValue) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (minIntervalMs > 0 && lastFlushAt > 0 && now - lastFlushAt < minIntervalMs) {
      scheduled = scheduleFrame(flushTick);
      return;
    }

    hasValue = false;
    lastFlushAt = now;
    onFlush(latestValue);
  };

  return {
    schedule(value: T) {
      latestValue = value;
      hasValue = true;
      if (!scheduled) {
        scheduled = scheduleFrame(flushTick);
      }
    },
    flushNow() {
      cancelScheduledFrame(scheduled);
      scheduled = null;
      if (!hasValue) return;
      hasValue = false;
      lastFlushAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      onFlush(latestValue);
    },
    cancel() {
      cancelScheduledFrame(scheduled);
      scheduled = null;
      hasValue = false;
    },
  };
}

/**
 * Awaits the next animation frame (falls back to a short timeout when tab is hidden or SSR).
 */
export function nextAnimationFrame(): Promise<void> {
  return new Promise<void>((resolve) => {
    scheduleFrame(resolve);
  });
}

/**
 * Processes an array in chunked slices yielding across animation frames so the UI never freezes.
 */
export async function processInRafChunks<T>(
  items: T[],
  chunkSize: number,
  onChunk: (slice: T[], startIndex: number, total: number) => void,
  signal?: AbortSignal
): Promise<boolean> {
  if (!Array.isArray(items) || items.length === 0) return true;
  const safeSize = Math.max(1, chunkSize);

  for (let i = 0; i < items.length; i += safeSize) {
    if (signal?.aborted) return false;
    onChunk(items.slice(i, i + safeSize), i, items.length);
    if (i + safeSize < items.length) {
      await nextAnimationFrame();
    }
  }
  return !signal?.aborted;
}
