import { generateId } from './idGenerator';
import { markOfflineCacheActive } from './offlineStatusStore';
import { handleHistoryWatchlistFallbackRoute } from './fallback/offlineHistoryWatchlistFallback';
import { handleMediaVaultFallbackRoute } from './fallback/offlineMediaCollectionsFallback';
import type {
  CachedChapterBookmark,
  CachedCollectionRecord,
  CachedMediaRecord,
  CachedPlaybackSettings,
  CachedSmartPlaylistRecord,
  CachedWatchHistoryInput,
  CachedWatchHistoryRecord,
  CachedWatchlistRecord,
  CollectionSaveInput,
  JsonRecord,
  WatchHistoryQueryOptions,
  WatchlistToggleInput,
} from './fallback/offlineTypes';

export type {
  CachedWatchHistoryRecord,
  CachedWatchlistRecord,
  CachedCollectionRecord,
  CachedChapterBookmark,
  CachedSmartPlaylistRecord,
  CachedPlaybackSettings,
  CachedMediaRecord,
  WatchHistoryQueryOptions,
} from './fallback/offlineTypes';

const STORAGE_KEYS = {
  WATCH_HISTORY: 'media_vault_watch_history_cache',
  WATCHLIST: 'media_vault_watchlist_cache',
  MEDIA_ITEMS: 'media_vault_media_items_cache',
  PROGRESS: 'media_vault_progress_cache',
  COLLECTIONS: 'media_vault_collections_cache',
  CHAPTER_BOOKMARKS: 'media_vault_chapter_bookmarks_cache',
  SMART_PLAYLISTS: 'media_vault_smart_playlists_cache',
  PLAYBACK_SETTINGS: 'media_vault_playback_settings_cache',
};

const INITIAL_WATCH_HISTORY: CachedWatchHistoryRecord[] = [];

class LocalDatabaseFallbackService {
  private getJson<T>(key: string, defaultVal: T): T {
    if (typeof window === 'undefined' || !window.localStorage) return defaultVal;
    try {
      const item = localStorage.getItem(key);
      return item ? (JSON.parse(item) as T) : defaultVal;
    } catch {
      return defaultVal;
    }
  }

