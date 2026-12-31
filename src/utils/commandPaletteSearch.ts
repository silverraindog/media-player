import { AppTab, MediaCollection, MediaMetadata, TrackMetadata } from '../types';
import type { PersonalCurationData } from './mediaCurationHelpers';

export interface CommandPaletteTabEntry {
  id: string;
  tab: AppTab;
  label: string;
  description: string;
  keywords: string[];
  shortcut?: string;
}

export interface CommandPaletteActionEntry {
  id: string;
  label: string;
  description: string;
  keywords: string[];
  shortcut?: string;
  category: 'Action' | 'System';
}

export interface CommandPaletteTrackEntry {
  id: string;
  track: TrackMetadata;
  album: MediaMetadata;
}

export const COMMAND_PALETTE_TABS: CommandPaletteTabEntry[] = [
  {
    id: 'tab-search',
    tab: 'search',
    label: 'Media Library',
    description: 'Browse movies, series, and metadata search',
    keywords: ['library', 'movies', 'series', 'search', 'home'],
    shortcut: '⌘1',
  },
  {
    id: 'tab-music',
    tab: 'music',
    label: 'Music Library',
    description: 'Albums, audio tracks, and artists',
    keywords: ['music', 'albums', 'audio', 'tracks', 'songs'],
  },
  {
    id: 'tab-watchlist',
    tab: 'watchlist',
    label: 'Watchlist',
    description: 'Saved titles queued to watch later',
    keywords: ['watchlist', 'saved', 'queue', 'bookmarks'],
  },
  {
    id: 'tab-collections',
    tab: 'collections',
    label: 'Collections',
    description: 'Custom and folder-grouped collections',
    keywords: ['collections', 'franchises', 'folders', 'sets'],
  },
  {
    id: 'tab-history',
    tab: 'history',
    label: 'Watch History',
    description: 'Recent playback progress and completion log',
    keywords: ['history', 'watched', 'recent', 'resume'],
  },
  {
    id: 'tab-dedup',
    tab: 'dedup',
    label: 'Deduplication & Metadata Audit',
    description: 'Detect duplicate entries and incomplete metadata',
    keywords: ['duplicates', 'dedup', 'audit', 'health', 'missing', 'posters'],
  },
  {
    id: 'tab-stats',
    tab: 'stats',
    label: 'Library Statistics',
    description: 'Storage breakdown, genres, decades, and health scores',
    keywords: ['stats', 'analytics', 'charts', 'genres', 'storage'],
    shortcut: '⌘7',
  },
  {
    id: 'tab-explorer',
    tab: 'explorer',
    label: 'Samba File Explorer',
    description: 'Inspect discovered share folders and sidecars',
    keywords: ['explorer', 'files', 'tree', 'samba', 'folders'],
    shortcut: '⌘5',
  },
  {
    id: 'tab-samba-mount',
    tab: 'samba-mount',
    label: 'Mounts & Storage Hub',
    description: 'Configure SMB share paths and volume mounts',
    keywords: ['mount', 'smb', 'nas', 'network', 'volume'],
  },
  {
    id: 'tab-nfo-studio',
    tab: 'nfo-studio',
    label: 'NFO Metadata Studio',
    description: 'Edit and export Kodi/Emby XML sidecar files',
    keywords: ['nfo', 'xml', 'metadata', 'studio', 'kodi'],
  },
  {
    id: 'tab-sqlite-vault',
    tab: 'sqlite-vault',
    label: 'SQLite Vault',
    description: 'Inspect database tables, indexes, and backup health',
    keywords: ['sqlite', 'database', 'vault', 'sql', 'backup'],
    shortcut: '⌘6',
  },
  {
    id: 'tab-youtube',
    tab: 'youtube',
    label: 'YouTube Importer',
    description: 'Download and catalog video/audio items',
    keywords: ['youtube', 'yt-dlp', 'download', 'video'],
  },
  {
    id: 'tab-cleaner',
    tab: 'cleaner',
    label: 'Filename Cleaner',
    description: 'Preview and normalize messy media filenames',
    keywords: ['cleaner', 'rename', 'filenames', 'regex'],
  },
  {
    id: 'tab-console',
    tab: 'console',
    label: 'System Console',
    description: 'FFmpeg diagnostics, integrity check, and transcode queue',
    keywords: ['console', 'logs', 'ffmpeg', 'transcode', 'integrity'],
  },
  {
    id: 'tab-settings',
    tab: 'settings',
    label: 'Settings',
    description: 'Transcoding, scanner extensions, and classifier rules',
    keywords: ['settings', 'preferences', 'config', 'hardware'],
  },
];

