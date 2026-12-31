export const SKIP_INTRO_SECONDS = 85;
export const SKIP_INTERVAL_OPTIONS = [5, 10, 15, 30] as const;
export type SkipIntervalSeconds = (typeof SKIP_INTERVAL_OPTIONS)[number];

const SKIP_INTERVAL_STORAGE_KEY = 'sambavault_skip_interval_sec_v1';

export function normalizeSkipIntervalSeconds(value: unknown): SkipIntervalSeconds {
  const num = Number(value);
  for (const opt of SKIP_INTERVAL_OPTIONS) {
    if (num === opt) return opt;
  }
  return 10;
}

export function loadSkipIntervalSeconds(): SkipIntervalSeconds {
  try {
    if (typeof localStorage === 'undefined') return 10;
    const raw = localStorage.getItem(SKIP_INTERVAL_STORAGE_KEY);
    if (!raw) return 10;
    return normalizeSkipIntervalSeconds(raw);
  } catch {
    return 10;
  }
}

export function saveSkipIntervalSeconds(seconds: number): SkipIntervalSeconds {
  const normalized = normalizeSkipIntervalSeconds(seconds);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SKIP_INTERVAL_STORAGE_KEY, String(normalized));
    }
  } catch {
    // ignore storage errors
  }
  return normalized;
}

export function computeSeekTarget(
  currentTime: number,
  deltaSeconds: number,
  durationSeconds?: number
): number {
  const safeCurrent = Number.isFinite(currentTime) && currentTime > 0 ? currentTime : 0;
  const max =
    typeof durationSeconds === 'number' && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? durationSeconds
      : Infinity;
  return Math.max(0, Math.min(max, safeCurrent + deltaSeconds));
}
