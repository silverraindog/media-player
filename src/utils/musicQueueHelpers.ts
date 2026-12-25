import { TrackMetadata } from '../types';

export type RepeatMode = 'off' | 'all' | 'one';

export interface MusicQueuePrefs {
  shuffle: boolean;
  repeatMode: RepeatMode;
}

export const MUSIC_QUEUE_PREFS_STORAGE_KEY = 'sambavault_music_queue_prefs_v1';

const DEFAULT_PREFS: MusicQueuePrefs = {
  shuffle: false,
  repeatMode: 'off',
};

export function getCryptoRandomFraction(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] / 0x100000000;
  }
  return 0.5;
}

export function sortAlbumTracks(tracks?: TrackMetadata[]): TrackMetadata[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  return [...tracks].sort(
    (a, b) => (a.discNumber || 1) - (b.discNumber || 1) || a.trackNumber - b.trackNumber
  );
}

export function getTrackKey(track: TrackMetadata): string {
  return `${track.discNumber || 1}:${track.trackNumber}:${track.title || ''}`;
}

export function buildTrackQueueOrder(
  count: number,
  shuffle: boolean,
  anchorIndex = 0,
  randomFn: () => number = getCryptoRandomFraction
): number[] {
  if (count <= 0) return [];
  const safeAnchor = Math.max(0, Math.min(count - 1, Math.floor(anchorIndex)));
  const sequential = Array.from({ length: count }, (_, idx) => idx);
  if (!shuffle || count <= 1) return sequential;

  const rest = sequential.filter((idx) => idx !== safeAnchor);
  for (let i = rest.length - 1; i > 0; i--) {
    const rand = Math.max(0, Math.min(0.999999999, randomFn()));
    const j = Math.floor(rand * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }
  return [safeAnchor, ...rest];
}

export function pickRandomTrackIndex(
  count: number,
  randomFn: () => number = getCryptoRandomFraction
): number {
  if (count <= 1) return 0;
  const rand = Math.max(0, Math.min(0.999999999, randomFn()));
  return Math.floor(rand * count);
}

export function cycleRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

export function getNextQueuePosition(
  currentPos: number,
  length: number,
  repeatMode: RepeatMode
): number | null {
  if (length <= 0) return null;
  if (currentPos + 1 < length) return currentPos + 1;
  if (repeatMode === 'all') return 0;
  return null;
}

export function getPreviousQueuePosition(
  currentPos: number,
  length: number,
  repeatMode: RepeatMode
): number | null {
  if (length <= 0) return null;
  if (currentPos - 1 >= 0) return currentPos - 1;
  if (repeatMode === 'all') return length - 1;
  return null;
}

export function loadMusicQueuePrefs(): MusicQueuePrefs {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(MUSIC_QUEUE_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<MusicQueuePrefs>;
    const repeatMode: RepeatMode =
      parsed.repeatMode === 'all' || parsed.repeatMode === 'one' || parsed.repeatMode === 'off'
        ? parsed.repeatMode
        : 'off';
    return {
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : false,
      repeatMode,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveMusicQueuePrefs(patch: Partial<MusicQueuePrefs>): MusicQueuePrefs {
  const next: MusicQueuePrefs = {
    ...loadMusicQueuePrefs(),
    ...patch,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(MUSIC_QUEUE_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
