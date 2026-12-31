import type { MediaMetadata, MediaType } from '../types';

export interface SmartCollectionRule {
  mediaType?: 'all' | MediaType;
  genre?: string;
  minRating?: number;
  yearMin?: number;
  yearMax?: number;
  keyword?: string;
}

export interface SmartCollectionDefinition {
  id: string;
  name: string;
  description?: string;
  rule: SmartCollectionRule;
  createdAt: string;
}

export const SMART_COLLECTIONS_STORAGE_KEY = 'sambavault_smart_collections_v1';

export const SMART_COLLECTION_PRESETS: Array<{
  name: string;
  description: string;
  rule: SmartCollectionRule;
}> = [
  {
    name: 'Critics Choice (8.0+)',
    description: 'Movies and series rated 8.0 or higher',
    rule: { mediaType: 'all', minRating: 8.0 },
  },
  {
    name: 'Modern Sci-Fi (2015+)',
    description: 'Science fiction releases from 2015 onward',
    rule: { mediaType: 'all', genre: 'Sci-Fi', yearMin: 2015 },
  },
  {
    name: '4K Showcase',
    description: 'Titles tagged with 4K or 2160p resolution',
    rule: { mediaType: 'all', keyword: '4K' },
  },
];

export function evaluateSmartCollection(
  items: MediaMetadata[],
  rule: SmartCollectionRule
): MediaMetadata[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const targetType = rule.mediaType && rule.mediaType !== 'all' ? rule.mediaType : null;
  const genreNeedle = (rule.genre || '').trim().toLowerCase();
  const keywordNeedle = (rule.keyword || '').trim().toLowerCase();
  const minRating =
    typeof rule.minRating === 'number' && Number.isFinite(rule.minRating) && rule.minRating > 0
      ? rule.minRating
      : null;
  const yearMin =
    typeof rule.yearMin === 'number' && Number.isFinite(rule.yearMin) && rule.yearMin > 0
      ? rule.yearMin
      : null;
  const yearMax =
    typeof rule.yearMax === 'number' && Number.isFinite(rule.yearMax) && rule.yearMax > 0
      ? rule.yearMax
      : null;

  return items.filter((item) => {
    if (targetType && item.type !== targetType) return false;

    if (minRating !== null && (typeof item.rating !== 'number' || item.rating < minRating)) {
      return false;
    }

    if (yearMin !== null && (typeof item.year !== 'number' || item.year < yearMin)) {
      return false;
    }

    if (yearMax !== null && (typeof item.year !== 'number' || item.year > yearMax)) {
      return false;
    }

    if (genreNeedle) {
      const genres = Array.isArray(item.genres) ? item.genres : [];
      const hasGenre = genres.some((g) => g.toLowerCase().includes(genreNeedle));
      if (!hasGenre) return false;
    }

    if (keywordNeedle) {
      const haystack = [
        item.title,
        item.originalTitle,
        item.overview,
        item.resolution,
        item.matchedFilename,
        item.path,
        ...(Array.isArray(item.genres) ? item.genres : []),
        ...(Array.isArray(item.artists) ? item.artists : []),
        ...(Array.isArray(item.directors) ? item.directors : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(keywordNeedle)) return false;
    }

    return true;
  });
}

export function formatSmartRuleSummary(rule: SmartCollectionRule): string {
  const parts: string[] = [];
  if (rule.mediaType && rule.mediaType !== 'all') {
    parts.push(rule.mediaType === 'series' ? 'Series' : rule.mediaType === 'album' ? 'Albums' : 'Movies');
  }
  if (rule.genre?.trim()) parts.push(`Genre: ${rule.genre.trim()}`);
  if (typeof rule.minRating === 'number' && rule.minRating > 0) {
    parts.push(`Rating ≥ ${rule.minRating.toFixed(1)}`);
  }
  if (rule.yearMin && rule.yearMax) {
    parts.push(`${rule.yearMin}–${rule.yearMax}`);
  } else if (rule.yearMin) {
    parts.push(`${rule.yearMin}+`);
  } else if (rule.yearMax) {
    parts.push(`≤ ${rule.yearMax}`);
  }
  if (rule.keyword?.trim()) parts.push(`"${rule.keyword.trim()}"`);
  return parts.length > 0 ? parts.join(' • ') : 'All library items';
}

export function loadSmartCollections(): SmartCollectionDefinition[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SMART_COLLECTIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is SmartCollectionDefinition =>
        Boolean(entry && typeof entry.id === 'string' && typeof entry.name === 'string' && entry.rule)
    );
  } catch {
    return [];
  }
}

export function saveSmartCollections(list: SmartCollectionDefinition[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SMART_COLLECTIONS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLegacySmartCollections(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SMART_COLLECTIONS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function toSmartPlaylistPayload(def: SmartCollectionDefinition) {
  return {
    id: def.id,
    name: def.name,
    description: def.description || '',
    createdAt: def.createdAt,
    rules: {
      kind: 'smart_collection' as const,
      mediaType: def.rule.mediaType,
      genre: def.rule.genre,
      minRating: def.rule.minRating,
      yearMin: def.rule.yearMin,
      yearMax: def.rule.yearMax,
      keyword: def.rule.keyword,
    },
  };
}

export function fromSmartPlaylistRecord(entry: {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
  rules?: {
    kind?: string;
    mediaType?: 'all' | MediaType;
    genre?: string;
    minRating?: number;
    yearMin?: number;
    yearMax?: number;
    keyword?: string;
  };
}): SmartCollectionDefinition | null {
  if (!entry || typeof entry.id !== 'string' || typeof entry.name !== 'string') return null;
  if (entry.rules?.kind !== 'smart_collection' && !entry.id.startsWith('smart-col')) return null;
  return {
    id: entry.id,
    name: entry.name,
    description: entry.description || '',
    createdAt: entry.createdAt || new Date().toISOString(),
    rule: {
      mediaType: entry.rules?.mediaType || 'all',
      genre: entry.rules?.genre,
      minRating: entry.rules?.minRating,
      yearMin: entry.rules?.yearMin,
      yearMax: entry.rules?.yearMax,
      keyword: entry.rules?.keyword,
    },
  };
}
