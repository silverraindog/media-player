import { permissionsManager } from '../permissionsManager';
import type { MediaMetadata, MediaType } from '../../types';

export { permissionsManager };
export type { FullDiskAccessStatus, PermissionInstructions } from '../permissionsManager';

interface TauriIpcCarrier {
  __TAURI_IPC__?: unknown;
}

interface TauriMediaRow {
  id: string;
  media_type?: MediaType;
  title: string;
  original_title?: string;
  synopsis?: string;
  year?: number;
  rating?: number;
  poster_url?: string;
  fanart_url?: string;
  genres?: string;
  recommended_folder?: string;
}

function getErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export const isTauriEnvironment = (): boolean => {
  return typeof window !== 'undefined' && typeof (window as unknown as TauriIpcCarrier).__TAURI_IPC__ === 'function';
};

export const saveState = async (state: unknown): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('vault_save_state', { state: JSON.stringify(state) });
    } catch (e) {
      console.error('Tauri save_state error:', e);
      localStorage.setItem('sambavault_saved_state', JSON.stringify(state));
    }
  } else {
    localStorage.setItem('sambavault_saved_state', JSON.stringify(state));
  }
};

export const getState = async (): Promise<Record<string, unknown>> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const state = await invoke<string>('vault_get_state');
      return JSON.parse(state) as Record<string, unknown>;
    } catch (e) {
      console.error('Tauri get_state error:', e);
      const saved = localStorage.getItem('sambavault_saved_state');
      return saved ? (JSON.parse(saved) as Record<string, unknown>) : {};
    }
  } else {
    const saved = localStorage.getItem('sambavault_saved_state');
    return saved ? (JSON.parse(saved) as Record<string, unknown>) : {};
  }
};

export const openInSystemPlayer = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch (err) {
    console.warn('[coreBridge] Failed to decode file path URI component:', err);
  }

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_system_player', { filePath: cleanPath });
      return { success: true, message: res || 'Launched system media player' };
    } catch (e: unknown) {
      console.warn('open_in_system_player error:', e);
      return { success: false, message: getErrorMessage(e) };
    }
  }
  return { success: false, message: 'External player launch is available in desktop app mode' };
};

export const openInVlc = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch (err) {
    console.warn('[coreBridge] Failed to decode VLC file path URI component:', err);
  }

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_vlc', { filePath: cleanPath });
      return { success: true, message: res || 'Launched VLC' };
    } catch (e: unknown) {
      console.warn('open_in_vlc error:', e);
      return { success: false, message: getErrorMessage(e) };
    }
  }

  try {
    const target = cleanPath.startsWith('http://') || cleanPath.startsWith('https://')
      ? cleanPath
      : cleanPath.startsWith('smb://')
      ? cleanPath
      : `${cleanPath}`;
    const uri = `vlc://${target}`;
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = uri;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { success: true, message: 'Dispatched VLC URI protocol' };
    }
    return { success: false, message: `Open this URL in VLC: ${uri}` };
  } catch (err: unknown) {
    return { success: false, message: err instanceof Error ? err.message : 'Failed to dispatch VLC URI' };
  }
};

export const openInIina = async (filePath: string): Promise<{ success: boolean; message: string }> => {
  let cleanPath = (filePath || '').trim().replace(/^file:\/\//i, '');
  try {
    cleanPath = decodeURIComponent(cleanPath);
  } catch (err) {
    console.warn('[coreBridge] Failed to decode IINA file path URI component:', err);
  }

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_in_iina', { filePath: cleanPath });
      return { success: true, message: res || 'Launched IINA' };
    } catch (e: unknown) {
      console.warn('open_in_iina error:', e);
      return { success: false, message: getErrorMessage(e) };
    }
  }

  try {
    const uri = `iina://weblink?url=${encodeURIComponent(cleanPath)}`;
    if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = uri;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return { success: true, message: 'Dispatched IINA URI protocol' };
    }
    return { success: false, message: `Open this URL in IINA: ${uri}` };
  } catch (err: unknown) {
    return { success: false, message: err instanceof Error ? err.message : 'Failed to dispatch IINA URI' };
  }
};

