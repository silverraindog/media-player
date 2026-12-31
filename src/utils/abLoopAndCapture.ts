export interface AbLoopState {
  pointA: number | null;
  pointB: number | null;
  enabled: boolean;
}

export const EMPTY_AB_LOOP: AbLoopState = {
  pointA: null,
  pointB: null,
  enabled: false,
};

export function clampAbPoint(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || seconds < 0) return 0;
  if (Number.isFinite(duration) && duration > 0) {
    return Math.min(seconds, duration);
  }
  return seconds;
}

export function setAbPointA(state: AbLoopState, seconds: number, duration = 0): AbLoopState {
  const pointA = Math.round(clampAbPoint(seconds, duration) * 100) / 100;
  const resetB = state.pointB !== null && state.pointB <= pointA;
  const pointB = resetB ? null : state.pointB;
  return {
    pointA,
    pointB,
    enabled: pointB !== null && pointB > pointA,
  };
}

export function setAbPointB(state: AbLoopState, seconds: number, duration = 0): AbLoopState {
  const rawB = Math.round(clampAbPoint(seconds, duration) * 100) / 100;
  if (state.pointA === null) {
    return { pointA: 0, pointB: rawB > 0 ? rawB : null, enabled: rawB > 0 };
  }
  if (rawB <= state.pointA + 0.25) {
    return state;
  }
  return {
    pointA: state.pointA,
    pointB: rawB,
    enabled: true,
  };
}

export function shouldLoopSeek(state: AbLoopState, currentTime: number): boolean {
  return (
    state.enabled &&
    state.pointA !== null &&
    state.pointB !== null &&
    state.pointB > state.pointA &&
    currentTime >= state.pointB
  );
}

export function formatAbTimestamp(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildScreenshotFilename(title: string, seconds: number): string {
  const safeTitle = (title || 'frame')
    .replace(/[^a-z0-9\-_]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'frame';
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const stamp = `${String(h).padStart(2, '0')}h${String(m).padStart(2, '0')}m${String(s).padStart(2, '0')}s`;
  return `${safeTitle}-${stamp}.png`;
}

export function captureVideoFramePng(
  video: HTMLVideoElement | null,
  title: string
): { ok: true; filename: string } | { ok: false; error: string } {
  if (!video) {
    return { ok: false, error: 'Video element is not ready.' };
  }
  if (!video.videoWidth || !video.videoHeight) {
    return { ok: false, error: 'Wait for a video frame to load before capturing.' };
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, error: 'Canvas 2D context is unavailable.' };
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const filename = buildScreenshotFilename(title, video.currentTime || 0);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true, filename };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to capture frame.';
    return {
      ok: false,
      error: /tainted|cross-origin|security/i.test(msg)
        ? 'Frame capture blocked by cross-origin stream headers.'
        : msg,
    };
  }
}
