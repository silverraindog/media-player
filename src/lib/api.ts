import { invoke } from '@tauri-apps/api/tauri';
import { applyVaultStatePatch, isVaultStatePatch, VaultStateSections } from '../utils/vaultStateDiff';
import { clearOfflineCacheActive } from '../utils/offlineStatusStore';

interface CustomTauriWindow {
  __TAURI__?: unknown;
  __TAURI_IPC__?: unknown;
  __EXPRESS_PORT__?: number;
}

function getTauriWindow(): (Window & CustomTauriWindow) | null {
  return typeof window !== 'undefined' ? (window as unknown as Window & CustomTauriWindow) : null;
}

export const isTauri = typeof window !== 'undefined' && Boolean(
  getTauriWindow()?.__TAURI__ ||
  getTauriWindow()?.__TAURI_IPC__ ||
  window.location.protocol === 'tauri:' ||
  window.location.origin.includes('tauri.localhost')
);

export function resolveBackendUrl(endpoint: string): string {
  if (!endpoint || !endpoint.startsWith('/')) return endpoint;
  if (
    typeof window !== 'undefined' &&
    (isTauri || window.location.origin.includes('localhost:1420'))
  ) {
    const backendPort = getTauriWindow()?.__EXPRESS_PORT__ || 3000;
    return `http://localhost:${backendPort}${endpoint}`;
  }
  return endpoint;
}