export const COMMAND_PALETTE_ACTIONS: CommandPaletteActionEntry[] = [
  {
    id: 'action-scan-samba',
    label: 'Scan Samba Volume',
    description: 'Scan configured SMB share for new media files',
    keywords: ['scan', 'samba', 'sync', 'refresh', 'discover'],
    shortcut: '⌘R',
    category: 'Action',
  },
  {
    id: 'action-quick-sync',
    label: 'Run Quick Sync',
    description: 'Fast incremental scan and metadata enrichment',
    keywords: ['quick sync', 'incremental', 'update', 'library'],
    category: 'Action',
  },
  {
    id: 'action-import-local',
    label: 'Import Local Media Files',
    description: 'Add video or audio files directly from your computer',
    keywords: ['import', 'upload', 'local', 'add file'],
    category: 'Action',
  },
  {
    id: 'action-open-audit',
    label: 'Open Library Metadata Audit',
    description: 'Inspect missing posters, synopses, stale URLs, and duplicates',
    keywords: ['audit', 'metadata', 'health', 'missing', 'duplicate', 'fix'],
    category: 'Action',
  },
  {
    id: 'action-integrity-check',
    label: 'Run SQLite Vault Integrity Check',
    description: 'Verify database tables, indexes, and chapter bookmarks',
    keywords: ['integrity', 'sqlite', 'verify', 'check', 'db'],
    category: 'System',
  },
  {
    id: 'action-open-debugger',
    label: 'Open API Debugger',
    description: 'Inspect live backend API requests and response latencies',
    keywords: ['api', 'debugger', 'network', 'requests', 'trace'],
    shortcut: '⌘D',
    category: 'System',
  },
  {
    id: 'action-manual-match',
    label: 'Open Manual Metadata Matcher',
    description: 'Match an untitled file or folder against metadata providers',
    keywords: ['manual', 'match', 'tmdb', 'identify', 'scrape'],
    category: 'Action',
  },
  {
    id: 'action-export-backup',
    label: 'Export Library Backup JSON',
    description: 'Download a full snapshot of library metadata and collections',
    keywords: ['export', 'backup', 'json', 'save'],
    category: 'System',
  },
];

export function scoreFuzzyMatch(rawQuery: string, rawTarget: string): number {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return 1;
  const target = rawTarget.toLowerCase();
  if (!target) return 0;

  if (target === query) return 120;
  if (target.startsWith(query)) return 100 - Math.min(20, target.length - query.length);

  const exactWordIndex = target.indexOf(` ${query}`);
  if (exactWordIndex >= 0) return 90 - Math.min(15, exactWordIndex);

  const substringIndex = target.indexOf(query);
  if (substringIndex >= 0) return 75 - Math.min(25, substringIndex);

  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((t) => target.includes(t))) {
    return 65;
  }

  // Ordered subsequence fallback for compact abbreviations
  let qi = 0;
  let consecutiveBonus = 0;
  let lastMatchIdx = -2;
  for (let ti = 0; ti < target.length && qi < query.length; ti++) {
    if (target[ti] === query[qi]) {
      if (ti === lastMatchIdx + 1) consecutiveBonus += 2;
      lastMatchIdx = ti;
      qi++;
    }
  }
  if (qi === query.length) {
    return Math.max(15, 45 + consecutiveBonus - Math.min(25, target.length - query.length));
  }

  return 0;
}

export interface FilteredCommandPaletteResults {
  actions: CommandPaletteActionEntry[];
  tabs: CommandPaletteTabEntry[];
  collections: MediaCollection[];
  tracks: CommandPaletteTrackEntry[];
  media: MediaMetadata[];
}

export function extractCommandPaletteTracks(mediaLibrary: MediaMetadata[]): CommandPaletteTrackEntry[] {
  const entries: CommandPaletteTrackEntry[] = [];
  for (const item of mediaLibrary) {
    if (item.type !== 'album' || !Array.isArray(item.tracks)) continue;
    for (let idx = 0; idx < item.tracks.length; idx++) {
      const track = item.tracks[idx];
      if (!track || !track.title) continue;
      entries.push({
        id: `${item.id}::track::${track.discNumber || 1}-${track.trackNumber || idx + 1}`,
        track,
        album: item,
      });
    }
  }
  return entries;
}

