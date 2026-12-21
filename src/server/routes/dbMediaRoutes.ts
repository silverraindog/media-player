import { Router, Request, Response } from 'express';
import { generateId } from '../../utils/idGenerator';
import {
  getAllMediaFromDb,
  getMoviesFromDb,
  getSeriesFromDb,
  getAlbumsFromDb,
  getMediaByTypeFromDb,
  ensureMediaLibraryIndexes,
  searchMediaInDb,
  getRecentlyAddedMediaFromDb,
  getAllWatchlistFromDb,
  toggleWatchlistInDb,
  removeWatchlistInDb,
  saveMediaToDb,
  batchSaveMediaToDb,
  deleteMediaFromDb,
  getAllWatchProgress,
  getSeriesProgress,
  getAllProgressForSeries,
  updateWatchProgressInDb,
  getWatchHistoryFromDb,
  recordWatchHistoryInDb,
  deleteWatchHistoryItemFromDb,
  clearWatchHistoryFromDb,
  getWatchHistoryStats,
  executeRawSqlQuery,
  getDbStats,
  getMediaDistributionStatsFromDb,
  hardResetAndDeleteDatabaseFiles,
} from '../database';
import { isReadOnlySql } from '../db/sqlGuard';
import { authorizeSqlWriteRequest } from '../authGuard';

export const dbMediaRouter = Router();

// Strip duplicated column fields and transient/heavy blobs before storing raw_data in SQLite
function compactMediaForRawData(media: any): string {
  if (!media || typeof media !== 'object') return '{}';
  const {
    overview: _overview,
    synopsis: _synopsis,
    posterUrl: _posterUrl,
    poster_url: _poster_url,
    fanartUrl: _fanartUrl,
    fanart_url: _fanart_url,
    genres: _genres,
    cast: _cast,
    nfoContent: _nfoContent,
    localBlobUrl: _localBlobUrl,
    ...rest
  } = media;

  if (Array.isArray(rest.seasons) && rest.seasons.length > 0) {
    rest.seasons = rest.seasons.map((s: any) => ({
      seasonNumber: s.seasonNumber,
      name: s.name,
      episodeCount: s.episodeCount ?? (Array.isArray(s.episodes) ? s.episodes.length : 0),
    }));
  }

  return JSON.stringify(rest);
}

// Get all media items (titles & synopses) stored in SQLite DB
dbMediaRouter.get(['/api/db/media', '/api/media', '/api/media/all', '/api/db/media/all'], async (req: Request, res: Response) => {
  try {
    const typeParam = typeof req.query.type === 'string' ? req.query.type : undefined;
    const searchParam = typeof req.query.search === 'string' ? req.query.search : undefined;
    const sortParam = typeof req.query.sort === 'string' ? req.query.sort : undefined;
    const rawYear = req.query.year !== undefined ? parseInt(String(req.query.year), 10) : undefined;
    const rawYearMin = req.query.yearMin !== undefined ? parseInt(String(req.query.yearMin), 10) : undefined;
    const rawYearMax = req.query.yearMax !== undefined ? parseInt(String(req.query.yearMax), 10) : undefined;
    const rawMinRating = req.query.minRating !== undefined ? parseFloat(String(req.query.minRating)) : undefined;
    const yearParam = rawYear !== undefined && Number.isFinite(rawYear) && rawYear > 0 ? rawYear : undefined;
    const yearMinParam = rawYearMin !== undefined && Number.isFinite(rawYearMin) && rawYearMin > 0 ? rawYearMin : undefined;
    const yearMaxParam = rawYearMax !== undefined && Number.isFinite(rawYearMax) && rawYearMax > 0 ? rawYearMax : undefined;
    const minRatingParam =
      rawMinRating !== undefined && Number.isFinite(rawMinRating) && rawMinRating >= 0 && rawMinRating <= 10
        ? rawMinRating
        : undefined;
    const rawLimit = req.query.limit !== undefined ? parseInt(String(req.query.limit), 10) : undefined;
    const rawOffset = req.query.offset !== undefined ? parseInt(String(req.query.offset), 10) : undefined;
    const limitParam = rawLimit !== undefined && Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 500)) : undefined;
    const offsetParam = rawOffset !== undefined && Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : undefined;
    const ensureIndexes = req.query.ensureIndexes === '1' || req.query.ensureIndexes === 'true';

    let indexes: string[] | undefined;
    let watchlistIndexes: string[] | undefined;
    if (ensureIndexes) {
      const idxResult = await ensureMediaLibraryIndexes();
      indexes = idxResult.indexes;
      watchlistIndexes = idxResult.watchlistIndexes;
    }

    const useIndexedSearch = Boolean(
      searchParam ||
        sortParam ||
        yearParam !== undefined ||
        yearMinParam !== undefined ||
        yearMaxParam !== undefined ||
        minRatingParam !== undefined ||
        limitParam !== undefined ||
        offsetParam !== undefined
    );

    const items = useIndexedSearch
      ? await searchMediaInDb({
          mediaType: typeParam,
          search: searchParam,
          year: yearParam,
          yearMin: yearMinParam,
          yearMax: yearMaxParam,
          minRating: minRatingParam,
          sort: sortParam,
          limit: limitParam,
          offset: offsetParam,
        })
      : typeParam
      ? await getMediaByTypeFromDb(typeParam)
      : await getAllMediaFromDb();

    res.json({
      success: true,
      count: items.length,
      items,
      ...(indexes ? { indexes, watchlistIndexes } : {}),
    });
  } catch (error: any) {
    console.error('Error fetching media from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch media from SQLite', message: error?.message });
  }
});

