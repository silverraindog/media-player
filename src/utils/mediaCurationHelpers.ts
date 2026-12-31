import type { MediaSortOption, MediaType } from '../types';

export interface PersonalCurationData {
  userRating: number;
  customTags: string[];
  personalNotes: string;
}

export function clampUserRating(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.max(1, Math.min(10, Math.round(num)));
}

export function normalizeCustomTags(input: unknown): string[] {
  let rawList: unknown[] = [];
  if (Array.isArray(input)) {
    rawList = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        rawList = Array.isArray(parsed) ? parsed : [];
      } catch {
        rawList = trimmed.split(',');
      }
    } else {
      rawList = trimmed.split(',');
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().slice(0, 32);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tag);
    if (out.length >= 20) break;
  }
  return out;
}

export function sanitizePersonalNotes(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.slice(0, 2000);
}

export interface LibraryFilterPreset {
  id: string;
  name: string;
  selectedType: 'all' | MediaType | 'collections';
  originFilter: 'all' | 'imported' | 'curated';
  activeCategory: string;
  selectedGenres: string[];
  minRating: number;
  sortBy: MediaSortOption;
  searchQuery?: string;
  yearMin?: number;
  yearMax?: number;
  builtIn?: boolean;
}

const PRESETS_STORAGE_KEY = 'sambavault_library_filter_presets_v1';

export const BUILT_IN_FILTER_PRESETS: LibraryFilterPreset[] = [
  {
    id: 'preset-top-rated',
    name: 'Top Rated 8+',
    selectedType: 'all',
    originFilter: 'all',
    activeCategory: 'all',
    selectedGenres: [],
    minRating: 8,
    sortBy: 'rating-desc',
    builtIn: true,
  },
  {
    id: 'preset-scifi-movies',
    name: 'Sci-Fi Movies',
    selectedType: 'movie',
    originFilter: 'all',
    activeCategory: 'sci-fi',
    selectedGenres: [],
    minRating: 0,
    sortBy: 'year-desc',
    builtIn: true,
  },
  {
    id: 'preset-recent-series',
    name: 'Latest TV Series',
    selectedType: 'series',
    originFilter: 'all',
    activeCategory: 'all',
    selectedGenres: [],
    minRating: 0,
    sortBy: 'year-desc',
    builtIn: true,
  },
  {
    id: 'preset-local-imports',
    name: 'Imported Files',
    selectedType: 'all',
    originFilter: 'imported',
    activeCategory: 'all',
    selectedGenres: [],
    minRating: 0,
    sortBy: 'affinity',
    builtIn: true,
  },
];

export function loadSavedFilterPresets(): LibraryFilterPreset[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is LibraryFilterPreset =>
        Boolean(p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveFilterPresets(presets: LibraryFilterPreset[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const customOnly = presets.filter((p) => !p.builtIn).slice(0, 20);
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // Ignore storage quota failures
  }
}

export function buildFilterPreset(
  name: string,
  state: Omit<LibraryFilterPreset, 'id' | 'name' | 'builtIn'>,
  id = `preset-${Date.now()}`
): LibraryFilterPreset {
  return {
    id,
    name: name.trim().slice(0, 36) || 'Saved View',
    selectedType: state.selectedType,
    originFilter: state.originFilter,
    activeCategory: state.activeCategory,
    selectedGenres: [...state.selectedGenres],
    minRating: state.minRating,
    sortBy: state.sortBy,
    searchQuery: state.searchQuery || '',
    yearMin: state.yearMin,
    yearMax: state.yearMax,
  };
}
