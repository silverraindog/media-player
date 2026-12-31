import { applyVaultStatePatch, VaultStateSections } from '../vaultStateDiff';
import {
  CacheResponder,
  CachedChapterBookmark,
  CachedCollectionRecord,
  CachedMediaRecord,
  CachedPlaybackSettings,
  CachedSmartPlaylistRecord,
  CollectionSaveInput,
  JsonRecord,
} from './offlineTypes';

export interface MediaCollectionsFallbackAdapter {
  getCollections: () => CachedCollectionRecord[];
  saveCollection: (col: CollectionSaveInput) => CachedCollectionRecord;
  deleteCollection: (id: string) => boolean;
  getSmartPlaylists: () => CachedSmartPlaylistRecord[];
  saveSmartPlaylist: (pl: CachedSmartPlaylistRecord) => void;
  deleteSmartPlaylist: (id: string) => boolean;
  getPlaybackSettings: (mediaId: string) => CachedPlaybackSettings;
  savePlaybackSettings: (
    mediaId: string,
    patch: { subtitleOffsetMs?: number; lastWatchedSeconds?: number; playbackSpeed?: number }
  ) => CachedPlaybackSettings;
  getChapterBookmarks: (mediaId: string) => CachedChapterBookmark[];
  addChapterBookmark: (mediaId: string, title: string, timestampSeconds: number) => CachedChapterBookmark;
  deleteChapterBookmark: (mediaId: string, bookmarkId: string) => boolean;
  getCachedMediaItems: () => CachedMediaRecord[];
  clearAll: () => void;
}