export async function apiCall<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  if (isTauri) {
    // Never intercept streaming media endpoints with native database commands
    if (endpoint.startsWith('/api/media/stream') || endpoint.startsWith('/api/samba/stream') || endpoint.includes('/stream')) {
      const url = resolveBackendUrl(endpoint);
      return window.fetch(url, options).then((r) => r.json()) as unknown as T;
    }

    // Map REST endpoints to native Tauri commands writing to ~/.media-player
    const isLibraryMediaEndpoint = (
      endpoint === '/api/media' ||
      endpoint.startsWith('/api/media?') ||
      endpoint.startsWith('/api/db/media') ||
      endpoint.startsWith('/api/media/movies') ||
      endpoint.startsWith('/api/media/series') ||
      endpoint.startsWith('/api/media/music') ||
      endpoint.startsWith('/api/media/albums')
    );

    if (isLibraryMediaEndpoint && (!options.method || options.method === 'GET')) {
      let typeParam = '';
      if (endpoint.includes('?')) {
        try {
          typeParam = new URL(endpoint, 'http://localhost').searchParams.get('type') || '';
        } catch (err) {
          console.warn('[apiCall] Failed parsing query params for endpoint:', endpoint, err);
        }
      }
      if (endpoint.includes('/movies') || typeParam.toLowerCase() === 'movie' || typeParam.toLowerCase() === 'movies') {
        const items = await invoke<unknown[]>('get_movies').catch((err) => {
          console.warn('[apiCall] Tauri get_movies IPC failed, falling back to empty list:', err);
          return [];
        });
        return { success: true, count: items.length, items } as unknown as T;
      }
      if (endpoint.includes('/series') || typeParam.toLowerCase() === 'series') {
        const items = await invoke<unknown[]>('get_series').catch((err) => {
          console.warn('[apiCall] Tauri get_series IPC failed, falling back to empty list:', err);
          return [];
        });
        return { success: true, count: items.length, items } as unknown as T;
      }
      if (endpoint.includes('/music') || endpoint.includes('/albums') || typeParam.toLowerCase() === 'music' || typeParam.toLowerCase() === 'album' || typeParam.toLowerCase() === 'albums') {
        const items = await invoke<unknown[]>('get_albums').catch((err) => {
          console.warn('[apiCall] Tauri get_albums IPC failed, falling back to empty list:', err);
          return [];
        });
        return { success: true, count: items.length, items } as unknown as T;
      }
      const items = await invoke<unknown[]>('get_all_media').catch((err) => {
        console.warn('[apiCall] Tauri get_all_media IPC failed, falling back to empty list:', err);
        return [];
      });
      return { success: true, count: items.length, items } as unknown as T;
    }
    if (endpoint === '/api/db/media' && options.method === 'POST') {
      const media = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      return invoke<T>('save_media', { media });
    }
    if (endpoint === '/api/db/media/batch' && options.method === 'POST') {
      const payload = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      const items = Array.isArray(payload?.items) ? payload.items : [];
      const rustItems = items.map((m: Record<string, unknown>) => ({
        id: m.id,
        media_type: m.type || m.media_type || 'series',
        title: m.title,
        original_title: m.originalTitle || null,
        synopsis: m.overview || m.synopsis || '',
        year: m.year || null,
        rating: m.rating || null,
        poster_url: m.posterUrl || m.poster_url || null,
        fanart_url: m.fanartUrl || m.fanart_url || null,
        genres: typeof m.genres === 'string' ? m.genres : JSON.stringify(m.genres || []),
        cast: typeof m.cast === 'string' ? m.cast : JSON.stringify(m.cast || []),
        recommended_folder: m.recommendedFolderStructure || m.recommended_folder || null,
        file_path: m.path || m.file_path || null,
        raw_data: JSON.stringify(m),
        file_size_bytes: m.fileSizeBytes || null,
        created_at: m.createdAt || null,
        updated_at: m.updatedAt || null,
      }));
      await invoke('save_media_batch', { items: rustItems });
      return { success: true, count: rustItems.length } as unknown as T;
    }
    if (endpoint === '/api/vault/state' && (!options.method || options.method === 'GET')) {
      const stateJson = await invoke<string | null>('get_vault_state').catch((err) => {
        console.warn('[apiCall] Tauri get_vault_state IPC failed, checking localStorage fallback:', err);
        return null;
      });
      if (stateJson) {
        try {
          return { success: true, hasSavedState: true, state: JSON.parse(stateJson) } as unknown as T;
        } catch (err) {
          console.warn('[apiCall] Failed parsing Tauri vault state JSON:', err);
        }
      }
      // Check localStorage fallback
      try {
        const local = localStorage.getItem('sambavault_persistent_vault_state');
        if (local) {
          return { success: true, hasSavedState: true, state: JSON.parse(local) } as unknown as T;
        }
      } catch (err) {
        console.warn('[apiCall] Failed reading localStorage vault state fallback:', err);
      }
      return { success: false, hasSavedState: false, state: null } as unknown as T;
    }
    if (endpoint === '/api/vault/state' && (options.method === 'POST' || options.method === 'PATCH')) {
      const incomingObj =
        typeof options.body === 'string'
          ? (() => {
              try {
                return JSON.parse(options.body);
              } catch {
                return null;
              }
            })()
          : options.body;

      let stateToPersist = incomingObj;
      if (incomingObj && (options.method === 'PATCH' || isVaultStatePatch(incomingObj))) {
        let existingState: VaultStateSections | null = null;
        try {
          const local = localStorage.getItem('sambavault_persistent_vault_state');
          if (local) existingState = JSON.parse(local) as VaultStateSections;
        } catch (err) {
          console.warn('[apiCall] Failed reading existing localStorage vault state for patch:', err);
        }
        if (!existingState) {
          const diskJson = await invoke<string | null>('get_vault_state').catch((err) => {
            console.warn('[apiCall] Tauri get_vault_state IPC failed during patch merge:', err);
            return null;
          });
          if (diskJson) {
            try {
              existingState = JSON.parse(diskJson) as VaultStateSections;
            } catch (err) {
              console.warn('[apiCall] Failed parsing existing Tauri vault state for patch:', err);
            }
          }
        }
        stateToPersist = applyVaultStatePatch(existingState, incomingObj);
      }

      const bodyStr = stateToPersist
        ? JSON.stringify(stateToPersist)
        : typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body);
      try {
        localStorage.setItem('sambavault_persistent_vault_state', bodyStr);
      } catch (err) {
        console.warn('[apiCall] Failed writing vault state to localStorage:', err);
      }
      await invoke('save_vault_state', { stateJson: bodyStr }).catch((err) => {
        console.warn('[apiCall] save_vault_state Tauri IPC error:', err);
      });
      return { success: true } as unknown as T;
    }
    if (endpoint === '/api/db/watchlist' && (!options.method || options.method === 'GET')) {
      const stored = localStorage.getItem('media_vault_watchlist_cache');
      const list = stored ? JSON.parse(stored) : [];
      return { success: true, watchlist: list, count: list.length } as unknown as T;
    }
    if (endpoint === '/api/db/reset') {
      await invoke('reset_database').catch((err) => {
        console.warn('[apiCall] Tauri reset_database IPC failed during reset:', err);
      });
      await invoke('save_vault_state', { stateJson: JSON.stringify({ mediaLibrary: [], sambaTree: [] }) }).catch((err) => {
        console.warn('[apiCall] Tauri save_vault_state IPC failed during reset:', err);
      });
      try {
        localStorage.removeItem('sambavault_persistent_vault_state');
      } catch (err) {
        console.warn('[apiCall] Failed clearing localStorage vault state on reset:', err);
      }
      return { success: true } as unknown as T;
    }
    if (endpoint === '/api/metadata/generate-synopsis') {
      const { title, type, year } = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      return invoke<T>('generate_synopsis', { title, mediaType: type, year });
    }
    if (endpoint === '/api/db/progress/update') {
      const progress = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
      return invoke<T>('update_watch_progress', { progress });
    }
  }

  // Fallback to fetch for Node/Express dev server / web
  try {
    let effectiveUrl = endpoint;
    if (isTauri && effectiveUrl.startsWith('/')) {
      const backendPort = getTauriWindow()?.__EXPRESS_PORT__ || 3000;
      effectiveUrl = `http://localhost:${backendPort}${effectiveUrl}`;
    }
    const res = await window.fetch(effectiveUrl, options);
    if (!res.ok) throw new Error(`API error: ${res.statusText}`);
    clearOfflineCacheActive();
    return res.json();
  } catch (err) {
    // If backend fetch failed, use localDbFallback
    let bodyObj: Record<string, unknown> | null = null;
    if (options.body && typeof options.body === 'string') {
      try {
        bodyObj = JSON.parse(options.body);
      } catch (parseErr) {
        console.warn('[apiCall] Failed parsing request body JSON for fallback:', parseErr);
      }
    }
    const { localDbFallback } = await import('../utils/localDatabaseFallback');
    const fallbackResponse = localDbFallback.handleDbRequestFallback(
      endpoint,
      (options.method || 'GET').toUpperCase(),
      bodyObj
    );
    if (fallbackResponse) {
      const payload = await fallbackResponse.json();
      if (!fallbackResponse.ok) {
        console.warn(`[apiCall] Offline fallback returned HTTP ${fallbackResponse.status} for ${endpoint}:`, payload?.error || err);
        throw new Error(payload?.error || `Backend server unreachable (HTTP ${fallbackResponse.status})`);
      }
      return payload;
    }
    console.warn(`[apiCall] Request failed with no offline fallback for ${endpoint}:`, err);
    throw err;
  }
}
