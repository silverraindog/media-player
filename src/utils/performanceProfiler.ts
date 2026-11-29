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
