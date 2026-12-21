import type { DbContext } from './thumbnailRepo';
import { generateId } from '../../utils/idGenerator';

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

export function createHistoryRepo(ctx: DbContext) {
  const { getDatabase, persistDbToDisk } = ctx;

  async function getAllWatchProgress(): Promise<WatchProgressDb[]> {
    const db = await getDatabase();
    const res = db.exec(`
      SELECT p.*, m.poster_url, m.rating, m.synopsis
      FROM series_watch_progress p
      LEFT JOIN media_items m ON p.series_id = m.id
      ORDER BY p.last_watched_at DESC
    `);
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as WatchProgressDb;
    });
  }

  async function getSeriesProgress(seriesId: string): Promise<WatchProgressDb | null> {
    const db = await getDatabase();
    const res = db.exec(
      `SELECT * FROM series_watch_progress WHERE series_id = ? OR id = ? ORDER BY last_watched_at DESC LIMIT 1`,
      [seriesId, `prog-${seriesId}`]
    );
    if (res.length === 0 || res[0].values.length === 0) return null;
    const columns = res[0].columns;
    const row = res[0].values[0];
    const item: any = {};
    columns.forEach((col, idx) => {
      item[col] = row[idx];
    });
    return item as WatchProgressDb;
  }

  async function getAllProgressForSeries(seriesId: string): Promise<WatchProgressDb[]> {
    const db = await getDatabase();
    const res = db.exec(
      `SELECT * FROM series_watch_progress WHERE series_id = ? OR id LIKE ? ORDER BY season_number ASC, episode_number ASC`,
      [seriesId, `prog-${seriesId}%`]
    );
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as WatchProgressDb;
    });
  }

  async function getWatchHistoryFromDb(options?: {
    limit?: number;
    mediaType?: string;
    search?: string;
  }): Promise<WatchHistoryDbRecord[]> {
    const db = await getDatabase();
    const limit = options?.limit || 100;
    let query = `SELECT * FROM watch_history_log`;
    const conditions: string[] = [];
    const params: any[] = [];

    if (options?.mediaType && options.mediaType !== 'all') {
      conditions.push(`media_type = ?`);
      params.push(options.mediaType);
    }

    if (options?.search && options.search.trim().length > 0) {
      conditions.push(`(title LIKE ? OR episode_title LIKE ?)`);
      const term = `%${options.search.trim()}%`;
      params.push(term, term);
    }

    if (conditions.length > 0) {
      query += ` WHERE ` + conditions.join(' AND ');
    }

    query += ` ORDER BY watched_at DESC LIMIT ?`;
    params.push(limit);

    const stmt = db.prepare(query);
    try {
      if (params.length > 0) {
        stmt.bind(params);
      }
      const items: WatchHistoryDbRecord[] = [];
      while (stmt.step()) {
        items.push(stmt.getAsObject() as unknown as WatchHistoryDbRecord);
      }
      return items;
    } finally {
      stmt.free();
    }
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

    const checkParams =
      item.series_id && item.season_number && item.episode_number
        ? [item.series_id, item.season_number, item.episode_number]
        : item.media_id
        ? [item.media_id]
        : [item.title];

    const checkStmt = db.prepare(checkSql);
    let existingId: string | null = null;
    try {
      checkStmt.bind(checkParams);
      if (checkStmt.step()) {
        const row = checkStmt.get();
        existingId = row && row.length > 0 ? (row[0] as string) : null;
      }
    } finally {
      checkStmt.free();
    }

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
    const res = db.exec(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN media_type = 'movie' THEN 1 ELSE 0 END) as movies,
        SUM(CASE WHEN media_type = 'series' THEN 1 ELSE 0 END) as series,
        SUM(CASE WHEN media_type = 'album' THEN 1 ELSE 0 END) as albums,
        SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END) as completed,
        COALESCE(SUM(playback_position_seconds), 0) as total_seconds
      FROM watch_history_log
    `);

    if (res.length === 0 || res[0].values.length === 0) {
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

    const row = res[0].values[0];
    const total = Number(row[0] || 0);
    const movies = Number(row[1] || 0);
    const series = Number(row[2] || 0);
    const albums = Number(row[3] || 0);
    const completed = Number(row[4] || 0);
    const totalSecs = Number(row[5] || 0);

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