dbMediaRouter.post('/api/db/schema/ensure-indexes', async (_req: Request, res: Response) => {
  try {
    const result = await ensureMediaLibraryIndexes();
    res.json(result);
  } catch (error: any) {
    console.error('Error ensuring SQLite media_items indexes:', error);
    res.status(500).json({ success: false, error: 'Failed to ensure indexes', message: error?.message });
  }
});

dbMediaRouter.get(['/api/media/movies', '/api/db/media/movies'], async (_req: Request, res: Response) => {
  try {
    const items = await getMoviesFromDb();
    res.json({ success: true, count: items.length, items });
  } catch (error: any) {
    console.error('Error fetching movies from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch movies', message: error?.message });
  }
});

dbMediaRouter.get(['/api/media/series', '/api/db/media/series'], async (_req: Request, res: Response) => {
  try {
    const items = await getSeriesFromDb();
    res.json({ success: true, count: items.length, items });
  } catch (error: any) {
    console.error('Error fetching series from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch series', message: error?.message });
  }
});

dbMediaRouter.get(['/api/media/music', '/api/media/albums', '/api/db/media/music', '/api/db/media/albums'], async (_req: Request, res: Response) => {
  try {
    const items = await getAlbumsFromDb();
    res.json({ success: true, count: items.length, items });
  } catch (error: any) {
    console.error('Error fetching albums from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch albums', message: error?.message });
  }
});

// Get top recently added media items from SQLite DB
dbMediaRouter.get('/api/db/media/recent', async (req: Request, res: Response) => {
  try {
    const rawLimit = parseInt(String(req.query.limit ?? ''), 10);
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 50)) : 10;
    const items = await getRecentlyAddedMediaFromDb(limit);
    res.json({ success: true, items, count: items.length });
  } catch (error: any) {
    console.error('Error fetching recently added media from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch recent media', message: error?.message });
  }
});

// Get all watchlist items from SQLite DB
dbMediaRouter.get('/api/db/watchlist', async (_req: Request, res: Response) => {
  try {
    const watchlist = await getAllWatchlistFromDb();
    res.json({ success: true, watchlist, count: watchlist.length });
  } catch (error: any) {
    console.error('Error fetching watchlist from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch watchlist', message: error?.message });
  }
});

