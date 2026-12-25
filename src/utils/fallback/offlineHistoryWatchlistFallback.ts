import {
  CacheResponder,
  CachedWatchHistoryInput,
  CachedWatchHistoryRecord,
  CachedWatchlistRecord,
  JsonRecord,
  WatchHistoryQueryOptions,
  WatchlistToggleInput,
} from './offlineTypes';

export interface HistoryWatchlistFallbackAdapter {
  getWatchHistory: (opts?: number | WatchHistoryQueryOptions) => CachedWatchHistoryRecord[];
  saveWatchHistoryItem: (item: CachedWatchHistoryInput) => CachedWatchHistoryRecord;
  deleteWatchHistoryItem: (id: string) => boolean;
  clearWatchHistory: () => boolean;
  getWatchlist: () => CachedWatchlistRecord[];
  toggleWatchlist: (item: WatchlistToggleInput) => { inWatchlist: boolean };
  removeWatchlist: (mediaId: string) => boolean;
}

export function handleHistoryWatchlistFallbackRoute(
  path: string,
  url: URL,
  urlStr: string,
  method: string,
  bodyObj: JsonRecord | null,
  respondWithCache: CacheResponder,
  adapter: HistoryWatchlistFallbackAdapter
): Response | null {
  if (path === '/api/db/history') {
    if (method === 'GET') {
      const limit = Number(url.searchParams.get('limit') || '100');
      const offset = Number(url.searchParams.get('offset') || '0');
      const mediaType = url.searchParams.get('mediaType') || undefined;
      const status = url.searchParams.get('status') || undefined;
      const sort = url.searchParams.get('sort') || undefined;
      const search = url.searchParams.get('search') || undefined;
      const history = adapter.getWatchHistory({ limit, offset, mediaType, status, sort, search });
      return respondWithCache({
        success: true,
        history,
        count: history.length,
        source: 'local_storage_cache',
      });
    }
    if (method === 'POST') {
      const record = adapter.saveWatchHistoryItem((bodyObj || {}) as CachedWatchHistoryInput);
      return respondWithCache({
        success: true,
        record,
        message: 'Recorded to watch history (local cache)',
        source: 'local_storage',
      });
    }
    if (method === 'DELETE') {
      adapter.clearWatchHistory();
      return respondWithCache({ success: true, message: 'Cleared all watch history (local cache)' });
    }
  }

  if (path.startsWith('/api/db/history/')) {
    const id = path.replace('/api/db/history/', '');
    if (id === 'stats' && method === 'GET') {
      const history = adapter.getWatchHistory(1000);
      const totalWatched = history.length;
      const moviesWatched = history.filter((h) => (h.media_type || 'movie') === 'movie').length;
      const seriesEpisodesWatched = history.filter((h) => h.media_type === 'series').length;
      const albumsPlayed = history.filter((h) =>
        ['album', 'music', 'audio'].includes(String(h.media_type || ''))
      ).length;
      const completedCount = history.filter(
        (h) => Number(h.is_completed || 0) === 1 || Number(h.progress_percentage || 0) >= 90
      ).length;
      const totalSecondsWatched = history.reduce(
        (acc, h) => acc + Math.max(0, Number(h.playback_position_seconds || 0)),
        0
      );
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
    }
    if (method === 'DELETE') {
      adapter.deleteWatchHistoryItem(id);
      return respondWithCache({ success: true, message: 'Deleted history entry (local cache)' });
    }
  }

  if (path === '/api/db/watchlist' && method === 'GET') {
    const params = new URLSearchParams(urlStr.includes('?') ? urlStr.slice(urlStr.indexOf('?') + 1) : '');
    let watchlist = [...adapter.getWatchlist()];

    const typeParam = (params.get('type') || '').trim().toLowerCase();
    if (typeParam && typeParam !== 'all') {
      if (typeParam === 'movie' || typeParam === 'movies') {
        watchlist = watchlist.filter((it) => String(it.media_type || '').toLowerCase() === 'movie');
      } else if (typeParam === 'series' || typeParam === 'tv' || typeParam === 'shows') {
        watchlist = watchlist.filter((it) => String(it.media_type || '').toLowerCase() === 'series');
      } else if (
        typeParam === 'album' ||
        typeParam === 'albums' ||
        typeParam === 'music' ||
        typeParam === 'audio'
      ) {
        watchlist = watchlist.filter((it) =>
          ['album', 'music', 'audio'].includes(String(it.media_type || '').toLowerCase())
        );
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
    const cmpTitle = (a: CachedWatchlistRecord, b: CachedWatchlistRecord) =>
      String(a.title || '').localeCompare(String(b.title || ''));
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

    return respondWithCache({
      success: true,
      watchlist,
      count: watchlist.length,
      source: 'local_storage_cache',
    });
  }

  if (path === '/api/db/watchlist/toggle' && method === 'POST') {
    const res = adapter.toggleWatchlist((bodyObj || {}) as WatchlistToggleInput);
    return respondWithCache({
      success: true,
      ...res,
      message: res.inWatchlist ? 'Added to watchlist' : 'Removed from watchlist',
    });
  }

  if (path.startsWith('/api/db/watchlist/') && method === 'DELETE') {
    const mediaId = decodeURIComponent(path.replace('/api/db/watchlist/', ''));
    adapter.removeWatchlist(mediaId);
    return respondWithCache({ success: true, message: 'Removed from watchlist (local cache)' });
  }

  return null;
}
