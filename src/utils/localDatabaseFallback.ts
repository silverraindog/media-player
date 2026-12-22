import { generateId } from './idGenerator';

/**
 * Local Database Fallback & Offline Cache Service
 * 
 * Provides seamless offline-first persistence for Watch History, Watchlist, Media Items,
 * and Watch Progress. When the local Node/Express backend or Tauri IPC is unreachable
 * (e.g. Connection Refused on http://127.0.0.1:3000, offline mode, or server restart),
 * this service intercepts /api/db/* requests and responds instantly with cached data,
 * preventing network error crashes, 500s, and unhandled connection timeouts.
 */
import { applyVaultStatePatch } from './vaultStateDiff';
import { markOfflineCacheActive } from './offlineStatusStore';

const STORAGE_KEYS = {
  WATCH_HISTORY: 'media_vault_watch_history_cache',
  WATCHLIST: 'media_vault_watchlist_cache',
  MEDIA_ITEMS: 'media_vault_media_items_cache',
  PROGRESS: 'media_vault_progress_cache',
  COLLECTIONS: 'media_vault_collections_cache',
  CHAPTER_BOOKMARKS: 'media_vault_chapter_bookmarks_cache',
};

// Seed default watch history if cache is completely empty
const INITIAL_WATCH_HISTORY: any[] = [];

class LocalDatabaseFallbackService {
  private getJson<T>(key: string, defaultVal: T): T {
    if (typeof window === 'undefined' || !window.localStorage) return defaultVal;
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultVal;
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

  // --- Watch History ---
  public getWatchHistory(
    limitOrOptions:
      | number
      | {
          limit?: number;
          offset?: number;
          mediaType?: string;
          status?: string;
          sort?: string;
          search?: string;
        } = 100,
    legacyMediaType?: string,
    legacySearch?: string
  ): any[] {
    const opts =
      typeof limitOrOptions === 'object' && limitOrOptions !== null
        ? limitOrOptions
        : { limit: typeof limitOrOptions === 'number' ? limitOrOptions : 100, mediaType: legacyMediaType, search: legacySearch };
    const limit = Number.isFinite(Number(opts.limit)) ? Math.max(1, Math.min(Number(opts.limit), 5000)) : 100;
    const offset = Number.isFinite(Number(opts.offset)) && Number(opts.offset)! > 0 ? Math.floor(Number(opts.offset)) : 0;
    const mediaType = opts.mediaType;
    const status = (opts.status || '').trim().toLowerCase();
    const sort = (opts.sort || 'recent').trim().toLowerCase();
    const search = opts.search;

    let history = this.getJson<any[]>(STORAGE_KEYS.WATCH_HISTORY, INITIAL_WATCH_HISTORY);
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
      } else if (lowerType === 'album' || lowerType === 'albums' || lowerType === 'music' || lowerType === 'audio') {
        filtered = filtered.filter((h) => ['album', 'music', 'audio'].includes(String(h.media_type || 'movie').toLowerCase()));
      } else {
        filtered = filtered.filter((h) => String(h.media_type || 'movie').toLowerCase() === lowerType);
      }
    }