export const getAllMediaFromTauriDb = async (): Promise<MediaMetadata[]> => {
  if (!isTauriEnvironment()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    const items = await invoke<TauriMediaRow[]>('get_all_media');
    if (!Array.isArray(items)) return [];
    return items.map((it) => {
      let genres: string[] = ['Media'];
      try {
        if (it.genres) genres = JSON.parse(it.genres) as string[];
      } catch (err) {
        console.warn('[coreBridge] Failed parsing media genres JSON:', err);
        if (it.genres) genres = [it.genres];
      }
      return {
        id: it.id,
        type: it.media_type || 'series',
        title: it.title,
        originalTitle: it.original_title || it.title,
        overview: it.synopsis || '',
        year: it.year || new Date().getFullYear(),
        rating: it.rating || 0,
        posterUrl: it.poster_url || '',
        fanartUrl: it.fanart_url || it.poster_url || '',
        genres,
        recommendedFolderStructure:
          it.recommended_folder || `${it.media_type === 'series' ? 'Series' : 'Films'}/${it.title}/`,
        recommendedFilenames: [],
        source: 'sqlite-vault',
      };
    });
  } catch (err) {
    console.warn('getAllMediaFromTauriDb error:', err);
    return [];
  }
};

export const saveMediaToTauriDb = async (media: Partial<MediaMetadata>): Promise<boolean> => {
  if (!isTauriEnvironment()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    const dbItem = {
      id: media.id || `media-${Date.now()}`,
      media_type: media.type || 'series',
      title: media.title || 'Untitled',
      original_title: media.originalTitle || media.title || 'Untitled',
      synopsis: media.overview || media.synopsis || media.tagline || media.title || '',
      year: media.year || null,
      rating: media.rating || null,
      poster_url: media.posterUrl || null,
      fanart_url: media.fanartUrl || null,
      genres: Array.isArray(media.genres) ? JSON.stringify(media.genres) : media.genres || null,
      cast: media.cast ? JSON.stringify(media.cast) : null,
      recommended_folder: media.recommendedFolderStructure || null,
      raw_data: JSON.stringify(media),
      file_size_bytes: null,
      created_at: null,
      updated_at: null,
    };
    await invoke('save_media', { media: dbItem });
    return true;
  } catch (err) {
    console.warn('saveMediaToTauriDb error:', err);
    return false;
  }
};

export const openExternalUrl = async (url: string): Promise<boolean> => {
  if (isTauriEnvironment()) {
    try {
      const { open } = await import('@tauri-apps/api/shell');
      await open(url);
      return true;
    } catch (e) {
      console.warn('Tauri shell open error:', e);
    }
  }
  if (typeof document !== 'undefined' && /^https?:\/\//i.test(url)) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }
  return false;
};

export interface TauriFullDiskAccessResult {
  is_macos: boolean;
  has_full_disk_access: boolean;
  platform: string;
  checked_path: string;
  details: string;
  system_settings_path: string;
}

export const checkFullDiskAccessPreflight = async (): Promise<TauriFullDiskAccessResult | null> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      try {
        return await invoke<TauriFullDiskAccessResult>('verify_full_disk_access_preflight');
      } catch (preflightErr) {
        console.warn('[TauriBridge] verify_full_disk_access_preflight unavailable, falling back to check_full_disk_access:', preflightErr);
        return await invoke<TauriFullDiskAccessResult>('check_full_disk_access');
      }
    } catch (e) {
      console.warn('[TauriBridge] Pre-flight FDA check error:', e);
      return null;
    }
  }
  return null;
};

export const openMacosSecurityPrivacy = async (): Promise<string> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<string>('open_macos_security_privacy');
      return res || 'Opened macOS Security & Privacy pane';
    } catch (e: unknown) {
      console.warn('[TauriBridge] Native open_macos_security_privacy failed:', e);
      throw e;
    }
  }
  throw new Error('Not running inside desktop Tauri runtime');
};

export interface TauriChapterBookmark {
  id: string;
  media_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

export const getChapterBookmarksTauri = async (
  mediaId: string
): Promise<TauriChapterBookmark[] | null> => {
  if (!isTauriEnvironment() || !mediaId) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    const items = await invoke<TauriChapterBookmark[]>('get_chapter_bookmarks', { mediaId });
    return Array.isArray(items) ? items : [];
  } catch (err) {
    console.warn('[TauriBridge] get_chapter_bookmarks failed:', err);
    return null;
  }
};

export const addChapterBookmarkTauri = async (
  mediaId: string,
  title: string,
  timestampSeconds: number
): Promise<TauriChapterBookmark | null> => {
  if (!isTauriEnvironment() || !mediaId) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    return await invoke<TauriChapterBookmark>('add_chapter_bookmark', {
      mediaId,
      title,
      timestampSeconds,
    });
  } catch (err) {
    console.warn('[TauriBridge] add_chapter_bookmark failed:', err);
    return null;
  }
};

export const deleteChapterBookmarkTauri = async (
  mediaId: string,
  bookmarkId: string
): Promise<boolean> => {
  if (!isTauriEnvironment() || !mediaId || !bookmarkId) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/tauri');
    await invoke('delete_chapter_bookmark', { mediaId, bookmarkId });
    return true;
  } catch (err) {
    console.warn('[TauriBridge] delete_chapter_bookmark failed:', err);
    return false;
  }
};
