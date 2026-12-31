import type React from 'react';
import type { GenreAffinityScore, MediaMetadata, MediaSortOption, MediaType, SambaConfig } from '../../types';
import type { PersonalCurationData } from '../../utils/mediaCurationHelpers';

export interface MediaAffinityEntry {
  score: number;
  percentage: number;
  topMatchingGenre: string | null;
  matchingGenres: string[];
}

export const EMPTY_AFFINITY: MediaAffinityEntry = {
  score: 0,
  percentage: 0,
  topMatchingGenre: null,
  matchingGenres: [],
};

export const CARD_VARIANTS = {
  rest: { y: 0 },
  hover: { y: -4 },
};

export const CARD_VARIANTS_REDUCED = {
  rest: { y: 0 },
  hover: { y: 0 },
};

export const CARD_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

export const POSTER_IMG_VARIANTS = {
  rest: { scale: 1 },
  hover: { scale: 1.05 },
};

export const POSTER_IMG_VARIANTS_REDUCED = {
  rest: { scale: 1 },
  hover: { scale: 1 },
};

export const POSTER_IMG_TRANSITION = { duration: 0.25, ease: [0.16, 1, 0.3, 1] as const };

export function safeGenres(genres: unknown): string[] {
  if (Array.isArray(genres)) {
    return genres.filter((g): g is string => typeof g === 'string' && g.trim().length > 0);
  }
  if (typeof genres === 'string') {
    try {
      const parsed: unknown = JSON.parse(genres);
      if (Array.isArray(parsed)) {
        return parsed.filter((g): g is string => typeof g === 'string' && g.trim().length > 0);
      }
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    } catch {
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    }
  }
  return [];
}

export function safeRating(rating: unknown): number {
  const num = Number(rating);
  return !Number.isNaN(num) && Number.isFinite(num) ? num : 8.0;
}

export function getResponsiveColumnCount(): number {
  if (typeof window === 'undefined') return 3;
  const w = window.innerWidth;
  if (w >= 1280) return 3;
  if (w >= 768) return 2;
  return 1;
}

export interface VirtualizedMediaGridProps {
  items: MediaMetadata[];
  layoutKey: string;
  enableVirtualization?: boolean;
  pushedIds: Record<string, boolean>;
  savedDbIds: Record<string, boolean>;
  watchlistIds: Set<string>;
  expandedCardIds: Record<string, boolean>;
  watchedItemsMap: Record<string, { isCompleted: boolean; progress: number }>;
  fileIntegrityMap: Record<string, 'verifying' | 'reachable' | 'corrupted'>;
  mediaAffinityById: Map<string, MediaAffinityEntry>;
  genreAffinityMap: Record<string, GenreAffinityScore>;
  sortBy: MediaSortOption;
  scanRootPath?: string;
  sambaConfig: SambaConfig;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onToggleWatched: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onToggleWatchlist: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onOpenCategorizer: (title: string, type?: MediaType) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onSelectGenreOrCategory: (genre: string) => void;
  onVerifyFileIntegrity: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onPushToSamba: (media: MediaMetadata) => void;
  onSaveToSqlite: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  curationMap?: Record<string, PersonalCurationData>;
  onSelectPersonalTag?: (tag: string) => void;
}

export interface MediaCardProps {
  media: MediaMetadata;
  isPushed: boolean;
  isSavedDb: boolean;
  isSavedWatchlist: boolean;
  isExpanded: boolean;
  shouldReduceMotion: boolean;
  watchInfo?: { isCompleted: boolean; progress: number };
  fileIntegrityStatus?: 'verifying' | 'reachable' | 'corrupted';
  affinity: MediaAffinityEntry;
  genreAffinityMap: Record<string, GenreAffinityScore>;
  sortBy: MediaSortOption;
  scanRootPath?: string;
  sambaConfig: SambaConfig;
  onToggleExpand: (id: string, e?: React.MouseEvent) => void;
  onToggleWatched: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onToggleWatchlist: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onOpenCategorizer: (title: string, type?: MediaType) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onSelectGenreOrCategory: (genre: string) => void;
  onVerifyFileIntegrity: (media: MediaMetadata, e?: React.MouseEvent) => void;
  onPushToSamba: (media: MediaMetadata) => void;
  onSaveToSqlite: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  personalCuration?: PersonalCurationData;
  onSelectPersonalTag?: (tag: string) => void;
}
