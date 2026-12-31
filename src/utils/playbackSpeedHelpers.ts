export const PLAYBACK_SPEED_MIN = 0.25;
export const PLAYBACK_SPEED_MAX = 4.0;
export const PLAYBACK_SPEED_PRESETS: ReadonlyArray<number> = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export function clampPlaybackSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  const clamped = Math.max(PLAYBACK_SPEED_MIN, Math.min(PLAYBACK_SPEED_MAX, speed));
  return Math.round(clamped * 100) / 100;
}

export function formatPlaybackSpeed(speed: number): string {
  const safe = clampPlaybackSpeed(speed);
  if (Number.isInteger(safe)) return `${safe.toFixed(1)}×`;
  return `${safe.toString()}×`;
}

export function stepPlaybackSpeed(current: number, direction: 'slower' | 'faster'): number {
  const safe = clampPlaybackSpeed(current);
  if (direction === 'faster') {
    const next = PLAYBACK_SPEED_PRESETS.find((p) => p > safe + 0.01);
    return next ?? PLAYBACK_SPEED_MAX;
  }
  const slower = [...PLAYBACK_SPEED_PRESETS].reverse().find((p) => p < safe - 0.01);
  return slower ?? PLAYBACK_SPEED_MIN;
}
