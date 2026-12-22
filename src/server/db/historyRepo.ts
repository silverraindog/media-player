import type { SqlValue } from 'sql.js';
import type { DbContext } from './thumbnailRepo';
import { generateId } from '../../utils/idGenerator';
import { queryFirstRow, queryRows } from './sqlHelpers';

export interface WatchProgressDb {
  id: string;
  series_id: string;
  series_title: string;
  season_number: number;
  episode_number: number;
  episode_title: string;
  playback_position_seconds: number;
  total_duration_seconds: number;
  progress_percentage: number;
  is_completed: number; // 0 or 1
  last_watched_at: string;
  notes?: string;
  poster_url?: string;
  rating?: number;
  synopsis?: string;
}

export interface WatchHistoryLogDb {
  id: string;
  series_id?: string;
  title: string;
  season_number?: number;
  episode_number?: number;
  episode_title?: string;
  watched_at: string;
}

export interface WatchHistoryDbRecord {
  id: string;
  media_id?: string;
  series_id?: string;
  media_type: 'movie' | 'series' | 'album';
  title: string;
  season_number?: number;
  episode_number?: number;
  episode_title?: string;
  poster_url?: string;
  duration_seconds?: number;
  playback_position_seconds?: number;
  progress_percentage?: number;
  is_completed?: number;
  watched_at: string;
}

export type WatchHistoryStatusFilter = 'all' | 'completed' | 'in-progress';
export type WatchHistorySortOption = 'recent' | 'progress-desc' | 'title-asc';

export interface WatchHistoryQueryOptions {
  limit?: number;
  offset?: number;
  mediaType?: string;
  status?: WatchHistoryStatusFilter | string;
  sort?: WatchHistorySortOption | string;
  search?: string;
}

interface WatchHistoryStatsRow {
  total?: number | null;
  movies?: number | null;
  series?: number | null;
  albums?: number | null;
  completed?: number | null;
  total_seconds?: number | null;
}

function resolveWatchHistoryOrderBy(sort?: string): string {
  switch ((sort || '').trim().toLowerCase()) {
    case 'progress-desc':
      return 'progress_percentage DESC, watched_at DESC';
    case 'title-asc':
      return 'title COLLATE NOCASE ASC, watched_at DESC';
    case 'recent':
    default:
      return 'watched_at DESC';
  }
}