    if (status === 'completed') {
      filtered = filtered.filter((h) => Number(h.is_completed || 0) === 1 || Number(h.progress_percentage || 0) >= 90);
    } else if (status === 'in-progress') {
      filtered = filtered.filter((h) => Number(h.is_completed || 0) === 0 && Number(h.progress_percentage || 0) < 90);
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
        const titleDiff = String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' });
        if (titleDiff !== 0) return titleDiff;
      }
      return new Date(b.watched_at || 0).getTime() - new Date(a.watched_at || 0).getTime();
    });

    return filtered.slice(offset, offset + limit);
  }

  public saveWatchHistoryItem(item: any): any {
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

    const record = {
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

    // Find and replace or prepend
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

  public syncWatchHistoryFromApi(items: any[]): void {
    if (Array.isArray(items) && items.length > 0) {
      this.setJson(STORAGE_KEYS.WATCH_HISTORY, items);
    }
  }

  // --- Watchlist ---
  public getWatchlist(): any[] {
    return this.getJson<any[]>(STORAGE_KEYS.WATCHLIST, []);
  }

  public toggleWatchlist(item: any): { inWatchlist: boolean } {
    const list = this.getWatchlist();
    const mediaId = item.media_id || item.mediaId || item.id;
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
        year: item.year || null,
        rating: item.rating || null,
        poster_url: item.poster_url || item.posterUrl || '',
        genres: item.genres ? (Array.isArray(item.genres) ? item.genres.join(', ') : item.genres) : '',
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

  public syncWatchlistFromApi(items: any[]): void {
    if (Array.isArray(items)) {
      this.setJson(STORAGE_KEYS.WATCHLIST, items);
    }
  }

  // --- Collections ---
  public getCollections(): any[] {
    return this.getJson<any[]>(STORAGE_KEYS.COLLECTIONS, []);
  }

  public saveCollection(col: any): any {
    const list = this.getCollections();
    const id = col?.id || `col-${Date.now()}`;
    const record = {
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

  // --- Chapter Bookmarks ---
  public getChapterBookmarks(mediaId: string): Array<{
    id: string;
    media_id: string;
    title: string;
    timestamp_seconds: number;
    created_at: string;
  }> {
    const all = this.getJson<
      Array<{
        id: string;
        media_id: string;
        title: string;
        timestamp_seconds: number;
        created_at: string;
      }>
    >(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    return all
      .filter((b) => b.media_id === mediaId)
      .sort((a, b) => a.timestamp_seconds - b.timestamp_seconds);
  }

  public addChapterBookmark(mediaId: string, title: string, timestampSeconds: number) {
    const all = this.getJson<
      Array<{
        id: string;
        media_id: string;
        title: string;
        timestamp_seconds: number;
        created_at: string;
      }>
    >(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    const cleanTitle = title.trim().slice(0, 120);
    const safeTs = Math.max(0, Number.isFinite(timestampSeconds) ? timestampSeconds : 0);
    const bookmark = {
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
    const all = this.getJson<
      Array<{
        id: string;
        media_id: string;
        title: string;
        timestamp_seconds: number;
        created_at: string;
      }>
    >(STORAGE_KEYS.CHAPTER_BOOKMARKS, []);
    const next = all.filter((b) => !(b.media_id === mediaId && b.id === bookmarkId));
    if (next.length === all.length) return false;
    this.setJson(STORAGE_KEYS.CHAPTER_BOOKMARKS, next);
    return true;
  }

  /**
   * Generates a synthetic HTTP Response when /api/db/* calls encounter network failure
   */
  public handleDbRequestFallback(urlStr: string, method = 'GET', bodyObj: any = null): Response | null {
    try {
      const url = new URL(urlStr, 'http://localhost');
      const path = url.pathname;
      const respondWithCache = (body: any, status = 200) => {
        markOfflineCacheActive(path);
        return new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      };

      if (path === '/api/db/history') {
        if (method === 'GET') {
          const limit = Number(url.searchParams.get('limit') || '100');
          const offset = Number(url.searchParams.get('offset') || '0');
          const mediaType = url.searchParams.get('mediaType') || undefined;
          const status = url.searchParams.get('status') || undefined;
          const sort = url.searchParams.get('sort') || undefined;
          const search = url.searchParams.get('search') || undefined;
          const history = this.getWatchHistory({ limit, offset, mediaType, status, sort, search });
          return respondWithCache({
            success: true,
            history,
            count: history.length,
            source: 'local_storage_cache',
          });
        } else if (method === 'POST') {
          const record = this.saveWatchHistoryItem(bodyObj || {});
          return respondWithCache({
            success: true,
            record,
            message: 'Recorded to watch history (local cache)',
            source: 'local_storage',
          });
        } else if (method === 'DELETE') {
          this.clearWatchHistory();
          return respondWithCache({ success: true, message: 'Cleared all watch history (local cache)' });
        }
      }

      if (path.startsWith('/api/db/history/')) {
        const id = path.replace('/api/db/history/', '');
        if (id === 'stats' && method === 'GET') {
          const history = this.getWatchHistory(1000);
          const totalWatched = history.length;
          const moviesWatched = history.filter((h) => (h.media_type || 'movie') === 'movie').length;
          const seriesEpisodesWatched = history.filter((h) => h.media_type === 'series').length;
          const albumsPlayed = history.filter((h) => ['album', 'music', 'audio'].includes(String(h.media_type || ''))).length;
          const completedCount = history.filter((h) => Number(h.is_completed || 0) === 1 || Number(h.progress_percentage || 0) >= 90).length;
          const totalSecondsWatched = history.reduce((acc, h) => acc + Math.max(0, Number(h.playback_position_seconds || 0)), 0);
          const totalHoursWatched = Number((totalSecondsWatched / 3600).toFixed(1));
          const totalMinutes = Math.round(totalSecondsWatched / 60);
          return respondWithCache({
            success: true,
            stats: {
              totalWatched,
              moviesWatched,
              seriesEpisodesWatched,
              albumsPlayed,
              completedCount,
              totalSecondsWatched,
              totalHoursWatched,
              inProgressCount: totalWatched - completedCount,
              totalMinutesWatched: totalMinutes,
            },
            source: 'local_storage_cache',
          });
        } else if (method === 'DELETE') {
          this.deleteWatchHistoryItem(id);
          return respondWithCache({ success: true, message: 'Deleted history entry (local cache)' });
        }
      }

      if (path === '/api/db/watchlist') {
        if (method === 'GET') {
          const params = new URLSearchParams(urlStr.includes('?') ? urlStr.slice(urlStr.indexOf('?') + 1) : '');
          let watchlist = [...this.getWatchlist()];

          const typeParam = (params.get('type') || '').trim().toLowerCase();
          if (typeParam && typeParam !== 'all') {
            if (typeParam === 'movie' || typeParam === 'movies') {
              watchlist = watchlist.filter((it) => String(it.media_type || '').toLowerCase() === 'movie');
            } else if (typeParam === 'series' || typeParam === 'tv' || typeParam === 'shows') {
              watchlist = watchlist.filter((it) => String(it.media_type || '').toLowerCase() === 'series');
            } else if (typeParam === 'album' || typeParam === 'albums' || typeParam === 'music' || typeParam === 'audio') {
              watchlist = watchlist.filter((it) => ['album', 'music', 'audio'].includes(String(it.media_type || '').toLowerCase()));
            } else {
              watchlist = watchlist.filter((it) => String(it.media_type || '').toLowerCase() === typeParam);
            }
          }

          const yearVal = params.get('year') ? parseInt(String(params.get('year')), 10) : NaN;
          const yearMinVal = params.get('yearMin') ? parseInt(String(params.get('yearMin')), 10) : NaN;
          const yearMaxVal = params.get('yearMax') ? parseInt(String(params.get('yearMax')), 10) : NaN;
          if (Number.isFinite(yearVal) && yearVal > 0) {
            watchlist = watchlist.filter((it) => Number(it.year) === yearVal);
          } else {
            if (Number.isFinite(yearMinVal) && yearMinVal > 0) {
              watchlist = watchlist.filter((it) => Number(it.year || 0) >= yearMinVal);
            }
            if (Number.isFinite(yearMaxVal) && yearMaxVal > 0) {
              watchlist = watchlist.filter((it) => Number(it.year || 0) <= yearMaxVal);
            }
          }

          const minRatingVal = params.get('minRating') ? parseFloat(String(params.get('minRating'))) : NaN;
          if (Number.isFinite(minRatingVal) && minRatingVal > 0) {
            watchlist = watchlist.filter((it) => Number(it.rating || 0) >= minRatingVal);
          }

          const searchParam = (params.get('search') || '').trim().toLowerCase();
          if (searchParam) {
            watchlist = watchlist.filter(
              (it) =>
                String(it.title || '').toLowerCase().includes(searchParam) ||
                String(it.synopsis || '').toLowerCase().includes(searchParam) ||
                String(it.genres || '').toLowerCase().includes(searchParam)
            );
          }

          const sortParam = (params.get('sort') || '').trim().toLowerCase();
          const cmpTitle = (a: any, b: any) => String(a.title || '').localeCompare(String(b.title || ''));
          if (sortParam === 'year-desc') {
            watchlist.sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || cmpTitle(a, b));
          } else if (sortParam === 'year-asc') {
            watchlist.sort((a, b) => Number(a.year || 0) - Number(b.year || 0) || cmpTitle(a, b));
          } else if (sortParam === 'rating-desc') {
            watchlist.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || cmpTitle(a, b));
          } else if (sortParam === 'rating-asc') {
            watchlist.sort((a, b) => Number(a.rating || 0) - Number(b.rating || 0) || cmpTitle(a, b));
          } else if (sortParam === 'title-asc') {
            watchlist.sort(cmpTitle);
          } else if (sortParam === 'title-desc') {
            watchlist.sort((a, b) => cmpTitle(b, a));
          } else {
            watchlist.sort((a, b) => String(b.added_at || '').localeCompare(String(a.added_at || '')));
          }

          const rawLimit = params.get('limit') ? parseInt(String(params.get('limit')), 10) : NaN;
          const rawOffset = params.get('offset') ? parseInt(String(params.get('offset')), 10) : 0;
          if (Number.isFinite(rawOffset) && rawOffset > 0) {
            watchlist = watchlist.slice(rawOffset);
          }
          if (Number.isFinite(rawLimit) && rawLimit > 0) {
            watchlist = watchlist.slice(0, Math.min(rawLimit, 500));
          }

          return respondWithCache({ success: true, watchlist, count: watchlist.length, source: 'local_storage_cache' });
        }
      }

      if (path === '/api/db/watchlist/toggle' && method === 'POST') {
        const res = this.toggleWatchlist(bodyObj || {});
        return respondWithCache({ success: true, ...res, message: res.inWatchlist ? 'Added to watchlist' : 'Removed from watchlist' });
      }

      if (path.startsWith('/api/db/watchlist/') && method === 'DELETE') {
        const mediaId = decodeURIComponent(path.replace('/api/db/watchlist/', ''));
        this.removeWatchlist(mediaId);
        return respondWithCache({ success: true, message: 'Removed from watchlist (local cache)' });
      }

      if (path === '/api/collections') {
        if (method === 'GET') {
          const collections = this.getCollections();
          return respondWithCache({ success: true, collections, source: 'local_storage_cache' });
        }
        if (method === 'POST') {
          const collection = this.saveCollection(bodyObj || {});
          return respondWithCache({ success: true, collection, source: 'local_storage_cache' });
        }
      }

      if (path.startsWith('/api/collections/')) {
        const id = decodeURIComponent(path.replace('/api/collections/', ''));
        if (method === 'PUT') {
          const collection = this.saveCollection({ ...(bodyObj || {}), id });
          return respondWithCache({ success: true, collection, source: 'local_storage_cache' });
        }
        if (method === 'DELETE') {
          this.deleteCollection(id);
          return respondWithCache({ success: true, source: 'local_storage_cache' });
        }
      }

      const bookmarkCollectionMatch = path.match(/^\/api\/media\/settings\/([^/]+)\/bookmarks$/);
      if (bookmarkCollectionMatch) {
        const mediaId = decodeURIComponent(bookmarkCollectionMatch[1]).trim();
        if (!mediaId) {
          return respondWithCache({ error: 'Media id is required' }, 400);
        }
        if (method === 'GET') {
          const bookmarks = this.getChapterBookmarks(mediaId);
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
          const bookmark = this.addChapterBookmark(mediaId, title, parsedTs);
          return respondWithCache({ success: true, bookmark, source: 'local_storage_cache' }, 201);
        }
      }

      const bookmarkItemMatch = path.match(/^\/api\/media\/settings\/([^/]+)\/bookmarks\/([^/]+)$/);
      if (bookmarkItemMatch && method === 'DELETE') {
        const mediaId = decodeURIComponent(bookmarkItemMatch[1]).trim();
        const bookmarkId = decodeURIComponent(bookmarkItemMatch[2]).trim();
        const removed = this.deleteChapterBookmark(mediaId, bookmarkId);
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
        const cached = this.getJson<any[]>(STORAGE_KEYS.MEDIA_ITEMS, []);
        const queryStr = urlStr.includes('?') ? urlStr.slice(urlStr.indexOf('?') + 1) : '';
        const params = new URLSearchParams(queryStr);
        let filtered = [...cached];

        const typeParam = (params.get('type') || '').trim().toLowerCase();
        if (typeParam && typeParam !== 'all' && typeParam !== 'collections') {
          if (typeParam === 'movie' || typeParam === 'movies') {
            filtered = filtered.filter((it) => String(it.media_type || it.type || '').toLowerCase() === 'movie');
          } else if (typeParam === 'series' || typeParam === 'tv' || typeParam === 'shows') {
            filtered = filtered.filter((it) => String(it.media_type || it.type || '').toLowerCase() === 'series');
          } else if (typeParam === 'album' || typeParam === 'albums' || typeParam === 'music' || typeParam === 'audio') {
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
        const cmpTitle = (a: any, b: any) => String(a.title || '').localeCompare(String(b.title || ''));
        if (sortParam === 'year-desc') {
          filtered.sort((a, b) => Number(b.year || 0) - Number(a.year || 0) || Number(b.rating || 0) - Number(a.rating || 0) || cmpTitle(a, b));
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

        return respondWithCache({ success: true, count: filtered.length, items: filtered, source: 'local_storage_cache' });
      }

      if (path === '/api/db/reset' && (method === 'POST' || method === 'DELETE')) {
        this.clearAll();
        return new Response(
          JSON.stringify({ success: true, message: 'Database and local cache completely reset.' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/vault/state') {
        if ((method === 'POST' || method === 'PATCH') && bodyObj) {
          try {
            if (typeof localStorage !== 'undefined') {
              let existingState: any = null;
              const raw = localStorage.getItem('sambavault_persistent_vault_state');
              if (raw) existingState = JSON.parse(raw);
              const merged = applyVaultStatePatch(existingState, bodyObj);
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
        let savedState: any = null;
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem('sambavault_persistent_vault_state');
            if (raw) savedState = JSON.parse(raw);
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
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            error: `Backend server unreachable: cannot load vault data for ${path} while offline.`,
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/metadata/categorize') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            error: 'Backend server unreachable: metadata categorization requires the local server.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/whoami' || path === '/api/samba/who-am-i') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            error: 'Backend server unreachable: cannot inspect host POSIX or SMB identity while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/user-info') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            error: 'Backend server unreachable: cannot query server process user info while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/scan-volume' || path === '/api/samba/scan') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            items: [],
            errors: ['Backend server unreachable: cannot scan Samba volume while offline.'],
            totalScanned: 0,
            error: 'Backend server unreachable: cannot scan Samba volume while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/quick-scan') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            topLevelDirectories: [],
            error: 'Backend server unreachable: cannot run quick scan while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/network-diagnostics') {
        const rawHost = String(bodyObj?.server || bodyObj?.host || '').trim();
        const targetHost = rawHost.replace(/^(smb:)?\/\//i, '').replace(/^\\\\/, '').split('/')[0].split('\\')[0].trim();
        const targetShare = String(bodyObj?.share || '').trim();
        const mountPath = String(bodyObj?.mountPath || '').trim();
        const targetLabel = targetHost && targetShare ? `//${targetHost}/${targetShare}` : 'configured Samba share';
        return new Response(
          JSON.stringify({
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
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/sync-scan') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            results: [],
            count: 0,
            error: 'Backend server unreachable: cannot scan Samba share while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (path === '/api/samba/batch-verify') {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            results: {},
            verifiedCount: 0,
            error: 'Backend server unreachable: cannot verify Samba paths while offline.',
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // Honest offline error for unmatched /api/ routes when backend is unreachable
      if (path.startsWith('/api/')) {
        return new Response(
          JSON.stringify({
            success: false,
            offline: true,
            fallback: true,
            error: `Backend server unreachable for ${method} ${path}.`,
            source: 'offline',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
    } catch (e) {
      console.warn('[LocalDbFallback] Error constructing synthetic response:', e);
    }
    return null;
  }
}

export const localDbFallback = new LocalDatabaseFallbackService();
