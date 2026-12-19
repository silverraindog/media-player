import { MediaMetadata } from '../types';

// Curated Category Taxonomy with Icons & Brand Colors
export interface CategoryDefinition {
  id: string;
  name: string;
  icon: string;
  color: string;
  keywords: string[];
}

export const MOVIE_SERIES_CATEGORIES: CategoryDefinition[] = [
  { id: 'all', name: 'All Categories', icon: '🌟', color: 'indigo', keywords: [] },
  { id: 'scifi', name: 'Sci-Fi', icon: '🚀', color: 'cyan', keywords: ['sci-fi', 'science fiction', 'space', 'cyberpunk', 'futuristic', 'dystopian', 'alien'] },
  { id: 'drama', name: 'Drama', icon: '🎭', color: 'purple', keywords: ['drama', 'tragedy', 'character', 'emotional', 'social'] },
  { id: 'comedy', name: 'Comedy', icon: '😂', color: 'amber', keywords: ['comedy', 'sitcom', 'humor', 'parody', 'satire', 'funny'] },
  { id: 'action', name: 'Action', icon: '💥', color: 'rose', keywords: ['action', 'adventure', 'martial arts', 'superhero', 'explosive', 'fight'] },
  { id: 'thriller', name: 'Thriller', icon: '🔍', color: 'emerald', keywords: ['thriller', 'suspense', 'psychological', 'espionage', 'conspiracy'] },
  { id: 'crime', name: 'Crime', icon: '🕵️', color: 'red', keywords: ['crime', 'gangster', 'mafia', 'heist', 'noir', 'police', 'detective'] },
  { id: 'horror', name: 'Horror', icon: '👻', color: 'orange', keywords: ['horror', 'supernatural', 'monster', 'haunted', 'slasher', 'zombie'] },
  { id: 'animation', name: 'Animation', icon: '🎨', color: 'pink', keywords: ['animation', 'anime', 'cgi', 'cartoon', 'animated'] },
  { id: 'documentary', name: 'Documentary', icon: '📽️', color: 'blue', keywords: ['documentary', 'docuseries', 'biography', 'history', 'nature', 'science'] },
  { id: 'romance', name: 'Romance', icon: '💖', color: 'rose', keywords: ['romance', 'romantic', 'love', 'melodrama'] },
  { id: 'fantasy', name: 'Fantasy', icon: '🧙', color: 'violet', keywords: ['fantasy', 'magic', 'mythical', 'sword', 'sorcery'] },
  { id: 'mystery', name: 'Mystery', icon: '🧩', color: 'teal', keywords: ['mystery', 'whodunit', 'puzzle', 'investigation'] },
];

export const FILE_TYPE_OPTIONS = [
  { value: 'all', label: 'All File Types' },
  { value: '.mkv', label: '.mkv (Matroska Video)' },
  { value: '.mp4', label: '.mp4 (MPEG-4 Video)' },
  { value: '.cbz', label: '.cbz (Comic Book Zip)' },
  { value: '.cbr', label: '.cbr (Comic Book RAR)' },
  { value: '.epub', label: '.epub (E-Book)' },
  { value: '.pdf', label: '.pdf (Document / Comic)' },
  { value: '.flac', label: '.flac (Lossless Audio)' },
  { value: '.mp3', label: '.mp3 (Audio MP3)' },
  { value: '.avi', label: '.avi (AVI Video)' },
  { value: '.mov', label: '.mov (QuickTime)' },
  { value: '.iso', label: '.iso (Disc Image)' },
];

/**
 * Extracts all file extensions associated with a media item across matchedFilename,
 * recommendedFilenames, recommendedFolderStructure, episodes, and tracks.
 */
export function getMediaFileExtensions(media: MediaMetadata): string[] {
  const exts = new Set<string>();

  const extract = (str?: string) => {
    if (!str) return;
    const matches = str.match(/\.([a-z0-9]{2,5})(?:[?#]|$)/gi);
    if (matches) {
      matches.forEach((m) => {
        const ext = m.replace('.', '').toLowerCase();
        if (!['jpg', 'jpeg', 'png', 'webp', 'svg', 'gif', 'nfo', 'txt', 'html', 'json'].includes(ext)) {
          exts.add(`.${ext}`);
        }
      });
    }
  };

  if (media.matchedFilename) extract(media.matchedFilename);
  if (media.recommendedFolderStructure) extract(media.recommendedFolderStructure);
  if (media.recommendedFilenames) media.recommendedFilenames.forEach(extract);
  if (media.playbackUrl) extract(media.playbackUrl);
  if (media.localBlobUrl) extract(media.localBlobUrl);
  if (media.seasons) {
    media.seasons.forEach((s) => s.episodes?.forEach((e) => extract(e.playbackUrl)));
  }
  if (media.tracks) {
    media.tracks.forEach((t) => extract(t.playbackUrl));
  }

  // Canonical defaults based on metadata type if none explicitly present
  if (exts.size === 0) {
    if (media.type === 'movie' || media.type === 'series') {
      exts.add('.mkv');
      exts.add('.mp4');
    } else if (media.type === 'album') {
      exts.add('.flac');
      exts.add('.mp3');
    }
    const recLow = (media.recommendedFolderStructure || '').toLowerCase();
    if (recLow.includes('comic') || media.genres?.some((g) => g.toLowerCase().includes('comic'))) {
      exts.add('.cbz');
    }
    if (recLow.includes('book') || recLow.includes('ebook') || media.genres?.some((g) => g.toLowerCase().includes('book'))) {
      exts.add('.epub');
    }
  }

  return Array.from(exts);
}

export function getSafeGenres(genres: any): string[] {
  if (Array.isArray(genres)) return genres;
  if (typeof genres === 'string') {
    try {
      const parsed = JSON.parse(genres);
      if (Array.isArray(parsed)) return parsed;
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    } catch {
      return genres.split(',').map((g) => g.trim()).filter(Boolean);
    }
  }
  return [];
}

export function getSafeRating(rating: any): number {
  const num = Number(rating);
  return !isNaN(num) ? num : 8.0;
}
