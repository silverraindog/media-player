import { generateId } from './idGenerator';

export interface CustomAudioPlaylistTrack {
  id: string;
  albumId: string;
  albumTitle: string;
  artist: string;
  posterUrl?: string;
  trackNumber: number;
  title: string;
  duration: string;
  playbackUrl?: string;
}

export interface CustomAudioPlaylist {
  id: string;
  name: string;
  description?: string;
  tracks: CustomAudioPlaylistTrack[];
  createdAt: string;
  updatedAt: string;
}

export const MUSIC_PLAYLISTS_STORAGE_KEY = 'sambavault_custom_audio_playlists_v1';

export function createCustomAudioPlaylist(
  name: string,
  description = ''
): CustomAudioPlaylist {
  const now = new Date().toISOString();
  return {
    id: generateId('mpl'),
    name: name.trim() || 'Untitled Playlist',
    description: description.trim(),
    tracks: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function addTrackToPlaylist(
  playlist: CustomAudioPlaylist,
  track: Omit<CustomAudioPlaylistTrack, 'id'>
): CustomAudioPlaylist {
  const duplicate = playlist.tracks.some(
    (t) =>
      t.albumId === track.albumId &&
      t.trackNumber === track.trackNumber &&
      t.title.toLowerCase() === track.title.toLowerCase()
  );
  if (duplicate) return playlist;
  return {
    ...playlist,
    tracks: [...playlist.tracks, { ...track, id: generateId('mpt') }],
    updatedAt: new Date().toISOString(),
  };
}

export function removeTrackFromPlaylist(
  playlist: CustomAudioPlaylist,
  trackEntryId: string
): CustomAudioPlaylist {
  const nextTracks = playlist.tracks.filter((t) => t.id !== trackEntryId);
  if (nextTracks.length === playlist.tracks.length) return playlist;
  return {
    ...playlist,
    tracks: nextTracks,
    updatedAt: new Date().toISOString(),
  };
}

export function moveTrackInPlaylist(
  playlist: CustomAudioPlaylist,
  trackEntryId: string,
  direction: 'up' | 'down'
): CustomAudioPlaylist {
  const idx = playlist.tracks.findIndex((t) => t.id === trackEntryId);
  if (idx < 0) return playlist;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= playlist.tracks.length) return playlist;
  const next = [...playlist.tracks];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return {
    ...playlist,
    tracks: next,
    updatedAt: new Date().toISOString(),
  };
}

export function loadCustomAudioPlaylists(): CustomAudioPlaylist[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(MUSIC_PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is CustomAudioPlaylist =>
        Boolean(
          entry &&
            typeof entry === 'object' &&
            typeof (entry as CustomAudioPlaylist).id === 'string' &&
            typeof (entry as CustomAudioPlaylist).name === 'string' &&
            Array.isArray((entry as CustomAudioPlaylist).tracks)
        )
    );
  } catch {
    return [];
  }
}

export function saveCustomAudioPlaylists(playlists: CustomAudioPlaylist[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(MUSIC_PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildCustomPlaylistM3u(playlist: CustomAudioPlaylist): string {
  const lines = ['#EXTM3U'];
  for (const t of playlist.tracks) {
    lines.push(`#EXTINF:-1,${t.artist || 'Various Artists'} - ${t.title}`);
    lines.push(t.playbackUrl || `${t.albumTitle}/${t.title}.flac`);
  }
  return `${lines.join('\n')}\n`;
}