// Toggle media item in user watchlist (add or remove)
dbMediaRouter.post('/api/db/watchlist/toggle', async (req: Request, res: Response) => {
  try {
    const { mediaId, title, mediaType, year, rating, posterUrl, genres, synopsis } = req.body;
    if (!mediaId || !title) {
      return res.status(400).json({ error: 'mediaId and title are required' });
    }
    const result = await toggleWatchlistInDb({
      mediaId,
      title,
      mediaType: mediaType || 'series',
      year,
      rating,
      posterUrl,
      genres,
      synopsis,
    });
    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error('Error toggling watchlist in SQLite:', error);
    res.status(500).json({ error: 'Failed to toggle watchlist', message: error?.message });
  }
});

// Remove item from user watchlist
dbMediaRouter.delete('/api/db/watchlist/:mediaId', async (req: Request, res: Response) => {
  try {
    const { mediaId } = req.params;
    await removeWatchlistInDb(mediaId);
    res.json({ success: true, message: 'Removed from watchlist' });
  } catch (error: any) {
    console.error('Error removing from watchlist in SQLite:', error);
    res.status(500).json({ error: 'Failed to remove from watchlist', message: error?.message });
  }
});

// Save or update media title & synopsis in SQLite DB
dbMediaRouter.post('/api/db/media', async (req: Request, res: Response) => {
  try {
    const media = req.body;
    if (!media || !media.title) {
      return res.status(400).json({ error: 'Title is required to save to SQLite database' });
    }

    const synopsisText = media.overview || media.synopsis || media.tagline || media.title || '';

    await saveMediaToDb({
      id: media.id || `media-${Date.now()}`,
      media_type: media.type || media.media_type || 'series',
      title: media.title,
      original_title: media.originalTitle || media.original_title || media.title,
      synopsis: synopsisText,
      year: media.year,
      rating: media.rating,
      poster_url: media.posterUrl || media.poster_url,
      fanart_url: media.fanartUrl || media.fanart_url,
      genres: Array.isArray(media.genres) ? JSON.stringify(media.genres) : media.genres,
      recommended_folder: media.recommendedFolderStructure || media.recommended_folder,
      file_path: media.path || media.file_path,
      raw_data: compactMediaForRawData(media),
    });

    res.json({ success: true, message: `Saved "${media.title}" to SQLite database successfully` });
  } catch (error: any) {
    console.error('Error saving media to SQLite:', error);
    res.status(500).json({ error: 'Failed to save media to SQLite', message: error?.message });
  }
});

// Batch save queued media items to SQLite DB (reduces I/O during large sync operations)
dbMediaRouter.post('/api/db/media/batch', async (req: Request, res: Response) => {
  try {
    const { items } = req.body;
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Array of media items is required' });
    }

    const dbItems = items.map((media: any) => ({
      id: media.id || generateId('media'),
      media_type: media.type || media.media_type || 'series',
      title: media.title,
      original_title: media.originalTitle || media.original_title || media.title,
      synopsis: media.overview || media.synopsis || 'No synopsis available',
      year: media.year,
      rating: media.rating,
      poster_url: media.posterUrl || media.poster_url,
      fanart_url: media.fanartUrl || media.fanart_url,
      genres: Array.isArray(media.genres) ? JSON.stringify(media.genres) : media.genres,
      recommended_folder: media.recommendedFolderStructure || media.recommended_folder,
      file_path: media.path || media.file_path,
      raw_data: compactMediaForRawData(media),
    }));

    const count = await batchSaveMediaToDb(dbItems);
    res.json({
      success: true,
      count,
      message: `Successfully batch-saved ${count} media items to SQLite vault in a single transaction`,
    });
  } catch (error: any) {
    console.error('Error batch-saving media to SQLite:', error);
    res.status(500).json({ error: 'Failed to batch save media to SQLite', message: error?.message });
  }
});

// Delete media item from SQLite DB
dbMediaRouter.delete('/api/db/media/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await deleteMediaFromDb(id);
    res.json({ success: true, message: 'Item deleted from SQLite database' });
  } catch (error: any) {
    console.error('Error deleting from SQLite:', error);
    res.status(500).json({ error: 'Failed to delete from SQLite', message: error?.message });
  }
});

