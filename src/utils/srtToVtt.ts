export interface SleepTimerOption {
  minutes: number;
  label: string;
}

export const SLEEP_TIMER_OPTIONS: ReadonlyArray<SleepTimerOption> = [
  { minutes: 0, label: 'Off' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
  { minutes: 45, label: '45m' },
  { minutes: 60, label: '60m' },
];

export function formatSleepTimerRemaining(remainingSeconds: number): string {
  if (!Number.isFinite(remainingSeconds) || remainingSeconds <= 0) return '0:00';
  const clamped = Math.ceil(remainingSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isVttContent(raw: string): boolean {
  const cleaned = raw.replace(/^\uFEFF/, '').trimStart();
  return /^WEBVTT(\s|$)/.test(cleaned);
}

export function isSrtContent(raw: string): boolean {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (!cleaned || isVttContent(cleaned)) return false;
  return /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/.test(cleaned);
}

function normalizeSrtTimestamp(ts: string): string {
  const match = ts.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!match) return ts.trim().replace(',', '.');
  const [, hh, mm, ss, ms] = match;
  return `${hh.padStart(2, '0')}:${mm}:${ss}.${ms.padEnd(3, '0')}`;
}

export function convertSrtToVtt(srt: string): string {
  const normalized = srt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();

  if (!normalized) {
    return 'WEBVTT\n\n';
  }

  if (isVttContent(normalized)) {
    return `${normalized}\n`;
  }

  const lines = normalized.split('\n');
  const out: string[] = ['WEBVTT', ''];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const cueMatch = line.match(
      /^\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})(.*)\s*$/
    );
    if (cueMatch) {
      const start = normalizeSrtTimestamp(cueMatch[1]);
      const end = normalizeSrtTimestamp(cueMatch[2]);
      const settings = cueMatch[3] || '';
      out.push(`${start} --> ${end}${settings}`);
    } else if (/^\s*\d+\s*$/.test(line) && i + 1 < lines.length && lines[i + 1].includes('-->')) {
      // Skip standalone SRT numeric sequence index immediately preceding a timestamp line
      continue;
    } else {
      out.push(line);
    }
  }

  return `${out.join('\n')}\n`;
}

export function parseSubtitleFileToVtt(filename: string, rawContent: string): {
  label: string;
  language: string;
  vttContent: string;
  sourceFormat: 'srt' | 'vtt';
} {
  const cleanName = (filename || 'Local Subtitles').trim();
  const baseName = cleanName.replace(/\.(srt|vtt)$/i, '');
  const langMatch = baseName.match(/(?:[._-])([a-z]{2,3})$/i);
  const language = langMatch ? langMatch[1].toLowerCase() : 'en';
  const isVtt = /\.vtt$/i.test(cleanName) || isVttContent(rawContent);

  return {
    label: baseName || 'Local Subtitles',
    language,
    vttContent: isVtt ? `${rawContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim()}\n` : convertSrtToVtt(rawContent),
    sourceFormat: isVtt ? 'vtt' : 'srt',
  };
}
