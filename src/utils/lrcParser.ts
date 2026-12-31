export interface ParsedLyricLine {
  index: number;
  timeSeconds: number | null;
  text: string;
}

export interface ParsedLyricsResult {
  isSynced: boolean;
  lines: ParsedLyricLine[];
}

const LYRICS_STORAGE_KEY = 'sambavault_track_lyrics_v1';
const TIMESTAMP_TAG_RE = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const METADATA_TAG_RE = /^\[(ar|ti|al|au|by|offset|re|ve):.*\]$/i;

function parseFractionToSeconds(frac: string | undefined): number {
  if (!frac) return 0;
  if (frac.length === 1) return Number(frac) / 10;
  if (frac.length === 2) return Number(frac) / 100;
  return Number(frac.slice(0, 3)) / 1000;
}

export function parseLrcLyrics(raw: string): ParsedLyricsResult {
  if (!raw || !raw.trim()) {
    return { isSynced: false, lines: [] };
  }

  const rawLines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const syncedEntries: Array<{ timeSeconds: number; text: string }> = [];
  const plainEntries: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (METADATA_TAG_RE.test(trimmed)) continue;

    TIMESTAMP_TAG_RE.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    while ((match = TIMESTAMP_TAG_RE.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const frac = parseFractionToSeconds(match[3]);
      if (Number.isFinite(mins) && Number.isFinite(secs)) {
        timestamps.push(mins * 60 + secs + frac);
      }
    }

    const strippedText = trimmed.replace(TIMESTAMP_TAG_RE, '').trim();
    if (timestamps.length > 0) {
      for (const ts of timestamps) {
        syncedEntries.push({
          timeSeconds: Math.round(ts * 1000) / 1000,
          text: strippedText || '♪',
        });
      }
    } else if (strippedText) {
      plainEntries.push(strippedText);
    }
  }

  if (syncedEntries.length > 0) {
    syncedEntries.sort((a, b) => a.timeSeconds - b.timeSeconds);
    return {
      isSynced: true,
      lines: syncedEntries.map((entry, index) => ({
        index,
        timeSeconds: entry.timeSeconds,
        text: entry.text,
      })),
    };
  }

  return {
    isSynced: false,
    lines: plainEntries.map((text, index) => ({
      index,
      timeSeconds: null,
      text,
    })),
  };
}

export function findActiveLyricIndex(lines: ParsedLyricLine[], currentTimeSeconds: number): number {
  if (!Array.isArray(lines) || lines.length === 0) return -1;
  let active = -1;
  const cursor = (Number.isFinite(currentTimeSeconds) ? currentTimeSeconds : 0) + 0.15;
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].timeSeconds;
    if (t === null) continue;
    if (t <= cursor) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function formatLyricTimestamp(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildLyricsTrackKey(albumOrMediaId: string, trackTitle?: string): string {
  const base = (albumOrMediaId || 'audio').trim().toLowerCase();
  const track = (trackTitle || 'default').trim().toLowerCase();
  return `${base}::${track}`;
}

function readLyricsMap(): Record<string, string> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(LYRICS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function loadTrackLyrics(trackKey: string): string {
  const map = readLyricsMap();
  return typeof map[trackKey] === 'string' ? map[trackKey] : '';
}

export function saveTrackLyrics(trackKey: string, text: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const map = readLyricsMap();
    const next: Record<string, string> = { ...map };
    if (text.trim()) {
      next[trackKey] = text;
    } else {
      delete next[trackKey];
    }
    const keys = Object.keys(next);
    if (keys.length > 150) {
      for (const oldKey of keys.slice(0, keys.length - 150)) {
        delete next[oldKey];
      }
    }
    localStorage.setItem(LYRICS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}