export function filterCommandPaletteItems(params: {
  query: string;
  mediaLibrary: MediaMetadata[];
  collections?: MediaCollection[];
  curationMap?: Record<string, PersonalCurationData>;
  tabs?: CommandPaletteTabEntry[];
  actions?: CommandPaletteActionEntry[];
  maxActions?: number;
  maxTabs?: number;
  maxCollections?: number;
  maxTracks?: number;
  maxMedia?: number;
}): FilteredCommandPaletteResults {
  const {
    query,
    mediaLibrary,
    collections = [],
    curationMap = {},
    tabs = COMMAND_PALETTE_TABS,
    actions = COMMAND_PALETTE_ACTIONS,
    maxActions = 5,
    maxTabs = 6,
    maxCollections = 4,
    maxTracks = 6,
    maxMedia = 8,
  } = params;

  const trimmed = query.trim();
  const trackEntries = extractCommandPaletteTracks(mediaLibrary);

  if (!trimmed) {
    return {
      actions: actions.slice(0, maxActions),
      tabs: tabs.slice(0, maxTabs),
      collections: collections.slice(0, maxCollections),
      tracks: trackEntries.slice(0, maxTracks),
      media: mediaLibrary.slice(0, maxMedia),
    };
  }

  const scoredActions = actions
    .map((action) => {
      const haystack = `${action.label} ${action.description} ${action.keywords.join(' ')}`;
      return { item: action, score: scoreFuzzyMatch(trimmed, haystack) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxActions)
    .map((entry) => entry.item);

  const scoredTabs = tabs
    .map((tab) => {
      const haystack = `${tab.label} ${tab.description} ${tab.keywords.join(' ')}`;
      return { item: tab, score: scoreFuzzyMatch(trimmed, haystack) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxTabs)
    .map((entry) => entry.item);

  const scoredCollections = collections
    .map((col) => {
      const nameScore = scoreFuzzyMatch(trimmed, col.name || '');
      const descScore = scoreFuzzyMatch(trimmed, `${col.description || ''} ${col.folderPath || ''}`) * 0.7;
      return { item: col, score: Math.max(nameScore, descScore) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.item.itemIds.length - a.item.itemIds.length)
    .slice(0, maxCollections)
    .map((entry) => entry.item);

  const scoredTracks = trackEntries
    .map((entry) => {
      const titleScore = scoreFuzzyMatch(trimmed, entry.track.title);
      const albumArtist = [
        entry.track.artist || '',
        entry.album.title || '',
        ...(entry.album.artists || []),
        entry.album.year ? String(entry.album.year) : '',
      ].join(' ');
      const contextScore = scoreFuzzyMatch(trimmed, albumArtist) * 0.75;
      return { entry, score: Math.max(titleScore, contextScore) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.track.trackNumber - b.entry.track.trackNumber)
    .slice(0, maxTracks)
    .map((x) => x.entry);

  const scoredMedia = mediaLibrary
    .map((media) => {
      const titleScore = scoreFuzzyMatch(trimmed, media.title || '');
      const yearStr = media.year ? String(media.year) : '';
      const curation = curationMap[media.id];
      const tagStr = curation?.customTags?.length ? curation.customTags.join(' ') : '';
      const notesStr = curation?.personalNotes || '';
      const ratingToken = curation?.userRating ? `${curation.userRating}/10 my:${curation.userRating}` : '';
      const metaHaystack = `${media.originalTitle || ''} ${yearStr} ${(media.genres || []).join(' ')} ${media.type} ${tagStr} ${notesStr} ${ratingToken}`;
      const tagScore = tagStr ? scoreFuzzyMatch(trimmed, tagStr) * 0.92 : 0;
      const metaScore = scoreFuzzyMatch(trimmed, metaHaystack) * 0.72;
      return {
        item: media,
        score: Math.max(titleScore, tagScore, metaScore),
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (b.item.rating || 0) - (a.item.rating || 0))
    .slice(0, maxMedia)
    .map((entry) => entry.item);

  return {
    actions: scoredActions,
    tabs: scoredTabs,
    collections: scoredCollections,
    tracks: scoredTracks,
    media: scoredMedia,
  };
}
