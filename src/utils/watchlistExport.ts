import type { WatchlistItem } from '../types';

function escapeCsvCell(raw: unknown): string {
  const str = String(raw ?? '');
  // Guard against CSV formula injection in spreadsheet apps
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildWatchlistCsv(items: WatchlistItem[]): string {
  const headers = ['Title', 'Type', 'Year', 'Rating', 'Genres', 'Synopsis', 'Added At', 'Media ID'];
  const rows = items.map((item) => [
    escapeCsvCell(item.title),
    escapeCsvCell(item.media_type),
    escapeCsvCell(item.year ?? ''),
    escapeCsvCell(typeof item.rating === 'number' ? item.rating.toFixed(1) : ''),
    escapeCsvCell(item.genres ?? ''),
    escapeCsvCell((item.synopsis ?? '').replace(/\s+/g, ' ').trim()),
    escapeCsvCell(item.added_at),
    escapeCsvCell(item.media_id),
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}

export function buildWatchlistJson(items: WatchlistItem[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      count: items.length,
      items,
    },
    null,
    2
  );
}

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