function offline503(payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify(payload), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function handleMediaVaultFallbackRoute(
  path: string,
  urlStr: string,
  method: string,
  bodyObj: JsonRecord | null,
  respondWithCache: CacheResponder,
  adapter: MediaCollectionsFallbackAdapter
): Response | null {
  if (path === '/api/collections') {
    if (method === 'GET') {
      const collections = adapter.getCollections();
      return respondWithCache({ success: true, collections, source: 'local_storage_cache' });
    }
    if (method === 'POST') {
      const collection = adapter.saveCollection((bodyObj || {}) as CollectionSaveInput);
      return respondWithCache({ success: true, collection, source: 'local_storage_cache' });
    }
  }

  if (path.startsWith('/api/collections/')) {
    const id = decodeURIComponent(path.replace('/api/collections/', ''));
    if (method === 'PUT') {
      const collection = adapter.saveCollection({ ...((bodyObj || {}) as CollectionSaveInput), id });
      return respondWithCache({ success: true, collection, source: 'local_storage_cache' });
    }
    if (method === 'DELETE') {
      adapter.deleteCollection(id);
      return respondWithCache({ success: true, source: 'local_storage_cache' });
    }
  }

  if (path === '/api/playlists') {
    if (method === 'GET') {
      const playlists = adapter.getSmartPlaylists();
      return respondWithCache({ success: true, playlists, source: 'local_storage_cache' });
    }
    if (method === 'POST') {
      const id = typeof bodyObj?.id === 'string' ? bodyObj.id.trim() : '';
      const name = typeof bodyObj?.name === 'string' ? bodyObj.name.trim() : '';
      if (!id || !name) {
        return respondWithCache({ success: false, error: 'Playlist id and name are required' }, 400);
      }
      const rawRules = bodyObj?.rules;
      const rules =
        rawRules && typeof rawRules === 'object' && !Array.isArray(rawRules)
          ? (rawRules as Record<string, unknown>)
          : {};
      adapter.saveSmartPlaylist({
        id,
        name,
        description: typeof bodyObj?.description === 'string' ? bodyObj.description : '',
        rules,
        createdAt: typeof bodyObj?.createdAt === 'string' ? bodyObj.createdAt : new Date().toISOString(),
      });
      return respondWithCache({ success: true, source: 'local_storage_cache' });
    }
  }

  if (path.startsWith('/api/playlists/') && method === 'DELETE') {
    const id = decodeURIComponent(path.replace('/api/playlists/', '')).trim();
    if (!id) {
      return respondWithCache({ success: false, error: 'Playlist id is required' }, 400);
    }
    adapter.deleteSmartPlaylist(id);
    return respondWithCache({ success: true, source: 'local_storage_cache' });
  }

  const playbackSettingsMatch = path.match(/^\/api\/media\/settings\/([^/]+)$/);
  if (playbackSettingsMatch) {
    const mediaId = decodeURIComponent(playbackSettingsMatch[1]).trim();
    if (!mediaId) {
      return respondWithCache({ error: 'Media id is required' }, 400);
    }
    if (method === 'GET') {
      const settings = adapter.getPlaybackSettings(mediaId);
      return respondWithCache({ success: true, settings, source: 'local_storage_cache' });
    }
    if (method === 'POST') {
      const settings = adapter.savePlaybackSettings(mediaId, {
        subtitleOffsetMs:
          bodyObj?.subtitleOffsetMs !== undefined ? Number(bodyObj.subtitleOffsetMs) : undefined,
        lastWatchedSeconds:
          bodyObj?.lastWatchedSeconds !== undefined ? Number(bodyObj.lastWatchedSeconds) : undefined,
        playbackSpeed:
          bodyObj?.playbackSpeed !== undefined ? Number(bodyObj.playbackSpeed) : undefined,
      });
      return respondWithCache({ success: true, settings, source: 'local_storage_cache' });
    }
  }

  const bookmarkCollectionMatch = path.match(/^\/api\/media\/settings\/([^/]+)\/bookmarks$/);
  if (bookmarkCollectionMatch) {
    const mediaId = decodeURIComponent(bookmarkCollectionMatch[1]).trim();
    if (!mediaId) {
      return respondWithCache({ error: 'Media id is required' }, 400);
    }
    if (method === 'GET') {
      const bookmarks = adapter.getChapterBookmarks(mediaId);
      return respondWithCache({ success: true, bookmarks, source: 'local_storage_cache' });
    }
    if (method === 'POST') {
      const title = typeof bodyObj?.title === 'string' ? bodyObj.title.trim() : '';
      if (!title) {
        return respondWithCache({ error: 'Bookmark title is required' }, 400);
      }
      const parsedTs = Number(bodyObj?.timestampSeconds);
      if (!Number.isFinite(parsedTs) || parsedTs < 0) {
        return respondWithCache({ error: 'Valid non-negative timestampSeconds is required' }, 400);
      }
      const bookmark = adapter.addChapterBookmark(mediaId, title, parsedTs);
      return respondWithCache({ success: true, bookmark, source: 'local_storage_cache' }, 201);
    }
  }

  const bookmarkItemMatch = path.match(/^\/api\/media\/settings\/([^/]+)\/bookmarks\/([^/]+)$/);
  if (bookmarkItemMatch && method === 'DELETE') {
    const mediaId = decodeURIComponent(bookmarkItemMatch[1]).trim();
    const bookmarkId = decodeURIComponent(bookmarkItemMatch[2]).trim();
    const removed = adapter.deleteChapterBookmark(mediaId, bookmarkId);
    if (!removed) {
      return respondWithCache({ error: 'Bookmark not found' }, 404);
    }
    return respondWithCache({ success: true, id: bookmarkId, source: 'local_storage_cache' });
  }

  if (path === '/api/db/schema/ensure-indexes') {
    return respondWithCache({
      success: true,
      indexes: [
        'idx_media_items_title',
        'idx_media_items_type',
        'idx_media_items_title_nocase',
        'idx_media_items_type_title',
        'idx_media_items_updated_at',
        'idx_media_items_type_updated_at',
        'idx_media_items_type_year_title',
        'idx_media_items_type_rating_title',
        'idx_media_items_year_rating',
        'idx_media_items_type_year_rating_title',
      ],
      watchlistIndexes: [
        'idx_watchlist_media_id',
        'idx_watchlist_type_added_at',
        'idx_watchlist_type_year_title',
        'idx_watchlist_type_rating_title',
      ],
      source: 'local_storage_cache',
    });
  }

  if (path === '/api/db/media') {
    const cached = adapter.getCachedMediaItems();
    const queryStr = urlStr.includes('?') ? urlStr.slice(urlStr.indexOf('?') + 1) : '';
    const params = new URLSearchParams(queryStr);
    let filtered = [...cached];

    const typeParam = (params.get('type') || '').trim().toLowerCase();
    if (typeParam && typeParam !== 'all' && typeParam !== 'collections') {
      if (typeParam === 'movie' || typeParam === 'movies') {
        filtered = filtered.filter((it) => String(it.media_type || it.type || '').toLowerCase() === 'movie');
      } else if (typeParam === 'series' || typeParam === 'tv' || typeParam === 'shows') {
        filtered = filtered.filter((it) => String(it.media_type || it.type || '').toLowerCase() === 'series');
      } else if (
        typeParam === 'album' ||
        typeParam === 'albums' ||
        typeParam === 'music' ||
        typeParam === 'audio'
      ) {
        filtered = filtered.filter((it) =>
          ['album', 'music', 'audio'].includes(String(it.media_type || it.type || '').toLowerCase())
        );
      } else {
        filtered = filtered.filter((it) => String(it.media_type || it.type || '').toLowerCase() === typeParam);
      }
    }

    const yearVal = params.get('year') ? parseInt(String(params.get('year')), 10) : NaN;
    const yearMinVal = params.get('yearMin') ? parseInt(String(params.get('yearMin')), 10) : NaN;
    const yearMaxVal = params.get('yearMax') ? parseInt(String(params.get('yearMax')), 10) : NaN;
    if (Number.isFinite(yearVal) && yearVal > 0) {
      filtered = filtered.filter((it) => Number(it.year) === yearVal);
    } else {
      if (Number.isFinite(yearMinVal) && yearMinVal > 0) {
        filtered = filtered.filter((it) => Number(it.year || 0) >= yearMinVal);
      }
      if (Number.isFinite(yearMaxVal) && yearMaxVal > 0) {
        filtered = filtered.filter((it) => Number(it.year || 0) <= yearMaxVal);
      }
    }

    const minRatingVal = params.get('minRating') ? parseFloat(String(params.get('minRating'))) : NaN;
    if (Number.isFinite(minRatingVal) && minRatingVal > 0) {
      filtered = filtered.filter((it) => Number(it.rating || 0) >= minRatingVal);
    }

    const searchParam = (params.get('search') || '').trim().toLowerCase();
    if (searchParam) {
      filtered = filtered.filter(
        (it) =>
          String(it.title || '').toLowerCase().includes(searchParam) ||
          String(it.original_title || it.originalTitle || '').toLowerCase().includes(searchParam)
      );
    }

    const sortParam = (params.get('sort') || '').trim().toLowerCase();
    const cmpTitle = (a: CachedMediaRecord, b: CachedMediaRecord) =>
      String(a.title || '').localeCompare(String(b.title || ''));
    if (sortParam === 'year-desc') {
      filtered.sort(
        (a, b) =>
          Number(b.year || 0) - Number(a.year || 0) ||
          Number(b.rating || 0) - Number(a.rating || 0) ||
          cmpTitle(a, b)
      );
    } else if (sortParam === 'year-asc') {
      filtered.sort((a, b) => Number(a.year || 0) - Number(b.year || 0) || cmpTitle(a, b));
    } else if (sortParam === 'rating-desc') {
      filtered.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || cmpTitle(a, b));
    } else if (sortParam === 'rating-asc') {
      filtered.sort((a, b) => Number(a.rating || 0) - Number(b.rating || 0) || cmpTitle(a, b));
    } else if (sortParam === 'title-asc') {
      filtered.sort(cmpTitle);
    } else if (sortParam === 'title-desc') {
      filtered.sort((a, b) => cmpTitle(b, a));
    }

    const rawLimit = params.get('limit') ? parseInt(String(params.get('limit')), 10) : NaN;
    const rawOffset = params.get('offset') ? parseInt(String(params.get('offset')), 10) : 0;
    if (Number.isFinite(rawOffset) && rawOffset > 0) {
      filtered = filtered.slice(rawOffset);
    }
    if (Number.isFinite(rawLimit) && rawLimit > 0) {
      filtered = filtered.slice(0, Math.min(rawLimit, 500));
    }

    return respondWithCache({
      success: true,
      count: filtered.length,
      items: filtered,
      source: 'local_storage_cache',
    });
  }

  if (path === '/api/db/reset' && (method === 'POST' || method === 'DELETE')) {
    adapter.clearAll();
    return new Response(
      JSON.stringify({ success: true, message: 'Database and local cache completely reset.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (path === '/api/vault/state') {
    if ((method === 'POST' || method === 'PATCH') && bodyObj) {
      try {
        if (typeof localStorage !== 'undefined') {
          let existingState: VaultStateSections | null = null;
          const raw = localStorage.getItem('sambavault_persistent_vault_state');
          if (raw) existingState = JSON.parse(raw) as VaultStateSections;
          const merged = applyVaultStatePatch(existingState, bodyObj as Partial<VaultStateSections>);
          localStorage.setItem('sambavault_persistent_vault_state', JSON.stringify(merged));
        }
      } catch (err) {
        console.warn('[localDatabaseFallback] Failed saving patched vault state:', err);
      }
      return new Response(
        JSON.stringify({ success: true, savedAt: new Date().toISOString() }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    let savedState: VaultStateSections | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('sambavault_persistent_vault_state');
        if (raw) savedState = JSON.parse(raw) as VaultStateSections;
      }
    } catch (err) {
      console.warn('[localDatabaseFallback] Failed reading saved vault state:', err);
    }
    return respondWithCache({
      success: true,
      hasSavedState: Boolean(savedState),
      state: savedState,
      source: 'local_storage_cache',
    });
  }

  if (path.startsWith('/api/vault/')) {
    return offline503({
      success: false,
      offline: true,
      error: `Backend server unreachable: cannot load vault data for ${path} while offline.`,
      source: 'offline',
    });
  }

  if (path === '/api/metadata/categorize') {
    return offline503({
      success: false,
      offline: true,
      error: 'Backend server unreachable: metadata categorization requires the local server.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/whoami' || path === '/api/samba/who-am-i') {
    return offline503({
      success: false,
      offline: true,
      error: 'Backend server unreachable: cannot inspect host POSIX or SMB identity while offline.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/user-info') {
    return offline503({
      success: false,
      offline: true,
      error: 'Backend server unreachable: cannot query server process user info while offline.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/scan-volume' || path === '/api/samba/scan') {
    return offline503({
      success: false,
      offline: true,
      items: [],
      errors: ['Backend server unreachable: cannot scan Samba volume while offline.'],
      totalScanned: 0,
      error: 'Backend server unreachable: cannot scan Samba volume while offline.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/quick-scan') {
    return offline503({
      success: false,
      offline: true,
      topLevelDirectories: [],
      error: 'Backend server unreachable: cannot run quick scan while offline.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/network-diagnostics') {
    const rawHost = String(bodyObj?.server || bodyObj?.host || '').trim();
    const targetHost = rawHost
      .replace(/^(smb:)?\/\//i, '')
      .replace(/^\\\\/, '')
      .split('/')[0]
      .split('\\')[0]
      .trim();
    const targetShare = String(bodyObj?.share || '').trim();
    const mountPath = String(bodyObj?.mountPath || '').trim();
    const targetLabel = targetHost && targetShare ? `//${targetHost}/${targetShare}` : 'configured Samba share';
    return offline503({
      success: false,
      offline: true,
      server: targetHost,
      share: targetShare,
      mountPath,
      target: targetHost && targetShare ? `//${targetHost}/${targetShare}` : '',
      smbVersion: 'Unknown',
      smbDialect: 'Unavailable (offline)',
      smbCapabilities: [],
      isMounted: false,
      smbSource: 'offline',
      ping: {
        samples: [],
        packetsSent: 0,
        packetsReceived: 0,
        packetLossPercent: 100,
        minLatencyMs: null,
        avgLatencyMs: null,
        maxLatencyMs: null,
        jitterMs: null,
      },
      smbPort445: { open: false, latencyMs: null },
      netbiosPort139: { open: false, latencyMs: null },
      qualityRating: 'unavailable',
      healthScore: 0,
      timestamp: new Date().toISOString(),
      error: `Backend server unreachable: cannot run real network diagnostics for ${targetLabel}.`,
      source: 'offline',
      logs: [
        `[OFFLINE] Backend diagnostics service unavailable for ${targetLabel}`,
        '[INFO] Real ICMP/SMB port checks require the local Node server or desktop app.',
      ],
    });
  }

  if (path === '/api/samba/sync-scan') {
    return offline503({
      success: false,
      offline: true,
      results: [],
      count: 0,
      error: 'Backend server unreachable: cannot scan Samba share while offline.',
      source: 'offline',
    });
  }

  if (path === '/api/samba/batch-verify') {
    return offline503({
      success: false,
      offline: true,
      results: {},
      verifiedCount: 0,
      error: 'Backend server unreachable: cannot verify Samba paths while offline.',
      source: 'offline',
    });
  }

  if (path.startsWith('/api/')) {
    return offline503({
      success: false,
      offline: true,
      fallback: true,
      error: `Backend server unreachable for ${method} ${path}.`,
      source: 'offline',
    });
  }

  return null;
}
