import type { ConsoleLogEntry } from '../../types';

// Helpers for classifying and highlighting FFmpeg transcode logs
export const isFfmpegErrorLine = (text: string): boolean => {
  if (!text) return false;
  const lower = text.toLowerCase();
  const errorPatterns = [
    'error',
    'failed',
    'invalid data found',
    'non-monotonic dts',
    'non-monotonous',
    'hwaccel_init_failed',
    'conversion failed',
    'broken pipe',
    'sigterm',
    'exited with code',
    'decoder',
    'cannot find',
    'unsupported',
    'fatal',
    'corrupt',
    'stalled',
    'buffer full',
    'transcode failed',
    'interruption',
  ];
  return errorPatterns.some((pattern) => lower.includes(pattern));
};

export const isFfmpegWarnLine = (text: string): boolean => {
  if (!text) return false;
  const lower = text.toLowerCase();
  const warnPatterns = [
    'warn',
    'warning',
    'dropped',
    'frame dropped',
    'retry',
    'recovering',
    'past duration',
    'missing keyframe',
    'restarting ffmpeg',
  ];
  return warnPatterns.some((pattern) => lower.includes(pattern));
};

export const isFfmpegLog = (entry: ConsoleLogEntry | string): boolean => {
  const text =
    typeof entry === 'string'
      ? entry
      : `${entry.category} ${entry.message} ${JSON.stringify(entry.details || '')}`;
  const lower = text.toLowerCase();
  return (
    lower.includes('ffmpeg') ||
    lower.includes('transcode') ||
    lower.includes('hls') ||
    lower.includes('ffprobe') ||
    lower.includes('libx264') ||
    lower.includes('videotoolbox') ||
    lower.includes('nvenc') ||
    lower.includes('vaapi') ||
    lower.includes('mpegts') ||
    (typeof entry !== 'string' && entry.category === 'Transcode')
  );
};