// Get all watch progress ("where you left off in the series")
dbMediaRouter.get('/api/db/progress', async (_req: Request, res: Response) => {
  try {
    const progressList = await getAllWatchProgress();
    res.json({ success: true, progress: progressList });
  } catch (error: any) {
    console.error('Error fetching watch progress:', error);
    res.status(500).json({ error: 'Failed to fetch watch progress', message: error?.message });
  }
});

// Get progress for a specific series and all its episodes
dbMediaRouter.get('/api/db/progress/:seriesId', async (req: Request, res: Response) => {
  try {
    const { seriesId } = req.params;
    const progress = await getSeriesProgress(seriesId);
    const allProgressList = await getAllProgressForSeries(seriesId);

    // Map of "S{season}E{episode}" -> progress
    const episodeMap: Record<string, any> = {};
    allProgressList.forEach((p) => {
      if (p.season_number && p.episode_number) {
        const key = `s${p.season_number}-e${p.episode_number}`;
        episodeMap[key] = p;
      }
    });

    res.json({
      success: true,
      progress,
      allProgress: allProgressList,
      episodeMap,
    });
  } catch (error: any) {
    console.error('Error fetching series progress:', error);
    res.status(500).json({ error: 'Failed to fetch series progress', message: error?.message });
  }
});

// Save or update series watch progress ("keep a record of where you left off")
dbMediaRouter.post('/api/db/progress', async (req: Request, res: Response) => {
  try {
    const {
      series_id,
      series_title,
      season_number,
      episode_number,
      episode_title,
      playback_position_seconds,
      total_duration_seconds,
      progress_percentage,
      is_completed,
      notes,
    } = req.body;

    if (!series_id || !series_title || season_number === undefined || episode_number === undefined) {
      return res.status(400).json({ error: 'series_id, series_title, season_number, and episode_number are required' });
    }

    await updateWatchProgressInDb({
      series_id,
      series_title,
      season_number: Number(season_number),
      episode_number: Number(episode_number),
      episode_title: episode_title || `Episode ${episode_number}`,
      playback_position_seconds: Number(playback_position_seconds || 0),
      total_duration_seconds: Number(total_duration_seconds || 3000),
      progress_percentage: progress_percentage !== undefined ? Number(progress_percentage) : undefined,
      is_completed: Boolean(is_completed),
      notes: notes || '',
    });

    res.json({
      success: true,
      message: `Updated progress for "${series_title}" to S${String(season_number).padStart(2, '0')}E${String(episode_number).padStart(2, '0')} in SQLite database`,
    });
  } catch (error: any) {
    console.error('Error updating watch progress:', error);
    res.status(500).json({ error: 'Failed to update watch progress', message: error?.message });
  }
});

// Get watch history log
dbMediaRouter.get('/api/db/history', async (req: Request, res: Response) => {
  try {
    const rawLimit = req.query.limit !== undefined ? parseInt(String(req.query.limit), 10) : 100;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(rawLimit, 500)) : 100;
    const mediaType = typeof req.query.mediaType === 'string' ? req.query.mediaType : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const history = await getWatchHistoryFromDb({ limit, mediaType, search });
    res.json({ success: true, history, count: history.length });
  } catch (error: any) {
    console.error('Error fetching watch history from SQLite:', error);
    res.status(500).json({ error: 'Failed to fetch watch history', message: error?.message });
  }
});

// Record new watch history item or update existing
dbMediaRouter.post('/api/db/history', async (req: Request, res: Response) => {
  try {
    const record = await recordWatchHistoryInDb(req.body);
    res.json({ success: true, record, message: 'Recorded to watch history' });
  } catch (error: any) {
    console.error('Error recording watch history:', error);
    res.status(500).json({ error: 'Failed to record watch history', message: error?.message });
  }
});

// Get watch history statistics
dbMediaRouter.get('/api/db/history/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await getWatchHistoryStats();
    res.json({ success: true, stats });
  } catch (error: any) {
    console.error('Error getting watch history stats:', error);
    res.status(500).json({ error: 'Failed to get watch history stats', message: error?.message });
  }
});

