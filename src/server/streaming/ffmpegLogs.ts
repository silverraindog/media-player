const ffmpegLogRingBuffer: string[] = [];

export function pushFfmpegLog(line: string): void {
  const timestamp = new Date().toLocaleTimeString();
  const trimmed = line.trim();
  if (!trimmed) return;
  const formatted = `[${timestamp}] ${trimmed}`;
  ffmpegLogRingBuffer.push(formatted);
  if (ffmpegLogRingBuffer.length > 500) {
    ffmpegLogRingBuffer.shift();
  }
}

export function isFfmpegErrorLine(line: string): boolean {
  const l = line.toLowerCase();
  return (
    l.includes('error') ||
    l.includes('failed') ||
    l.includes('invalid') ||
    l.includes('non-monotonic') ||
    l.includes('non-monotonous') ||
    l.includes('fatal') ||
    l.includes('hwaccel_init_failed') ||
    l.includes('conversion failed') ||
    l.includes('broken pipe') ||
    l.includes('sigterm') ||
    l.includes('exited with code') ||
    l.includes('decoder') ||
    l.includes('critical')
  );
}

export function getFfmpegLogSnapshot(limit: number, onlyErrors: boolean) {
  const lines = onlyErrors
    ? ffmpegLogRingBuffer.filter(isFfmpegErrorLine)
    : ffmpegLogRingBuffer;
  const errorCount = ffmpegLogRingBuffer.filter(isFfmpegErrorLine).length;
  return {
    lines: lines.slice(-limit),
    totalCaptured: ffmpegLogRingBuffer.length,
    errorCount,
  };
}

export function clearFfmpegLogs(): number {
  const clearedCount = ffmpegLogRingBuffer.length;
  ffmpegLogRingBuffer.length = 0;
  return clearedCount;
}