  private setJson<T>(key: string, val: T): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.warn('[LocalDbFallback] Failed to write cache to localStorage:', e);
    }
  }

  public getWatchHistory(
    limitOrOptions: number | WatchHistoryQueryOptions = 100,
    legacyMediaType?: string,
    legacySearch?: string
  ): CachedWatchHistoryRecord[] {
    const opts: WatchHistoryQueryOptions =
      typeof limitOrOptions === 'object' && limitOrOptions !== null
        ? limitOrOptions
        : {
            limit: typeof limitOrOptions === 'number' ? limitOrOptions : 100,
            mediaType: legacyMediaType,
            search: legacySearch,
          };
    const limit = Number.isFinite(Number(opts.limit))
      ? Math.max(1, Math.min(Number(opts.limit), 5000))
      : 100;
    const offset =
      Number.isFinite(Number(opts.offset)) && Number(opts.offset) > 0
        ? Math.floor(Number(opts.offset))
        : 0;
    const mediaType = opts.mediaType;
    const status = (opts.status || '').trim().toLowerCase();
    const sort = (opts.sort || 'recent').trim().toLowerCase();
    const search = opts.search;

    let history = this.getJson<CachedWatchHistoryRecord[]>(
      STORAGE_KEYS.WATCH_HISTORY,
      INITIAL_WATCH_HISTORY
    );
    if (!Array.isArray(history) || history.length === 0) {
      history = INITIAL_WATCH_HISTORY;
      this.setJson(STORAGE_KEYS.WATCH_HISTORY, history);
    }

    let filtered = [...history];
    const lowerType = (mediaType || '').trim().toLowerCase();
    if (lowerType && lowerType !== 'all') {
      if (lowerType === 'movie' || lowerType === 'movies') {
        filtered = filtered.filter((h) => String(h.media_type || 'movie').toLowerCase() === 'movie');
      } else if (lowerType === 'series' || lowerType === 'tv' || lowerType === 'shows') {
        filtered = filtered.filter((h) => String(h.media_type || 'movie').toLowerCase() === 'series');
      } else if (
        lowerType === 'album' ||
        lowerType === 'albums' ||
        lowerType === 'music' ||
        lowerType === 'audio'
      ) {
        filtered = filtered.filter((h) =>
          ['album', 'music', 'audio'].includes(String(h.media_type || 'movie').toLowerCase())
        );
      } else {
        filtered = filtered.filter((h) => String(h.media_type || 'movie').toLowerCase() === lowerType);
      }
    }

    if (status === 'completed') {
      filtered = filtered.filter(
        (h) => Number(h.is_completed || 0) === 1 || Number(h.progress_percentage || 0) >= 90
      );
    } else if (status === 'in-progress') {
      filtered = filtered.filter(
        (h) => Number(h.is_completed || 0) === 0 && Number(h.progress_percentage || 0) < 90
      );
    }

    if (search && search.trim().length > 0) {
      const term = search.toLowerCase().trim();
      filtered = filtered.filter(
        (h) =>
          (h.title && String(h.title).toLowerCase().includes(term)) ||
          (h.episode_title && String(h.episode_title).toLowerCase().includes(term))
      );
    }

    filtered.sort((a, b) => {
      if (sort === 'progress-desc') {
        const diff = Number(b.progress_percentage || 0) - Number(a.progress_percentage || 0);
        if (diff !== 0) return diff;
      } else if (sort === 'title-asc') {
        const titleDiff = String(a.title || '').localeCompare(String(b.title || ''), undefined, {
          sensitivity: 'base',
        });
        if (titleDiff !== 0) return titleDiff;
      }
      return new Date(b.watched_at || 0).getTime() - new Date(a.watched_at || 0).getTime();
    });

    return filtered.slice(offset, offset + limit);
  }

  public saveWatchHistoryItem(item: CachedWatchHistoryInput): CachedWatchHistoryRecord {
    const history = this.getWatchHistory(1000);
    const id = item.id || generateId('hist');
    const dur = Math.max(0, Number(item.duration_seconds || 0));
    const pos = Math.max(0, Number(item.playback_position_seconds || 0));
    const pct =
      item.progress_percentage !== undefined
        ? Number(item.progress_percentage)
        : dur > 0
        ? Number(((pos / dur) * 100).toFixed(1))
        : 0;

    const record: CachedWatchHistoryRecord = {
      id,
      media_id: item.media_id || '',
      series_id: item.series_id || '',
      media_type: item.media_type || (item.series_id || item.season_number ? 'series' : 'movie'),
      title: item.title || 'Untitled',
      season_number: item.season_number || null,
      episode_number: item.episode_number || null,
      episode_title: item.episode_title || null,
      poster_url: item.poster_url || '',
      duration_seconds: dur,
      playback_position_seconds: pos,
      progress_percentage: pct,
      is_completed: item.is_completed ? 1 : pct >= 90 ? 1 : 0,
      watched_at: item.watched_at || new Date().toISOString(),
    };

    const existingIdx = history.findIndex((h) => {
      if (item.series_id && item.season_number && item.episode_number) {
        return (
          h.series_id === item.series_id &&
          h.season_number === item.season_number &&
          h.episode_number === item.episode_number
        );
      }
      if (item.media_id && h.media_id === item.media_id) return true;
      if (h.title && item.title && h.title.toLowerCase() === item.title.toLowerCase()) return true;
      return h.id === id;
    });

    if (existingIdx >= 0) {
      history[existingIdx] = { ...history[existingIdx], ...record };
    } else {
      history.unshift(record);
    }

    this.setJson(STORAGE_KEYS.WATCH_HISTORY, history);
    return record;
  }

  public deleteWatchHistoryItem(id: string): boolean {
    const history = this.getWatchHistory(1000);
    const updated = history.filter((h) => h.id !== id);
    this.setJson(STORAGE_KEYS.WATCH_HISTORY, updated);
    return true;
  }

  public clearWatchHistory(): boolean {
    this.setJson(STORAGE_KEYS.WATCH_HISTORY, []);
    return true;
  }

  public clearAll(): void {
    this.setJson(STORAGE_KEYS.WATCH_HISTORY, []);
    this.setJson(STORAGE_KEYS.WATCHLIST, []);
    this.setJson(STORAGE_KEYS.MEDIA_ITEMS, []);
    this.setJson(STORAGE_KEYS.PROGRESS, []);
    this.setJson(STORAGE_KEYS.COLLECTIONS, []);
    this.setJson(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    this.setJson(STORAGE_KEYS.SMART_PLAYLISTS, []);
    this.setJson(STORAGE_KEYS.PLAYBACK_SETTINGS, {});
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem('sambavault_media_library_v2');
        localStorage.removeItem('sambavault_persistent_vault_state');
        localStorage.removeItem('samba_vault_tree');
        localStorage.removeItem('samba_vault_last_scan_summary');
        localStorage.removeItem('samba_vault_last_scan_errors');
        localStorage.removeItem('media_vault_watchlist_cache');
        localStorage.removeItem('sambavault_sqlite_persistent_cache');
        localStorage.removeItem('sambavault_saved_state');
        localStorage.removeItem('samba_vault_mount_mappings');
        localStorage.removeItem('samba_path_debug_logs');
        localStorage.setItem('sambavault_db_reset', 'true');
      }
    } catch (err) {
      console.warn('[localDatabaseFallback] Failed marking DB reset flag in localStorage:', err);
    }
  }

  public syncWatchHistoryFromApi(items: CachedWatchHistoryRecord[]): void {
    if (Array.isArray(items) && items.length > 0) {
      this.setJson(STORAGE_KEYS.WATCH_HISTORY, items);
    }
  }

  public getWatchlist(): CachedWatchlistRecord[] {
    return this.getJson<CachedWatchlistRecord[]>(STORAGE_KEYS.WATCHLIST, []);
  }

  public toggleWatchlist(item: WatchlistToggleInput): { inWatchlist: boolean } {
    const list = this.getWatchlist();
    const mediaId = item.media_id || item.mediaId || item.id || '';
    const existsIdx = list.findIndex((w) => (w.media_id || w.id) === mediaId);
    let inWatchlist = false;

    if (existsIdx >= 0) {
      list.splice(existsIdx, 1);
      inWatchlist = false;
    } else {
      list.unshift({
        id: `wl-${Date.now()}`,
        media_id: mediaId,
        title: item.title || 'Untitled',
        media_type: item.media_type || item.type || 'movie',
        year: item.year ?? null,
        rating: item.rating ?? null,
        poster_url: item.poster_url || item.posterUrl || '',
        genres: item.genres
          ? Array.isArray(item.genres)
            ? item.genres.join(', ')
            : item.genres
          : '',
        synopsis: item.synopsis || item.overview || '',
        added_at: new Date().toISOString(),
      });
      inWatchlist = true;
    }

    this.setJson(STORAGE_KEYS.WATCHLIST, list);
    return { inWatchlist };
  }

  public removeWatchlist(mediaId: string): boolean {
    const list = this.getWatchlist();
    const updated = list.filter((w) => (w.media_id || w.id) !== mediaId);
    this.setJson(STORAGE_KEYS.WATCHLIST, updated);
    return true;
  }

  public syncWatchlistFromApi(items: CachedWatchlistRecord[]): void {
    if (Array.isArray(items)) {
      this.setJson(STORAGE_KEYS.WATCHLIST, items);
    }
  }

  public getCollections(): CachedCollectionRecord[] {
    return this.getJson<CachedCollectionRecord[]>(STORAGE_KEYS.COLLECTIONS, []);
  }

  public saveCollection(col: CollectionSaveInput): CachedCollectionRecord {
    const list = this.getCollections();
    const id = col?.id || `col-${Date.now()}`;
    const record: CachedCollectionRecord = {
      id,
      name: col?.name || 'Untitled Collection',
      description: col?.description || '',
      posterUrl: col?.posterUrl || undefined,
      fanartUrl: col?.fanartUrl || undefined,
      source: col?.source === 'folder' ? 'folder' : 'custom',
      folderPath: col?.folderPath || undefined,
      itemIds: Array.isArray(col?.itemIds) ? col.itemIds : [],
      excludedItemIds: Array.isArray(col?.excludedItemIds) ? col.excludedItemIds : [],
      createdAt: col?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const idx = list.findIndex((c) => c.id === id);
    if (idx >= 0) list[idx] = { ...list[idx], ...record };
    else list.unshift(record);
    this.setJson(STORAGE_KEYS.COLLECTIONS, list);
    return record;
  }

  public deleteCollection(id: string): boolean {
    const list = this.getCollections().filter((c) => c.id !== id);
    this.setJson(STORAGE_KEYS.COLLECTIONS, list);
    return true;
  }

  public getChapterBookmarks(mediaId: string): CachedChapterBookmark[] {
    const all = this.getJson<CachedChapterBookmark[]>(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    return all
      .filter((b) => b.media_id === mediaId)
      .sort((a, b) => a.timestamp_seconds - b.timestamp_seconds);
  }

  public addChapterBookmark(
    mediaId: string,
    title: string,
    timestampSeconds: number
  ): CachedChapterBookmark {
    const all = this.getJson<CachedChapterBookmark[]>(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    const cleanTitle = title.trim().slice(0, 120);
    const safeTs = Math.max(0, Number.isFinite(timestampSeconds) ? timestampSeconds : 0);
    const bookmark: CachedChapterBookmark = {
      id: generateId('bm'),
      media_id: mediaId,
      title: cleanTitle,
      timestamp_seconds: safeTs,
      created_at: new Date().toISOString(),
    };
    all.push(bookmark);
    this.setJson(STORAGE_KEYS.CHAPTER_BOOKMARKS, all);
    return bookmark;
  }

  public deleteChapterBookmark(mediaId: string, bookmarkId: string): boolean {
    const all = this.getJson<CachedChapterBookmark[]>(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    const next = all.filter((b) => !(b.media_id === mediaId && b.id === bookmarkId));
    if (next.length === all.length) return false;
    this.setJson(STORAGE_KEYS.CHAPTER_BOOKMARKS, next);
    return true;
  }

  public getSmartPlaylists(): CachedSmartPlaylistRecord[] {
    return this.getJson<CachedSmartPlaylistRecord[]>(STORAGE_KEYS.SMART_PLAYLISTS, []);
  }

  public saveSmartPlaylist(pl: CachedSmartPlaylistRecord): void {
    const list = this.getSmartPlaylists();
    const idx = list.findIndex((p) => p.id === pl.id);
    if (idx >= 0) list[idx] = pl;
    else list.unshift(pl);
    this.setJson(STORAGE_KEYS.SMART_PLAYLISTS, list);
  }

  public deleteSmartPlaylist(id: string): boolean {
    const list = this.getSmartPlaylists().filter((p) => p.id !== id);
    this.setJson(STORAGE_KEYS.SMART_PLAYLISTS, list);
    return true;
  }

  public getPlaybackSettings(mediaId: string): CachedPlaybackSettings {
    const all = this.getJson<Record<string, CachedPlaybackSettings>>(STORAGE_KEYS.PLAYBACK_SETTINGS, {});
    return (
      all[mediaId] || {
        subtitle_offset_ms: 0,
        last_watched_seconds: 0,
        playback_speed: 1,
        last_watched_at: null,
      }
    );
  }

  public savePlaybackSettings(
    mediaId: string,
    patch: { subtitleOffsetMs?: number; lastWatchedSeconds?: number; playbackSpeed?: number }
  ): CachedPlaybackSettings {
    const all = this.getJson<Record<string, CachedPlaybackSettings>>(STORAGE_KEYS.PLAYBACK_SETTINGS, {});
    const prev = this.getPlaybackSettings(mediaId);
    const next: CachedPlaybackSettings = {
      subtitle_offset_ms:
        patch.subtitleOffsetMs !== undefined && Number.isFinite(patch.subtitleOffsetMs)
          ? Math.round(patch.subtitleOffsetMs)
          : prev.subtitle_offset_ms,
      last_watched_seconds:
        patch.lastWatchedSeconds !== undefined && Number.isFinite(patch.lastWatchedSeconds)
          ? Math.max(0, Math.floor(patch.lastWatchedSeconds))
          : prev.last_watched_seconds,
      playback_speed:
        patch.playbackSpeed !== undefined && Number.isFinite(patch.playbackSpeed)
          ? Math.round(Math.max(0.25, Math.min(4, patch.playbackSpeed)) * 100) / 100
          : prev.playback_speed,
      last_watched_at: new Date().toISOString(),
    };
    all[mediaId] = next;
    this.setJson(STORAGE_KEYS.PLAYBACK_SETTINGS, all);
    return next;
  }

  public handleDbRequestFallback(
    urlStr: string,
    method = 'GET',
    bodyObj: JsonRecord | null = null
  ): Response | null {
    try {
      const url = new URL(urlStr, 'http://localhost');
      const path = url.pathname;
      const respondWithCache = (body: Record<string, unknown>, status = 200) => {
        markOfflineCacheActive(path);
        return new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      };

      const historyWatchlistResponse = handleHistoryWatchlistFallbackRoute(
        path,
        url,
        urlStr,
        method,
        bodyObj,
        respondWithCache,
        this
      );
      if (historyWatchlistResponse) return historyWatchlistResponse;

      const mediaVaultResponse = handleMediaVaultFallbackRoute(
        path,
        urlStr,
        method,
        bodyObj,
        respondWithCache,
        {
          getCollections: () => this.getCollections(),
          saveCollection: (col) => this.saveCollection(col),
          deleteCollection: (id) => this.deleteCollection(id),
          getSmartPlaylists: () => this.getSmartPlaylists(),
          saveSmartPlaylist: (pl) => this.saveSmartPlaylist(pl),
          deleteSmartPlaylist: (id) => this.deleteSmartPlaylist(id),
          getPlaybackSettings: (mediaId) => this.getPlaybackSettings(mediaId),
          savePlaybackSettings: (mediaId, patch) => this.savePlaybackSettings(mediaId, patch),
          getChapterBookmarks: (mediaId) => this.getChapterBookmarks(mediaId),
          addChapterBookmark: (mediaId, title, ts) => this.addChapterBookmark(mediaId, title, ts),
          deleteChapterBookmark: (mediaId, bookmarkId) => this.deleteChapterBookmark(mediaId, bookmarkId),
          getCachedMediaItems: () => this.getJson<CachedMediaRecord[]>(STORAGE_KEYS.MEDIA_ITEMS, []),
          clearAll: () => this.clearAll(),
        }
      );
      if (mediaVaultResponse) return mediaVaultResponse;
    } catch (e) {
      console.warn('[LocalDbFallback] Error constructing synthetic response:', e);
    }
    return null;
  }
}

export const localDbFallback = new LocalDatabaseFallbackService();
