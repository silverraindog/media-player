import type { ProfilerOnRenderCallback } from 'react';
import { logger } from './loggerService';

export const MAIN_THREAD_FRAME_BUDGET_MS = 16;
const RAF_FRAME_BUDGET_MS = 16.7;
const MAX_SLOW_TASK_RECORDS = 120;

export type SlowTaskSource =
  | 'sync-task'
  | 'navigation'
  | 'react-commit'
  | 'raf-frame-drop'
  | 'longtask-observer'
  | 'long-animation-frame';

export interface SlowTaskRecord {
  id: string;
  timestamp: string;
  scope: string;
  taskName: string;
  source: SlowTaskSource;
  durationMs: number;
  thresholdMs: number;
  phase?: 'mount' | 'update' | 'nested-update' | string;
  metadata?: Record<string, unknown>;
}

interface ProfilerGlobalHandle {
  getSlowTasks: () => SlowTaskRecord[];
  clearSlowTasks: () => void;
  getThresholdMs: () => number;
}

declare global {
  interface Window {
    MainThreadPerformanceProfiler: ProfilerGlobalHandle;
    __SAMBAVAULT_PERF_PROFILER__?: ProfilerGlobalHandle;
  }
}

export interface NavigationTraceHandle {
  endSync: (extraMetadata?: Record<string, unknown>) => void;
  end: (extraMetadata?: Record<string, unknown>) => void;
}

class MainThreadPerformanceProfiler {
  private slowTasks: SlowTaskRecord[] = [];
  private activeScopes = new Map<string, number>();

  constructor() {
    if (typeof window !== 'undefined') {
      const handle: ProfilerGlobalHandle = {
        getSlowTasks: () => this.getSlowTasks(),
        clearSlowTasks: () => this.clearSlowTasks(),
        getThresholdMs: () => MAIN_THREAD_FRAME_BUDGET_MS,
      };
      window.MainThreadPerformanceProfiler = handle;
      window.__SAMBAVAULT_PERF_PROFILER__ = handle;
    }
  }

  public getSlowTasks(): SlowTaskRecord[] {
    return [...this.slowTasks];
  }

  public clearSlowTasks(): void {
    this.slowTasks = [];
  }

  private recordSlowTask(entry: Omit<SlowTaskRecord, 'id' | 'timestamp'>): void {
    const record: SlowTaskRecord = {
      ...entry,
      id: `perf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };

    this.slowTasks.push(record);
    if (this.slowTasks.length > MAX_SLOW_TASK_RECORDS) {
      this.slowTasks.splice(0, this.slowTasks.length - MAX_SLOW_TASK_RECORDS);
    }

    if (record.durationMs >= MAIN_THREAD_FRAME_BUDGET_MS * 3) {
      logger.debug(
        `Slow ${record.source} in ${record.scope}/${record.taskName}: ${record.durationMs.toFixed(1)}ms`,
        'System',
        record.metadata
      );
    }
  }

  public createReactProfilerCallback(scope: string): ProfilerOnRenderCallback {
    return (id, phase, actualDuration) => {
      if (actualDuration > MAIN_THREAD_FRAME_BUDGET_MS) {
        this.recordSlowTask({
          scope,
          taskName: id,
          source: 'react-commit',
          durationMs: actualDuration,
          thresholdMs: MAIN_THREAD_FRAME_BUDGET_MS,
          phase,
        });
      }
    };
  }

  public profileSyncTask<T>(
    scope: string,
    taskName: string,
    fn: () => T,
    metadata?: Record<string, unknown>
  ): T {
    const start = performance.now();
    try {
      return fn();
    } finally {
      const durationMs = performance.now() - start;
      if (durationMs > MAIN_THREAD_FRAME_BUDGET_MS) {
        this.recordSlowTask({
          scope,
          taskName,
          source: 'sync-task',
          durationMs,
          thresholdMs: MAIN_THREAD_FRAME_BUDGET_MS,
          metadata,
        });
      }
    }
  }

  public traceNavigation(
    scope: string,
    taskName: string,
    metadata?: Record<string, unknown>
  ): NavigationTraceHandle {
    const start = performance.now();
    let ended = false;

    const finish = (extraMetadata?: Record<string, unknown>) => {
      if (ended) return;
      ended = true;
      const durationMs = performance.now() - start;
      if (durationMs > MAIN_THREAD_FRAME_BUDGET_MS) {
        this.recordSlowTask({
          scope,
          taskName,
          source: 'navigation',
          durationMs,
          thresholdMs: MAIN_THREAD_FRAME_BUDGET_MS,
          metadata: extraMetadata ? { ...metadata, ...extraMetadata } : metadata,
        });
      }
    };

    return {
      endSync: finish,
      end: finish,
    };
  }

  public startScopeMonitor(scope: string): () => void {
    const count = this.activeScopes.get(scope) || 0;
    this.activeScopes.set(scope, count + 1);

    if (typeof window === 'undefined') {
      return () => {
        const current = this.activeScopes.get(scope) || 1;
        if (current <= 1) this.activeScopes.delete(scope);
        else this.activeScopes.set(scope, current - 1);
      };
    }

    let longTaskObserver: PerformanceObserver | null = null;

    if (typeof PerformanceObserver !== 'undefined') {
      try {
        const supported = PerformanceObserver.supportedEntryTypes || [];
        const entryTypes: string[] = [];
        if (supported.includes('longtask')) entryTypes.push('longtask');
        if (supported.includes('long-animation-frame')) entryTypes.push('long-animation-frame');

        if (entryTypes.length > 0) {
          longTaskObserver = new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              if (entry.duration > MAIN_THREAD_FRAME_BUDGET_MS * 2) {
                this.recordSlowTask({
                  scope,
                  taskName: entry.name || entry.entryType || 'longtask',
                  source:
                    entry.entryType === 'long-animation-frame'
                      ? 'long-animation-frame'
                      : 'longtask-observer',
                  durationMs: entry.duration,
                  thresholdMs: MAIN_THREAD_FRAME_BUDGET_MS,
                });
              }
            }
          });
          longTaskObserver.observe({ entryTypes });
        }
      } catch {
        longTaskObserver = null;
      }
    }

    return () => {
      if (longTaskObserver) {
        try {
          longTaskObserver.disconnect();
        } catch (err) {
          console.warn('[performanceProfiler] Failed disconnecting longTaskObserver:', err);
        }
        longTaskObserver = null;
      }
      const current = this.activeScopes.get(scope) || 1;
      if (current <= 1) this.activeScopes.delete(scope);
      else this.activeScopes.set(scope, current - 1);
    };
  }
}

export const mainThreadProfiler = new MainThreadPerformanceProfiler();