// Delete specific watch history log entry
dbMediaRouter.delete('/api/db/history/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await deleteWatchHistoryItemFromDb(id);
    res.json({ success: true, message: 'Deleted history entry' });
  } catch (error: any) {
    console.error('Error deleting watch history item:', error);
    res.status(500).json({ error: 'Failed to delete history entry', message: error?.message });
  }
});

// Clear all watch history
dbMediaRouter.delete('/api/db/history', async (_req: Request, res: Response) => {
  try {
    await clearWatchHistoryFromDb();
    res.json({ success: true, message: 'Cleared all watch history' });
  } catch (error: any) {
    console.error('Error clearing watch history:', error);
    res.status(500).json({ error: 'Failed to clear watch history', message: error?.message });
  }
});

// Run custom SQL query in SQLite for data exploration (read-only by default; writes require server flag + admin token)
dbMediaRouter.post('/api/db/query', async (req: Request, res: Response) => {
  try {
    const { sql, allowWrite } = req.body || {};
    if (typeof sql !== 'string' || !sql.trim()) {
      return res.status(400).json({ success: false, error: 'SQL statement is required' });
    }
    const readOnly = isReadOnlySql(sql);
    const wantsWrite = allowWrite === true || !readOnly;
    if (wantsWrite) {
      if (!readOnly && allowWrite !== true) {
        return res.status(403).json({
          success: false,
          error: 'Read-only SQL mode',
          message:
            'Write, schema-changing, or multi-statement SQL is blocked in read-only mode. Only single SELECT, WITH, EXPLAIN, or read-only PRAGMA queries are allowed by default.',
        });
      }
      const authResult = authorizeSqlWriteRequest(req.headers);
      if (!authResult.authorized) {
        return res.status(403).json({
          success: false,
          error: 'SQL write forbidden',
          message: authResult.reason,
        });
      }
    }
    const result = await executeRawSqlQuery(sql, { allowWrite: wantsWrite && allowWrite === true });
    return res.json({ success: true, result });
  } catch (error: any) {
    if (error?.code === 'SQL_WRITE_FORBIDDEN') {
      return res.status(403).json({
        success: false,
        error: 'Read-only SQL mode',
        message: error.message,
      });
    }
    console.error('SQLite query execution error:', error);
    return res.status(400).json({ success: false, error: 'Query execution failed', message: error?.message });
  }
});

// Get SQLite Database statistics
dbMediaRouter.get('/api/db/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await getDbStats();
    res.json({ success: true, stats });
  } catch (error: any) {
    console.error('Error getting SQLite stats:', error);
    res.status(500).json({ error: 'Failed to get stats', message: error?.message });
  }
});

// Get media distribution stats (Recharts visualization: total GB per genre, counts of movies vs series, etc.)
dbMediaRouter.get('/api/db/stats/distribution', async (_req: Request, res: Response) => {
  try {
    const stats = await getMediaDistributionStatsFromDb();
    res.json(stats);
  } catch (error: any) {
    console.error('Error getting media distribution stats from SQLite:', error);
    res.status(500).json({ error: 'Failed to get distribution stats', message: error?.message });
  }
});

// Reset SQLite Database endpoint (Wipes local metadata and physically unlinks SQLite database)
dbMediaRouter.post('/api/db/reset', async (_req: Request, res: Response) => {
  try {
    const result = await hardResetAndDeleteDatabaseFiles();
    res.json({
      success: result.success,
      ...result,
      message: result.message || 'SQLite database has been successfully reset, closed, and unlinked from disk.',
    });
  } catch (error: any) {
    console.error('Error resetting database in SQLite:', error);
    res.status(500).json({ error: 'Failed to reset database', message: error?.message });
  }
});

// Dedicated DELETE endpoint for resetting SQLite database and clearing persistent stores
dbMediaRouter.delete('/api/db/reset', async (_req: Request, res: Response) => {
  try {
    const result = await hardResetAndDeleteDatabaseFiles();
    res.json({
      success: result.success,
      ...result,
      message: result.message || 'SQLite database successfully wiped and unlinked via DELETE request.',
    });
  } catch (error: any) {
    console.error('Error in DELETE /api/db/reset:', error);
    res.status(500).json({ error: 'Failed to reset database via DELETE', message: error?.message });
  }
});
