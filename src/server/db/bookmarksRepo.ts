import crypto from 'crypto';
import type { Database } from 'sql.js';

export interface ChapterBookmarkDb {
  id: string;
  media_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

export interface BookmarksRepoDeps {
  getDatabase: () => Promise<Database>;
  persistDbToDisk: () => void;
}

export function createBookmarksRepo({ getDatabase, persistDbToDisk }: BookmarksRepoDeps) {
  async function getMediaChapterBookmarks(mediaId: string): Promise<ChapterBookmarkDb[]> {
    const db = await getDatabase();
    const stmt = db.prepare(
      `SELECT id, media_id, title, timestamp_seconds, created_at
       FROM media_chapter_bookmarks
       WHERE media_id = ?
       ORDER BY timestamp_seconds ASC`
    );
    const rows: ChapterBookmarkDb[] = [];
    try {
      stmt.bind([mediaId]);
      while (stmt.step()) {
        const obj = stmt.getAsObject() as unknown as ChapterBookmarkDb;
        rows.push({
          id: String(obj.id),
          media_id: String(obj.media_id),
          title: String(obj.title),
          timestamp_seconds: Number(obj.timestamp_seconds) || 0,
          created_at: String(obj.created_at || ''),
        });
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  async function addMediaChapterBookmark(
    mediaId: string,
    title: string,
    timestampSeconds: number
  ): Promise<ChapterBookmarkDb> {
    const db = await getDatabase();
    const id = `bm_${crypto.randomUUID()}`;
    const cleanTitle = title.trim().slice(0, 120);
    const safeTs = Math.max(0, Number.isFinite(timestampSeconds) ? timestampSeconds : 0);
    const createdAt = new Date().toISOString();
    const stmt = db.prepare(
      `INSERT INTO media_chapter_bookmarks (id, media_id, title, timestamp_seconds, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    try {
      stmt.run([id, mediaId, cleanTitle, safeTs, createdAt]);
    } finally {
      stmt.free();
    }
    persistDbToDisk();
    return {
      id,
      media_id: mediaId,
      title: cleanTitle,
      timestamp_seconds: safeTs,
      created_at: createdAt,
    };
  }

  async function deleteMediaChapterBookmark(mediaId: string, bookmarkId: string): Promise<boolean> {
    const db = await getDatabase();
    const stmt = db.prepare(
      `DELETE FROM media_chapter_bookmarks WHERE media_id = ? AND id = ?`
    );
    let removed = false;
    try {
      stmt.run([mediaId, bookmarkId]);
      removed = db.getRowsModified() > 0;
    } finally {
      stmt.free();
    }
    if (removed) persistDbToDisk();
    return removed;
  }

  return {
    getMediaChapterBookmarks,
    addMediaChapterBookmark,
    deleteMediaChapterBookmark,
  };
}
