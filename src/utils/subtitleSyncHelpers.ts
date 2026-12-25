export const MIN_SUBTITLE_OFFSET_MS = -10000;
export const MAX_SUBTITLE_OFFSET_MS = 10000;
export const SUBTITLE_OFFSET_STEP_MS = 250;

export interface CueWithOriginals {
  startTime: number;
  endTime: number;
  originalStartTime?: number;
  originalEndTime?: number;
}

export interface TrackWithOptionalCues {
  cues?: ArrayLike<CueWithOriginals> | null;
}

export function clampSubtitleOffsetMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Math.max(MIN_SUBTITLE_OFFSET_MS, Math.min(MAX_SUBTITLE_OFFSET_MS, Math.round(ms)));
}

export function formatSubtitleOffsetSeconds(ms: number): string {
  const clamped = clampSubtitleOffsetMs(ms);
  const secs = clamped / 1000;
  const sign = secs > 0 ? '+' : '';
  return `${sign}${secs.toFixed(2)}s`;
}

export function applySubtitleOffsetToTrack(
  track: TrackWithOptionalCues | null | undefined,
  offsetMs: number
): void {
  if (!track?.cues) return;
  const offsetSeconds = clampSubtitleOffsetMs(offsetMs) / 1000;
  for (let j = 0; j < track.cues.length; j++) {
    const cue = track.cues[j];
    if (!cue) continue;
    if (cue.originalStartTime === undefined) {
      cue.originalStartTime = cue.startTime;
    }
    if (cue.originalEndTime === undefined) {
      cue.originalEndTime = cue.endTime;
    }
    const nextStart = Math.max(0, cue.originalStartTime + offsetSeconds);
    const nextEnd = Math.max(nextStart, cue.originalEndTime + offsetSeconds);
    cue.startTime = nextStart;
    cue.endTime = nextEnd;
  }
}