export function createHistoryRepo(ctx: DbContext) {
  const { getDatabase, persistDbToDisk } = ctx;

  async function getAllWatchProgress(): Promise<WatchProgressDb[]> {
    const db = await getDatabase();
    return queryRows<WatchProgressDb>(
      db,
      `SELECT p.*, m.poster_url, m.rating, m.synopsis
       FROM series_watch_progress p
       LEFT JOIN media_items m ON p.series_id = m.id
       ORDER BY p.last_watched_at DESC`
    );
  }

  async function getSeriesProgress(seriesId: string): Promise<WatchProgressDb | null> {
    const db = await getDatabase();
    return queryFirstRow<WatchProgressDb>(
      db,
      `SELECT * FROM series_watch_progress WHERE series_id = ? OR id = ? ORDER BY last_watched_at DESC LIMIT 1`,
      [seriesId, `prog-${seriesId}`]
    );
  }

  async function getAllProgressForSeries(seriesId: string): Promise<WatchProgressDb[]> {
    const db = await getDatabase();
    return queryRows<WatchProgressDb>(
      db,
      `SELECT * FROM series_watch_progress WHERE series_id = ? OR id LIKE ? ORDER BY season_number ASC, episode_number ASC`,
      [seriesId, `prog-${seriesId}%`]
    );
  }

  async function getWatchHistoryFromDb(options?: WatchHistoryQueryOptions): Promise<WatchHistoryDbRecord[]> {
    const db = await getDatabase();
    const rawLimit = options?.limit !== undefined ? Number(options.limit) : 100;
    const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(Math.floor(rawLimit), 5000)) : 100;
    const rawOffset = options?.offset !== undefined ? Number(options.offset) : 0;
    const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

    const conditions: string[] = [];
    const params: SqlValue[] = [];

    const lowerType = (options?.mediaType || '').trim().toLowerCase();
    if (lowerType && lowerType !== 'all') {
      if (lowerType === 'movie' || lowerType === 'movies') {
        conditions.push(`media_type = ?`);
        params.push('movie');
      } else if (lowerType === 'series' || lowerType === 'tv' || lowerType === 'shows') {
        conditions.push(`media_type = ?`);
        params.push('series');
      } else if (lowerType === 'album' || lowerType === 'albums' || lowerType === 'music' || lowerType === 'audio') {
        conditions.push(`media_type IN ('album', 'music', 'audio')`);
      } else {
        conditions.push(`media_type = ?`);
        params.push(lowerType);
      }
    }

    const lowerStatus = (options?.status || '').trim().toLowerCase();
    if (lowerStatus === 'completed') {
      conditions.push(`(is_completed = 1 OR progress_percentage >= 90)`);
    } else if (lowerStatus === 'in-progress') {
      conditions.push(`(COALESCE(is_completed, 0) = 0 AND COALESCE(progress_percentage, 0) < 90)`);
    }

    const trimmedSearch = (options?.search || '').trim();
    if (trimmedSearch.length > 0) {
      conditions.push(`(title LIKE ? COLLATE NOCASE OR episode_title LIKE ? COLLATE NOCASE)`);
      const term = `%${trimmedSearch}%`;
      params.push(term, term);
    }

    const whereSql = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const orderBySql = resolveWatchHistoryOrderBy(options?.sort);
    let query = `SELECT * FROM watch_history_log${whereSql} ORDER BY ${orderBySql} LIMIT ?`;
    params.push(limit);

    if (offset > 0) {
      query += ` OFFSET ?`;
      params.push(offset);
    }

    return queryRows<WatchHistoryDbRecord>(db, query, params);
  }

  async function recordWatchHistoryInDb(item: {
    id?: string;
    media_id?: string;
    series_id?: string;
    media_type?: 'movie' | 'series' | 'album';
    title: string;
    season_number?: number;
    episode_number?: number;
    episode_title?: string;
    poster_url?: string;
    duration_seconds?: number;
    playback_position_seconds?: number;
    progress_percentage?: number;
    is_completed?: number | boolean;
  }): Promise<WatchHistoryDbRecord> {
    const db = await getDatabase();
    const historyId = item.id || generateId('hist');
    const mediaType = item.media_type || (item.series_id || item.season_number ? 'series' : 'movie');
    const pos = Math.max(0, Math.floor(item.playback_position_seconds || 0));
    const dur = Math.max(0, Math.floor(item.duration_seconds || 0));
    const pct =
      item.progress_percentage !== undefined
        ? Number(item.progress_percentage)
        : dur > 0
        ? Number(((pos / dur) * 100).toFixed(1))
        : 0;
    const completed = item.is_completed ? 1 : pct >= 90 ? 1 : 0;

    const checkSql =
      item.series_id && item.season_number && item.episode_number
        ? `SELECT id FROM watch_history_log WHERE series_id = ? AND season_number = ? AND episode_number = ? ORDER BY watched_at DESC LIMIT 1`
        : item.media_id
        ? `SELECT id FROM watch_history_log WHERE media_id = ? ORDER BY watched_at DESC LIMIT 1`
        : `SELECT id FROM watch_history_log WHERE title = ? ORDER BY watched_at DESC LIMIT 1`;

    const checkParams: SqlValue[] =
      item.series_id && item.season_number && item.episode_number
        ? [item.series_id, item.season_number, item.episode_number]
        : item.media_id
        ? [item.media_id]
        : [item.title];

    const existingRow = queryFirstRow<{ id?: string }>(db, checkSql, checkParams);
    const existingId = existingRow?.id ? String(existingRow.id) : null;

    if (existingId) {
      db.run(
        `UPDATE watch_history_log
         SET playback_position_seconds = ?,
             duration_seconds = ?,
             progress_percentage = ?,
             is_completed = ?,
             poster_url = COALESCE(?, poster_url),
             watched_at = datetime('now')
         WHERE id = ?`,
        [pos, dur, pct, completed, item.poster_url || null, existingId]
      );
    } else {
      db.run(
        `INSERT INTO watch_history_log (
          id, media_id, series_id, media_type, title, season_number, episode_number,
          episode_title, poster_url, duration_seconds, playback_position_seconds,
          progress_percentage, is_completed, watched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
        [
          historyId,
          item.media_id || null,
          item.series_id || null,
          mediaType,
          item.title,
          item.season_number || null,
          item.episode_number || null,
          item.episode_title || null,
          item.poster_url || null,
          dur,
          pos,
          pct,
          completed,
        ]
      );
    }

    persistDbToDisk();

    return {
      id: existingId || historyId,
      media_id: item.media_id,
      series_id: item.series_id,
      media_type: mediaType,
      title: item.title,
      season_number: item.season_number,
      episode_number: item.episode_number,
      episode_title: item.episode_title,
      poster_url: item.poster_url,
      duration_seconds: dur,
      playback_position_seconds: pos,
      progress_percentage: pct,
      is_completed: completed,
      watched_at: new Date().toISOString(),
    };
  }

  async function updateWatchProgressInDb(progress: {
    series_id: string;
    series_title: string;
    season_number: number;
    episode_number: number;
    episode_title: string;
    playback_position_seconds?: number;
    total_duration_seconds?: number;
    progress_percentage?: number;
    is_completed?: boolean;
    notes?: string;
  }): Promise<void> {
    const db = await getDatabase();
    const episodeId = `prog-${progress.series_id}-s${progress.season_number}-e${progress.episode_number}`;
    const seriesSummaryId = `prog-${progress.series_id}`;
    const pos = progress.playback_position_seconds !== undefined ? progress.playback_position_seconds : 0;
    const total = progress.total_duration_seconds && progress.total_duration_seconds > 0 ? progress.total_duration_seconds : 2880;
    const percent = progress.progress_percentage !== undefined ? progress.progress_percentage : total > 0 ? (pos / total) * 100 : 0;
    const completed = progress.is_completed ? 1 : percent >= 90 ? 1 : 0;

    const stmt = `INSERT INTO series_watch_progress (id, series_id, series_title, season_number, episode_number, episode_title, playback_position_seconds, total_duration_seconds, progress_percentage, is_completed, last_watched_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)
       ON CONFLICT(id) DO UPDATE SET
         series_title = excluded.series_title,
         season_number = excluded.season_number,
         episode_number = excluded.episode_number,
         episode_title = excluded.episode_title,
         playback_position_seconds = excluded.playback_position_seconds,
         total_duration_seconds = excluded.total_duration_seconds,
         progress_percentage = excluded.progress_percentage,
         is_completed = excluded.is_completed,
         last_watched_at = datetime('now'),
         notes = excluded.notes`;

    db.run(stmt, [
      episodeId,
      progress.series_id,
      progress.series_title,
      progress.season_number,
      progress.episode_number,
      progress.episode_title,
      pos,
      total,
      percent,
      completed,
      progress.notes || null,
    ]);

    db.run(stmt, [
      seriesSummaryId,
      progress.series_id,
      progress.series_title,
      progress.season_number,
      progress.episode_number,
      progress.episode_title,
      pos,
      total,
      percent,
      completed,
      progress.notes || null,
    ]);

    if (completed) {
      recordWatchHistoryInDb({
        series_id: progress.series_id,
        media_type: 'series',
        title: progress.series_title,
        season_number: progress.season_number,
        episode_number: progress.episode_number,
        episode_title: progress.episode_title,
        playback_position_seconds: pos,
        duration_seconds: total,
        progress_percentage: percent,
        is_completed: 1,
      }).catch((e) => console.warn('Failed recording completed history:', e));
    }

    persistDbToDisk();
  }

  async function deleteWatchHistoryItemFromDb(id: string): Promise<boolean> {
    const db = await getDatabase();
    db.run(`DELETE FROM watch_history_log WHERE id = ?`, [id]);
    persistDbToDisk();
    return true;
  }

  async function clearWatchHistoryFromDb(): Promise<void> {
    const db = await getDatabase();
    db.run(`DELETE FROM watch_history_log`);
    persistDbToDisk();
  }

  async function getWatchHistoryStats(): Promise<{
    totalWatched: number;
    moviesWatched: number;
    seriesEpisodesWatched: number;
    albumsPlayed: number;
    completedCount: number;
    totalSecondsWatched: number;
    totalHoursWatched: number;
  }> {
    const db = await getDatabase();
    const row = queryFirstRow<WatchHistoryStatsRow>(
      db,
      `SELECT
        COUNT(*) as total,
        SUM(CASE WHEN media_type = 'movie' THEN 1 ELSE 0 END) as movies,
        SUM(CASE WHEN media_type = 'series' THEN 1 ELSE 0 END) as series,
        SUM(CASE WHEN media_type = 'album' THEN 1 ELSE 0 END) as albums,
        SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) as completed,
        COALESCE(SUM(playback_position_seconds), 0) as total_seconds
      FROM watch_history_log`
    );

    if (!row) {
      return {
        totalWatched: 0,
        moviesWatched: 0,
        seriesEpisodesWatched: 0,
        albumsPlayed: 0,
        completedCount: 0,
        totalSecondsWatched: 0,
        totalHoursWatched: 0,
      };
    }

    const total = Number(row.total || 0);
    const movies = Number(row.movies || 0);
    const series = Number(row.series || 0);
    const albums = Number(row.albums || 0);
    const completed = Number(row.completed || 0);
    const totalSecs = Number(row.total_seconds || 0);

    return {
      totalWatched: total,
      moviesWatched: movies,
      seriesEpisodesWatched: series,
      albumsPlayed: albums,
      completedCount: completed,
      totalSecondsWatched: totalSecs,
      totalHoursWatched: Number((totalSecs / 3600).toFixed(1)),
    };
  }

  return {
    getAllWatchProgress,
    getSeriesProgress,
    getAllProgressForSeries,
    updateWatchProgressInDb,
    getWatchHistoryFromDb,
    recordWatchHistoryInDb,
    deleteWatchHistoryItemFromDb,
    clearWatchHistoryFromDb,
    getWatchHistoryStats,
  };
}
