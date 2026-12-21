import path from 'path';
import type { DbContext } from './thumbnailRepo';
import { generateId } from '../../utils/idGenerator';
import { calculateMediaSizeBytes } from './mediaSize';

export interface MediaItemDb {
  id: string;
  media_type: 'series' | 'movie' | 'album';
  title: string;
  original_title?: string;
  synopsis: string;
  year?: number;
  rating?: number;
  poster_url?: string;
  fanart_url?: string;
  genres?: string; // JSON array
  cast?: string; // JSON array
  recommended_folder?: string;
  file_path?: string;
  raw_data?: string; // JSON string
  file_size_bytes?: number;
  created_at?: string;
  updated_at?: string;
}

export interface WatchlistItemDb {
  id: string;
  media_id: string;
  title: string;
  media_type: string;
  year?: number;
  rating?: number;
  poster_url?: string;
  genres?: string;
  synopsis?: string;
  added_at: string;
}

const REQUIRED_MEDIA_INDEXES = [
  'idx_media_items_title',
  'idx_media_items_type',
  'idx_media_items_title_nocase',
  'idx_media_items_type_title',
  'idx_media_items_updated_at',
];

export interface MediaRepoContext extends DbContext {
  hasDbInstance?: () => boolean;
}

export function createMediaRepo(ctx: MediaRepoContext) {
  const { getDatabase, persistDbToDisk, hasDbInstance } = ctx;
  let cachedMediaIndexes: string[] | null = null;

  function resetMediaIndexCache() {
    cachedMediaIndexes = null;
  }

  async function getAllMediaFromDb(): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const res = db.exec(`SELECT * FROM media_items ORDER BY updated_at DESC`);
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as MediaItemDb;
    });
  }

  async function getMoviesFromDb(): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const res = db.exec(`SELECT * FROM media_items WHERE media_type = 'movie' ORDER BY updated_at DESC`);
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as MediaItemDb;
    });
  }

  async function getSeriesFromDb(): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const res = db.exec(`SELECT * FROM media_items WHERE media_type = 'series' ORDER BY updated_at DESC`);
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as MediaItemDb;
    });
  }

  async function getAlbumsFromDb(): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const res = db.exec(
      `SELECT * FROM media_items WHERE media_type IN ('album', 'music', 'audio') ORDER BY updated_at DESC`
    );
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as MediaItemDb;
    });
  }

  async function getMediaByTypeFromDb(type: string): Promise<MediaItemDb[]> {
    const lower = (type || 'all').toLowerCase();
    if (lower === 'movie' || lower === 'movies') return getMoviesFromDb();
    if (lower === 'series' || lower === 'tv' || lower === 'shows') return getSeriesFromDb();
    if (lower === 'album' || lower === 'albums' || lower === 'music' || lower === 'audio') return getAlbumsFromDb();
    return getAllMediaFromDb();
  }

  async function ensureMediaLibraryIndexes(): Promise<{
    success: boolean;
    indexes: string[];
  }> {
    if (cachedMediaIndexes && (!hasDbInstance || hasDbInstance())) {
      return { success: true, indexes: cachedMediaIndexes };
    }
    const db = await getDatabase();
    const readIndexes = () => {
      const idxRes = db.exec(
        `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'media_items' ORDER BY name`
      );
      return idxRes.length > 0 ? idxRes[0].values.map((row) => String(row[0] ?? '')).filter(Boolean) : [];
    };

    const existing = readIndexes();
    const existingSet = new Set(existing);
    const missingAny = REQUIRED_MEDIA_INDEXES.some((name) => !existingSet.has(name));

    if (!missingAny) {
      cachedMediaIndexes = existing;
      return { success: true, indexes: existing };
    }

    db.run(`
      CREATE INDEX IF NOT EXISTS idx_media_items_title ON media_items(title);
      CREATE INDEX IF NOT EXISTS idx_media_items_type ON media_items(media_type);
      CREATE INDEX IF NOT EXISTS idx_media_items_title_nocase ON media_items(title COLLATE NOCASE);
      CREATE INDEX IF NOT EXISTS idx_media_items_type_title ON media_items(media_type, title COLLATE NOCASE);
      CREATE INDEX IF NOT EXISTS idx_media_items_updated_at ON media_items(updated_at DESC);
    `);
    const indexes = readIndexes();
    cachedMediaIndexes = indexes;
    persistDbToDisk();
    return { success: true, indexes };
  }

  async function searchMediaInDb(options: {
    mediaType?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const whereClauses: string[] = [];
    const params: any[] = [];

    const lowerType = (options.mediaType || '').trim().toLowerCase();
    if (lowerType && lowerType !== 'all' && lowerType !== 'collections') {
      if (lowerType === 'movie' || lowerType === 'movies') {
        whereClauses.push(`media_type = ?`);
        params.push('movie');
      } else if (lowerType === 'series' || lowerType === 'tv' || lowerType === 'shows') {
        whereClauses.push(`media_type = ?`);
        params.push('series');
      } else if (lowerType === 'album' || lowerType === 'albums' || lowerType === 'music' || lowerType === 'audio') {
        whereClauses.push(`media_type IN ('album', 'music', 'audio')`);
      } else {
        whereClauses.push(`media_type = ?`);
        params.push(lowerType);
      }
    }

    const trimmedSearch = (options.search || '').trim();
    if (trimmedSearch) {
      const likePattern = `%${trimmedSearch}%`;
      whereClauses.push(`(title LIKE ? COLLATE NOCASE OR original_title LIKE ? COLLATE NOCASE)`);
      params.push(likePattern, likePattern);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const limitVal = options.limit !== undefined ? Math.max(1, Math.min(Number(options.limit) || 100, 5000)) : null;
    const offsetVal = options.offset !== undefined ? Math.max(0, Number(options.offset) || 0) : null;

    let sql = `SELECT * FROM media_items ${whereSql} ORDER BY updated_at DESC, title COLLATE NOCASE ASC`;
    if (limitVal !== null) {
      sql += ` LIMIT ?`;
      params.push(limitVal);
      if (offsetVal !== null) {
        sql += ` OFFSET ?`;
        params.push(offsetVal);
      }
    }

    const stmt = db.prepare(sql);
    try {
      if (params.length > 0) {
        stmt.bind(params);
      }
      const items: MediaItemDb[] = [];
      while (stmt.step()) {
        items.push(stmt.getAsObject() as unknown as MediaItemDb);
      }
      return items;
    } finally {
      stmt.free();
    }
  }

  async function getRecentlyAddedMediaFromDb(limit: number = 10): Promise<MediaItemDb[]> {
    const db = await getDatabase();
    const safeLimit = Math.max(1, Math.min(Math.floor(Number(limit) || 10), 50));
    const stmt = db.prepare(
      `SELECT * FROM media_items ORDER BY created_at DESC, updated_at DESC LIMIT ?`
    );
    try {
      stmt.bind([safeLimit]);
      const items: MediaItemDb[] = [];
      while (stmt.step()) {
        items.push(stmt.getAsObject() as unknown as MediaItemDb);
      }
      return items;
    } finally {
      stmt.free();
    }
  }

  async function getAllWatchlistFromDb(): Promise<WatchlistItemDb[]> {
    const db = await getDatabase();
    const res = db.exec(`SELECT * FROM user_watchlist ORDER BY datetime(added_at) DESC`);
    if (res.length === 0) return [];
    const columns = res[0].columns;
    return res[0].values.map((row) => {
      const item: any = {};
      columns.forEach((col, idx) => {
        item[col] = row[idx];
      });
      return item as WatchlistItemDb;
    });
  }

  async function toggleWatchlistInDb(item: {
    mediaId: string;
    title: string;
    mediaType: string;
    year?: number;
    rating?: number;
    posterUrl?: string;
    genres?: string[] | string;
    synopsis?: string;
  }): Promise<{ inWatchlist: boolean; item?: WatchlistItemDb }> {
    const db = await getDatabase();
    const checkStmt = db.prepare(`SELECT id FROM user_watchlist WHERE media_id = ?`);
    let hasExisting = false;
    try {
      checkStmt.bind([item.mediaId || '']);
      hasExisting = checkStmt.step();
    } finally {
      checkStmt.free();
    }

    if (hasExisting) {
      db.run(`DELETE FROM user_watchlist WHERE media_id = ?`, [item.mediaId]);
      persistDbToDisk();
      return { inWatchlist: false };
    }

    const id = generateId('wl');
    const genresStr = Array.isArray(item.genres) ? JSON.stringify(item.genres) : item.genres || '[]';
    db.run(
      `INSERT INTO user_watchlist (id, media_id, title, media_type, year, rating, poster_url, genres, synopsis, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        id,
        item.mediaId,
        item.title,
        item.mediaType,
        item.year || null,
        item.rating || null,
        item.posterUrl || null,
        genresStr,
        item.synopsis || '',
      ]
    );
    persistDbToDisk();
    return {
      inWatchlist: true,
      item: {
        id,
        media_id: item.mediaId,
        title: item.title,
        media_type: item.mediaType,
        year: item.year,
        rating: item.rating,
        poster_url: item.posterUrl,
        genres: genresStr,
        synopsis: item.synopsis,
        added_at: new Date().toISOString(),
      },
    };
  }

  async function removeWatchlistInDb(mediaId: string): Promise<boolean> {
    const db = await getDatabase();
    db.run(`DELETE FROM user_watchlist WHERE media_id = ? OR id = ?`, [mediaId, mediaId]);
    persistDbToDisk();
    return true;
  }

  async function saveMediaToDb(media: MediaItemDb): Promise<void> {
    const db = await getDatabase();
    const calculatedSize =
      media.file_size_bytes && media.file_size_bytes > 0 ? media.file_size_bytes : calculateMediaSizeBytes(media);

    db.run(
      `INSERT INTO media_items (id, media_type, title, original_title, synopsis, year, rating, poster_url, fanart_url, genres, cast, recommended_folder, raw_data, file_size_bytes, file_path, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         media_type = excluded.media_type,
         title = excluded.title,
         original_title = excluded.original_title,
         synopsis = excluded.synopsis,
         year = excluded.year,
         rating = excluded.rating,
         poster_url = excluded.poster_url,
         fanart_url = excluded.fanart_url,
         genres = excluded.genres,
         cast = excluded.cast,
         recommended_folder = excluded.recommended_folder,
         raw_data = excluded.raw_data,
         file_path = excluded.file_path,
         file_size_bytes = excluded.file_size_bytes,
         updated_at = datetime('now')`,
      [
        media.id,
        media.media_type,
        media.title,
        media.original_title || media.title,
        media.synopsis,
        media.year || null,
        media.rating || null,
        media.poster_url || null,
        media.fanart_url || null,
        media.genres || null,
        media.cast || null,
        media.recommended_folder || null,
        media.raw_data || null,
        calculatedSize,
        media.file_path || null,
      ]
    );
    persistDbToDisk();
  }

  async function batchSaveMediaToDb(items: MediaItemDb[]): Promise<number> {
    if (!items || items.length === 0) return 0;
    const db = await getDatabase();

    try {
      db.run('BEGIN TRANSACTION;');

      for (const media of items) {
        const calculatedSize =
          media.file_size_bytes && media.file_size_bytes > 0 ? media.file_size_bytes : calculateMediaSizeBytes(media);

        db.run(
          `INSERT INTO media_items (id, media_type, title, original_title, synopsis, year, rating, poster_url, fanart_url, genres, recommended_folder, raw_data, file_size_bytes, file_path, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(id) DO UPDATE SET
             media_type = excluded.media_type,
             title = excluded.title,
             original_title = excluded.original_title,
             synopsis = excluded.synopsis,
             year = excluded.year,
             rating = excluded.rating,
             poster_url = excluded.poster_url,
             fanart_url = excluded.fanart_url,
             genres = excluded.genres,
             recommended_folder = excluded.recommended_folder,
             raw_data = excluded.raw_data,
             file_path = excluded.file_path,
             file_size_bytes = excluded.file_size_bytes,
             updated_at = datetime('now')`,
          [
            media.id,
            media.media_type,
            media.title,
            media.original_title || media.title,
            media.synopsis,
            media.year || null,
            media.rating || null,
            media.poster_url || null,
            media.fanart_url || null,
            media.genres || null,
            media.recommended_folder || null,
            media.raw_data || null,
            calculatedSize,
            media.file_path || null,
          ]
        );
      }

      db.run('COMMIT;');
      persistDbToDisk();
      return items.length;
    } catch (err) {
      try {
        db.run('ROLLBACK;');
      } catch (rbErr) {
        console.warn('[mediaRepo] Rollback failed after batchSaveMediaToDb error:', rbErr);
      }
      console.error('Failed to batch save media to SQLite:', err);
      throw err;
    }
  }

  async function deleteMediaFromDb(id: string): Promise<void> {
    const db = await getDatabase();
    db.run(`DELETE FROM media_items WHERE id = ?`, [id]);
    db.run(`DELETE FROM series_watch_progress WHERE series_id = ?`, [id]);
    persistDbToDisk();
  }

  async function renameVaultMediaFile(
    oldPath: string,
    newPath: string,
    newFileName: string,
    mediaId?: string
  ): Promise<{ success: boolean; updatedCount: number; newTitle: string }> {
    const db = await getDatabase();
    let updatedCount = 0;

    const cleanTitle =
      newFileName
        .replace(/\.[^/.]+$/, '')
        .replace(/\[.*?\]|\(.*?\)/g, '')
        .replace(/[._]/g, ' ')
        .trim() || newFileName;

    const oldBaseName = path.basename(oldPath);
    const oldBaseNoExt = oldBaseName.replace(/\.[^/.]+$/, '').trim();

    if (mediaId) {
      try {
        db.run(
          `UPDATE media_items
           SET title = COALESCE(NULLIF(?, ''), title),
               recommended_folder = REPLACE(COALESCE(recommended_folder, ''), ?, ?),
               updated_at = datetime('now')
           WHERE id = ?`,
          [cleanTitle, oldPath, newPath, mediaId]
        );
        updatedCount++;
      } catch (e) {
        console.warn('Error updating media item by ID during rename:', e);
      }
    }

    try {
      db.run(
        `UPDATE media_items
         SET recommended_folder = REPLACE(recommended_folder, ?, ?),
             updated_at = datetime('now')
         WHERE recommended_folder LIKE ? OR recommended_folder LIKE ?`,
        [oldPath, newPath, `%${oldPath}%`, `%${oldBaseName}%`]
      );
    } catch (e) {
      console.warn('Error updating recommended_folder in media_items:', e);
    }

    try {
      db.run(
        `UPDATE thumbnail_metadata_cache
         SET media_path = ?, title = COALESCE(NULLIF(?, ''), title), last_accessed_at = ?
         WHERE media_path = ? OR media_path = ?`,
        [newPath, cleanTitle, Date.now(), oldPath, oldBaseName]
      );
    } catch (e) {
      console.warn('Error updating thumbnail cache during rename:', e);
    }

    if (mediaId) {
      try {
        db.run(
          `UPDATE user_watchlist SET title = COALESCE(NULLIF(?, ''), title) WHERE media_id = ?`,
          [cleanTitle, mediaId]
        );
      } catch (e) {
        console.warn('Error updating user_watchlist during rename:', e);
      }
    }

    try {
      if (mediaId) {
        db.run(
          `UPDATE watch_history_log SET title = COALESCE(NULLIF(?, ''), title) WHERE media_id = ? OR series_id = ?`,
          [cleanTitle, mediaId, mediaId]
        );
      } else if (oldBaseNoExt) {
        db.run(
          `UPDATE watch_history_log SET title = COALESCE(NULLIF(?, ''), title) WHERE title LIKE ?`,
          [cleanTitle, `%${oldBaseNoExt}%`]
        );
      }
    } catch (e) {
      console.warn('Error updating watch_history_log during rename:', e);
    }

    persistDbToDisk();
    return { success: true, updatedCount, newTitle: cleanTitle };
  }

  return {
    resetMediaIndexCache,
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
    renameVaultMediaFile,
  };
}
