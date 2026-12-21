function escapeSvgText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMediaGlyphPath(type?: string): { path: string; accent: string; label: string } {
  const normalized = (type || '').toLowerCase();
  if (normalized === 'series' || normalized === 'tv' || normalized === 'show') {
    return {
      accent: '#818cf8',
      label: 'SERIES',
      path: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zm5 13h8M12 18v2',
    };
  }
  if (normalized === 'album' || normalized === 'music' || normalized === 'audio') {
    return {
      accent: '#34d399',
      label: 'MUSIC',
      path: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    };
  }
  return {
    accent: '#22d3ee',
    label: 'MOVIE',
    path: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6zm4-2v16m8-16v16M4 10h16M4 14h16',
  };
}

/**
 * True when a URL points to legacy Unsplash stock imagery.
 */
export function isLegacyStockArtworkUrl(url?: string | null): boolean {
  if (!url) return false;
  return url.toLowerCase().includes('unsplash.com');
}

/**
 * True when an artwork URL is missing, a legacy Unsplash stock URL,
 * or a generated local SVG placeholder.
 */
export function isPlaceholderArtworkUrl(url?: string | null): boolean {
  if (!url || !url.trim()) return true;
  const lower = url.toLowerCase();
  return (
    lower.includes('unsplash.com') ||
    lower.startsWith('data:image/svg+xml')
  );
}

/**
 * True when an artwork URL is present and not a legacy stock or SVG placeholder.
 */
export function hasRealArtworkUrl(url?: string | null): boolean {
  return !isPlaceholderArtworkUrl(url);
}

/**
 * Builds a crisp, offline-safe local SVG poster data URI showing a media-type
 * icon and title label with zero external network requests.
 */
export function buildLocalPosterDataUri(title?: string, type?: string): string {
  const safeTitle = (title || 'Untitled Media').trim();
  const display = safeTitle.length > 26 ? `${safeTitle.slice(0, 25)}…` : safeTitle;
  const { path, accent, label } = getMediaGlyphPath(type);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450" width="300" height="450">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/>`,
    `</linearGradient></defs>`,
    `<rect width="300" height="450" fill="url(#g)"/>`,
    `<rect x="14" y="14" width="272" height="422" rx="16" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="2"/>`,
    `<g transform="translate(114, 152) scale(3)" fill="none" stroke="${accent}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.88">`,
    `<path d="${path}"/></g>`,
    `<text x="150" y="268" text-anchor="middle" fill="${accent}" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="700" letter-spacing="2.2">${label}</text>`,
    `<text x="150" y="302" text-anchor="middle" fill="#e2e8f0" font-family="system-ui,-apple-system,sans-serif" font-size="16" font-weight="600">${escapeSvgText(display)}</text>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Builds an offline-safe widescreen SVG fanart backdrop data URI.
 */
export function buildLocalFanartDataUri(title?: string, type?: string): string {
  const safeTitle = (title || 'Media Library').trim();
  const display = safeTitle.length > 42 ? `${safeTitle.slice(0, 41)}…` : safeTitle;
  const { accent } = getMediaGlyphPath(type);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450">`,
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="#020617"/><stop offset="55%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e293b"/>`,
    `</linearGradient></defs>`,
    `<rect width="800" height="450" fill="url(#bg)"/>`,
    `<circle cx="660" cy="110" r="180" fill="${accent}" opacity="0.08"/>`,
    `<text x="48" y="392" fill="#cbd5e1" fill-opacity="0.65" font-family="system-ui,-apple-system,sans-serif" font-size="22" font-weight="600">${escapeSvgText(display)}</text>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function resolvePosterUrl(url?: string | null, title?: string, type?: string): string {
  if (url && !isLegacyStockArtworkUrl(url)) {
    return url;
  }
  return buildLocalPosterDataUri(title, type);
}
