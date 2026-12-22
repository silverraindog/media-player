import initSqlJs, { Database, type SqlValue } from 'sql.js';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { createVaultStateStore, type PersistentVaultState } from './db/vaultStateStore';
import { isReadOnlySql } from './db/sqlGuard';
import { calculateMediaSizeBytes } from './db/mediaSize';
import { createThumbnailRepo, type ThumbnailDbRecord } from './db/thumbnailRepo';
import { createCollectionsRepo } from './db/collectionsRepo';
import {
  createMediaRepo,
  type MediaItemDb,
  type WatchlistItemDb,
  type WatchlistQueryOptions,
} from './db/mediaRepo';
import {
  createHistoryRepo,
  type WatchProgressDb,
  type WatchHistoryLogDb,
  type WatchHistoryDbRecord,
  type WatchHistoryQueryOptions,
} from './db/historyRepo';
import { createDistributionStatsService } from './db/distributionStats';
import {
  createIntegrityService,
  type BrokenPathReason,
  type BrokenPathRecord,
  type OrphanedMetadataRecord,
  type VaultIntegrityReport,
} from './db/integrityService';

export { isReadOnlySql, calculateMediaSizeBytes };
export type {
  ThumbnailDbRecord,
  MediaItemDb,
  WatchlistItemDb,
  WatchlistQueryOptions,
  WatchProgressDb,
  WatchHistoryLogDb,
  WatchHistoryDbRecord,
  WatchHistoryQueryOptions,
  BrokenPathReason,
  BrokenPathRecord,
  OrphanedMetadataRecord,
  VaultIntegrityReport,
  PersistentVaultState,
};

let dbInstance: Database | null = null;
let dbInitialization: Promise<Database> | null = null;
let dbGeneration = 0;

// Determine persistent data directory across app re-installs / zip extractions
function resolveDataDirectory(): string {
  // 1. Explicit override via env variable
  if (process.env.SAMBA_VAULT_DATA_DIR) {
    try {
      if (!fs.existsSync(process.env.SAMBA_VAULT_DATA_DIR)) {
        fs.mkdirSync(process.env.SAMBA_VAULT_DATA_DIR, { recursive: true });
      }
      return process.env.SAMBA_VAULT_DATA_DIR;
    } catch (e) {
      console.warn('[Storage] Failed using SAMBA_VAULT_DATA_DIR override:', e);
    }
  }

  // 2. Primary: User's permanent home directory (~/.media-player)
  // This directory survives app package deletion, unzipping in Downloads, and system updates
  try {
    const homeDir = os.homedir();
    if (homeDir) {
      const userMediaPlayerDir = path.join(homeDir, '.media-player');
      if (!fs.existsSync(userMediaPlayerDir)) {
        fs.mkdirSync(userMediaPlayerDir, { recursive: true });
      }
      return userMediaPlayerDir;
    }
  } catch (e) {
    console.warn('[Storage] Could not access user home directory, falling back to local folder:', e);
  }

  // 3. Fallback: local project data directory
  const localData = path.join(process.cwd(), 'data');
  if (!fs.existsSync(localData)) {
    try {
      fs.mkdirSync(localData, { recursive: true });
    } catch (e) {
      console.warn('[Storage] Failed creating fallback local data directory:', e);
    }
  }
  return localData;
}

const DATA_DIR = resolveDataDirectory();
const DB_PATH = path.join(DATA_DIR, 'media_vault.sqlite');
const VAULT_STATE_FILE = path.join(DATA_DIR, 'vault_state.json');

// Automatic Migration: If ~/.media-player is active but missing DB, check ~/.sambavault and ./data
try {
  const homeDir = os.homedir();
  const legacyDirs = [
    homeDir ? path.join(homeDir, '.sambavault') : '',
    path.join(process.cwd(), 'data'),
  ].filter(Boolean);

  for (const legacyDir of legacyDirs) {
    if (legacyDir !== DATA_DIR && fs.existsSync(legacyDir)) {
      const legacyDb = path.join(legacyDir, 'media_vault.sqlite');
      if (fs.existsSync(legacyDb) && !fs.existsSync(DB_PATH)) {
        fs.copyFileSync(legacyDb, DB_PATH);
        console.info(`[Storage] Successfully migrated SQLite database from ${legacyDir} to ${DB_PATH}`);
      }
      const legacyState = path.join(legacyDir, 'vault_state.json');
      if (fs.existsSync(legacyState) && !fs.existsSync(VAULT_STATE_FILE)) {
        fs.copyFileSync(legacyState, VAULT_STATE_FILE);
        console.info(`[Storage] Successfully migrated vault state from ${legacyDir} to ${VAULT_STATE_FILE}`);
      }
    }
  }
} catch (e) {
  console.warn('[Storage] Migration check error:', e);
}

// MediaItemDb, WatchProgressDb, and WatchHistoryLogDb interfaces live in ./db/mediaRepo and ./db/historyRepo

let persistTimer: NodeJS.Timeout | null = null;
let isDbWriteInFlight = false;
let hasPendingDbWrite = false;

export function persistDbToDiskSync() {
  if (!dbInstance) return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  hasPendingDbWrite = false;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const binaryArray = dbInstance.export();
    const buffer = Buffer.from(binaryArray.buffer, binaryArray.byteOffset, binaryArray.byteLength);
    const tempPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tempPath, buffer);
    fs.renameSync(tempPath, DB_PATH);
  } catch (err) {
    console.error('Error synchronously persisting SQLite database to disk:', err);
  }
}

async function persistDbToDiskAsync(): Promise<void> {
  if (!dbInstance) return;
  if (isDbWriteInFlight) {
    hasPendingDbWrite = true;
    return;
  }
  isDbWriteInFlight = true;
  try {
    do {
      hasPendingDbWrite = false;
      const writeGen = dbGeneration;
      const activeDb = dbInstance;
      if (!activeDb) break;
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      if (writeGen !== dbGeneration || dbInstance !== activeDb) break;
      const binaryArray = activeDb.export();
      const buffer = Buffer.from(binaryArray.buffer, binaryArray.byteOffset, binaryArray.byteLength);
      const tempPath = `${DB_PATH}.tmp`;
      await fs.promises.writeFile(tempPath, buffer);
      if (writeGen !== dbGeneration || dbInstance !== activeDb) {
        await fs.promises.unlink(tempPath).catch((unlinkErr) => {
          console.warn('[database] Failed removing stale temp SQLite file:', tempPath, unlinkErr);
        });
        break;
      }
      await fs.promises.rename(tempPath, DB_PATH);
    } while (hasPendingDbWrite && dbInstance);
  } catch (err) {
    console.error('Error asynchronously persisting SQLite database to disk:', err);
  } finally {
    isDbWriteInFlight = false;
  }
}

function persistDbToDisk() {
  if (!dbInstance) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void persistDbToDiskAsync();
  }, 2500);
}

export function getDatabase(): Promise<Database> {
  if (dbInitialization) return dbInitialization;
  if (dbInstance) return Promise.resolve(dbInstance);

  const initGen = dbGeneration;
  dbInitialization = initializeDatabase(initGen).catch((err) => {
    if (initGen === dbGeneration) {
      dbInstance = null;
      dbInitialization = null;
    }
    throw err;
  });
  return dbInitialization;
}

async function initializeDatabase(initGen: number): Promise<Database> {
  const SQL = await initSqlJs();

  let newDb: Database;
  if (fs.existsSync(DB_PATH)) {
    try {
      const fileBuffer = fs.readFileSync(DB_PATH);
      newDb = new SQL.Database(fileBuffer);
    } catch (e) {
      console.warn('Could not read existing SQLite DB file, creating fresh database...', e);
      newDb = new SQL.Database();
    }
  } else {
    newDb = new SQL.Database();
  }

  // If a hard reset ran while sql.js was initializing, discard this stale handle.
  if (initGen !== dbGeneration) {
    try {
      newDb.close();
    } catch (e) {
      console.warn('Error closing stale SQLite DB instance after reset:', e);
    }
    throw new Error('Database initialization superseded by reset');
  }

  dbInstance = newDb;

  // Initialize SQLite Tables
  dbInstance.run(`
    CREATE TABLE IF NOT EXISTS media_items (
      id TEXT PRIMARY KEY,
      media_type TEXT NOT NULL,
      title TEXT NOT NULL,
      original_title TEXT,
      synopsis TEXT NOT NULL,
      year INTEGER,
      rating REAL,
      poster_url TEXT,
      fanart_url TEXT,
      genres TEXT,
      cast TEXT,
      recommended_folder TEXT,
      raw_data TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      file_path TEXT
    );

    CREATE TABLE IF NOT EXISTS series_watch_progress (
      id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      series_title TEXT NOT NULL,
      season_number INTEGER NOT NULL,
      episode_number INTEGER NOT NULL,
      episode_title TEXT NOT NULL,
      playback_position_seconds INTEGER DEFAULT 0,
      total_duration_seconds INTEGER DEFAULT 0,
      progress_percentage REAL DEFAULT 0.0,
      is_completed INTEGER DEFAULT 0,
      last_watched_at TEXT DEFAULT (datetime('now')),
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS media_playback_settings (
      media_id TEXT PRIMARY KEY,
      subtitle_offset_ms INTEGER DEFAULT 0,
      last_watched_seconds INTEGER DEFAULT 0,
      last_watched_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS watch_history_log (
      id TEXT PRIMARY KEY,
      media_id TEXT,
      series_id TEXT,
      media_type TEXT DEFAULT 'movie',
      title TEXT NOT NULL,
      season_number INTEGER,
      episode_number INTEGER,
      episode_title TEXT,
      poster_url TEXT,
      duration_seconds INTEGER DEFAULT 0,
      playback_position_seconds INTEGER DEFAULT 0,
      progress_percentage REAL DEFAULT 0.0,
      is_completed INTEGER DEFAULT 0,
      watched_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS thumbnail_metadata_cache (
      id TEXT PRIMARY KEY,
      media_path TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      media_type TEXT NOT NULL,
      thumbnail_url TEXT NOT NULL,
      fanart_url TEXT,
      width INTEGER DEFAULT 600,
      height INTEGER DEFAULT 900,
      aspect_ratio TEXT DEFAULT 'poster',
      color_dominant TEXT DEFAULT '#1e293b',
      source TEXT DEFAULT 'matched_media',
      file_size_bytes INTEGER DEFAULT 0,
      format TEXT DEFAULT 'jpg',
      resolution_label TEXT DEFAULT '600 × 900 (2:3)',
      cached_at INTEGER NOT NULL,
      last_accessed_at INTEGER NOT NULL,
      hit_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS smart_playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      rules_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_collections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      poster_url TEXT,
      fanart_url TEXT,
      source TEXT NOT NULL DEFAULT 'custom',
      folder_path TEXT,
      item_ids_json TEXT NOT NULL DEFAULT '[]',
      excluded_item_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS user_watchlist (
      id TEXT PRIMARY KEY,
      media_id TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      media_type TEXT NOT NULL,
      year INTEGER,
      rating REAL,
      poster_url TEXT,
      genres TEXT,
      synopsis TEXT,
      added_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_thumb_media_path ON thumbnail_metadata_cache(media_path);
    CREATE INDEX IF NOT EXISTS idx_watchlist_media_id ON user_watchlist(media_id);
    CREATE INDEX IF NOT EXISTS idx_watchlist_type_added_at ON user_watchlist(media_type, added_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watchlist_type_year_title ON user_watchlist(media_type, year DESC, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_watchlist_type_rating_title ON user_watchlist(media_type, rating DESC, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_title ON media_items(title);
    CREATE INDEX IF NOT EXISTS idx_media_items_type ON media_items(media_type);
    CREATE INDEX IF NOT EXISTS idx_media_items_title_nocase ON media_items(title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_type_title ON media_items(media_type, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_updated_at ON media_items(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_media_items_type_updated_at ON media_items(media_type, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_media_items_type_year_title ON media_items(media_type, year DESC, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_type_rating_title ON media_items(media_type, rating DESC, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_year_rating ON media_items(year DESC, rating DESC);
    CREATE INDEX IF NOT EXISTS idx_media_items_type_year_rating_title ON media_items(media_type, year DESC, rating DESC, title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_watch_history_watched ON watch_history_log(watched_at);
    CREATE INDEX IF NOT EXISTS idx_watch_progress_series ON series_watch_progress(series_id);

    CREATE TABLE IF NOT EXISTS media_chapter_bookmarks (
      id TEXT PRIMARY KEY,
      media_id TEXT NOT NULL,
      title TEXT NOT NULL,
      timestamp_seconds REAL NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chapter_bookmarks_media_time
      ON media_chapter_bookmarks(media_id, timestamp_seconds ASC);
  `);

  // Migration: ensure file_size_bytes exists on media_items
  try {
    dbInstance.run(`ALTER TABLE media_items ADD COLUMN file_size_bytes INTEGER DEFAULT 0`);
  } catch {
    // Column already exists
  }

  // Migration: ensure cast exists on media_items
  try {
    dbInstance.run(`ALTER TABLE media_items ADD COLUMN cast TEXT`);
  } catch {
    // Column already exists
  }

  try {
    dbInstance.run(`ALTER TABLE media_items ADD COLUMN file_path TEXT`);
  } catch {
    // Column already exists
  }

  // Migration: ensure all watch_history_log columns exist for existing databases
  const historyColumnsToAdd = [
    `ALTER TABLE watch_history_log ADD COLUMN media_id TEXT`,
    `ALTER TABLE watch_history_log ADD COLUMN media_type TEXT DEFAULT 'movie'`,
    `ALTER TABLE watch_history_log ADD COLUMN poster_url TEXT`,
    `ALTER TABLE watch_history_log ADD COLUMN duration_seconds INTEGER DEFAULT 0`,
    `ALTER TABLE watch_history_log ADD COLUMN playback_position_seconds INTEGER DEFAULT 0`,
    `ALTER TABLE watch_history_log ADD COLUMN progress_percentage REAL DEFAULT 0.0`,
    `ALTER TABLE watch_history_log ADD COLUMN is_completed INTEGER DEFAULT 0`,
  ];
  for (const query of historyColumnsToAdd) {
    try {
      dbInstance.run(query);
    } catch {
      // Column already exists
    }
  }

  // Ensure compound indices on watch_history_log and series_watch_progress after column migrations
  dbInstance.run(`
    CREATE INDEX IF NOT EXISTS idx_watch_history_watched_at ON watch_history_log(watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_history_type_watched ON watch_history_log(media_type, watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_history_type_completed_watched ON watch_history_log(media_type, is_completed, watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_history_completed_watched ON watch_history_log(is_completed, watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_history_media_id ON watch_history_log(media_id, watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_history_series_id ON watch_history_log(series_id, watched_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_progress_series_ep ON series_watch_progress(series_id, season_number ASC, episode_number ASC);
    CREATE INDEX IF NOT EXISTS idx_watch_progress_last_watched ON series_watch_progress(last_watched_at DESC);
  `);

  persistDbToDisk();
  return dbInstance;
}

// ==========================================
// SQLITE OPERATIONS (Extracted to ./db/mediaRepo.ts & ./db/historyRepo.ts)
// ==========================================

const MAX_PLAYBACK_SETTINGS_CACHE = 200;
const lastPlaybackSettingsCache = new Map<string, { subtitleOffsetMs: number; lastWatchedSeconds: number }>();

const mediaRepo = createMediaRepo({
  getDatabase,
  persistDbToDisk,
  hasDbInstance: () => Boolean(dbInstance),
});
const historyRepo = createHistoryRepo({
  getDatabase,
  persistDbToDisk,
});

export const {
  getAllMediaFromDb,
  getMoviesFromDb,
  getSeriesFromDb,
  getAlbumsFromDb,
  getMediaByTypeFromDb,
  ensureMediaLibraryIndexes,
  searchMediaInDb,
  getRecentlyAddedMediaFromDb,
  getAllWatchlistFromDb,
  searchWatchlistInDb,
  toggleWatchlistInDb,
  removeWatchlistInDb,
  saveMediaToDb,
  batchSaveMediaToDb,
  deleteMediaFromDb,
  renameVaultMediaFile,
} = mediaRepo;

export const {
  getAllWatchProgress,
  getSeriesProgress,
  getAllProgressForSeries,
  updateWatchProgressInDb,
  getWatchHistoryFromDb,
  recordWatchHistoryInDb,
  deleteWatchHistoryItemFromDb,
  clearWatchHistoryFromDb,
  getWatchHistoryStats,
} = historyRepo;

// SQL read-only guard extracted to ./db/sqlGuard.ts

export async function executeRawSqlQuery(
  sql: string,
  options?: { allowWrite?: boolean }
): Promise<{ columns: string[]; values: SqlValue[][] }> {
  const readOnly = isReadOnlySql(sql);
  if (!readOnly && !options?.allowWrite) {
    const err = new Error(
      'Write, schema-changing, or multi-statement SQL is blocked in read-only mode. Only single SELECT, WITH, EXPLAIN, or read-only PRAGMA queries are allowed by default.'
    ) as Error & { code?: string };
    err.code = 'SQL_WRITE_FORBIDDEN';
    throw err;
  }
  const db = await getDatabase();
  const res = db.exec(sql);
  if (!readOnly) {
    persistDbToDisk();
  }
  if (res.length === 0) {
    return { columns: [], values: [] };
  }
  return {
    columns: res[0].columns,
    values: res[0].values,
  };
}

export async function getDbStats(): Promise<{
  dbFilePath: string;
  fileSizeBytes: number;
  totalMediaItems: number;
  totalSeriesTracked: number;
  totalWatchedHistory: number;
}> {
  const db = await getDatabase();
  let fileSize = 0;
  if (fs.existsSync(DB_PATH)) {
    const stats = fs.statSync(DB_PATH);
    fileSize = stats.size;
  }

  const countTable = (table: string): number => {
    const stmt = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`);
    try {
      if (stmt.step()) {
        const row = stmt.getAsObject() as { count?: unknown };
        return Number(row.count ?? 0) || 0;
      }
      return 0;
    } finally {
      stmt.free();
    }
  };

  const mediaCount = countTable('media_items');
  const seriesTracked = countTable('series_watch_progress');
  const historyCount = countTable('watch_history_log');

  return {
    dbFilePath: DB_PATH,
    fileSizeBytes: fileSize,
    totalMediaItems: mediaCount,
    totalSeriesTracked: seriesTracked,
    totalWatchedHistory: historyCount
  };
}

// Distribution stats extracted to ./db/distributionStats.ts
const distributionStatsService = createDistributionStatsService({
  getAllMediaFromDb,
  getDbStats,
});
export const { getMediaDistributionStatsFromDb } = distributionStatsService;

// Thumbnail metadata cache, smart playlists, and media collections extracted to ./db/*
const thumbnailRepo = createThumbnailRepo({ getDatabase, persistDbToDisk });
const collectionsRepo = createCollectionsRepo({ getDatabase, persistDbToDisk });

export const {
  getAllCachedThumbnailsFromDb,
  getCachedThumbnailByPath,
  saveThumbnailToDb,
  batchSaveThumbnailsToDb,
  incrementThumbnailHitInDb,
  clearThumbnailCacheInDb,
  getThumbnailCacheDbStats,
} = thumbnailRepo;

export const {
  getAllSmartPlaylists,
  saveSmartPlaylist,
  deleteSmartPlaylist,
  getAllCollectionsFromDb,
  saveCollectionToDb,
  deleteCollectionFromDb,
} = collectionsRepo;

export async function getMediaPlaybackSettings(mediaId: string) {
  const db = await getDatabase();
  const stmt = db.prepare(
    "SELECT subtitle_offset_ms, last_watched_seconds, last_watched_at FROM media_playback_settings WHERE media_id = ?"
  );
  try {
    stmt.bind([mediaId]);
    if (!stmt.step()) {
      return { subtitle_offset_ms: 0, last_watched_seconds: 0, last_watched_at: null };
    }
    const row = stmt.getAsObject() as {
      subtitle_offset_ms?: number;
      last_watched_seconds?: number;
      last_watched_at?: string | null;
    };
    return {
      subtitle_offset_ms: row.subtitle_offset_ms ?? 0,
      last_watched_seconds: row.last_watched_seconds ?? 0,
      last_watched_at: row.last_watched_at ?? null,
    };
  } finally {
    stmt.free();
  }
}

export async function saveMediaPlaybackSettings(mediaId: string, subtitleOffsetMs: number, lastWatchedSeconds: number) {
  const normalizedOffset = Number.isFinite(subtitleOffsetMs) ? Math.round(subtitleOffsetMs) : 0;
  const normalizedSeconds = Number.isFinite(lastWatchedSeconds) ? Math.floor(lastWatchedSeconds) : 0;
  const cached = lastPlaybackSettingsCache.get(mediaId);
  if (
    cached &&
    cached.subtitleOffsetMs === normalizedOffset &&
    cached.lastWatchedSeconds === normalizedSeconds
  ) {
    return;
  }

  const db = await getDatabase();
  if (!cached) {
    const checkStmt = db.prepare(
      "SELECT subtitle_offset_ms, last_watched_seconds FROM media_playback_settings WHERE media_id = ?"
    );
    try {
      checkStmt.bind([mediaId]);
      if (checkStmt.step()) {
        const prev = checkStmt.getAsObject() as {
          subtitle_offset_ms?: number;
          last_watched_seconds?: number;
        };
        if (Number(prev.subtitle_offset_ms) === normalizedOffset && Number(prev.last_watched_seconds) === normalizedSeconds) {
          if (lastPlaybackSettingsCache.size >= MAX_PLAYBACK_SETTINGS_CACHE) {
            const oldest = lastPlaybackSettingsCache.keys().next().value;
            if (oldest !== undefined) lastPlaybackSettingsCache.delete(oldest);
          }
          lastPlaybackSettingsCache.set(mediaId, { subtitleOffsetMs: normalizedOffset, lastWatchedSeconds: normalizedSeconds });
          return;
        }
      }
    } finally {
      checkStmt.free();
    }
  }

  db.run(
    `INSERT OR REPLACE INTO media_playback_settings (media_id, subtitle_offset_ms, last_watched_seconds, last_watched_at)
     VALUES (?, ?, ?, datetime('now'))`,
    [mediaId, normalizedOffset, normalizedSeconds]
  );
  if (lastPlaybackSettingsCache.size >= MAX_PLAYBACK_SETTINGS_CACHE) {
    const oldest = lastPlaybackSettingsCache.keys().next().value;
    if (oldest !== undefined) lastPlaybackSettingsCache.delete(oldest);
  }
  lastPlaybackSettingsCache.set(mediaId, { subtitleOffsetMs: normalizedOffset, lastWatchedSeconds: normalizedSeconds });
  persistDbToDisk();
}

export interface ChapterBookmarkDb {
  id: string;
  media_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

export async function getMediaChapterBookmarks(mediaId: string): Promise<ChapterBookmarkDb[]> {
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

export async function addMediaChapterBookmark(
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
  return { id, media_id: mediaId, title: cleanTitle, timestamp_seconds: safeTs, created_at: createdAt };
}

export async function deleteMediaChapterBookmark(mediaId: string, bookmarkId: string): Promise<boolean> {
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

// PERSISTENT VAULT STATE STORAGE extracted to ./db/vaultStateStore.ts
const vaultStateStore = createVaultStateStore({
  dataDir: DATA_DIR,
  dbPath: DB_PATH,
  vaultStateFile: VAULT_STATE_FILE,
  getDatabase,
  persistDbToDisk,
  persistDbToDiskSync,
});

export const {
  getPersistentStorageInfo,
  getVaultStateFromDisk,
  saveVaultStateToDiskSync,
  saveVaultStateToDisk,
  flushPendingVaultWritesSync,
  globalSanitizeVaultPaths,
} = vaultStateStore;

export async function hardResetAndDeleteDatabaseFiles(): Promise<{
  success: boolean;
  dbDeleted: boolean;
  stateDeleted: boolean;
  dbPath: string;
  statePath: string;
  message: string;
}> {
  // Advance generation so any in-flight init/persist aborts instead of restoring stale state.
  dbGeneration += 1;
  hasPendingDbWrite = false;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }

  // Clear cached promise before awaiting so subsequent calls start a fresh initialization.
  const pendingInit = dbInitialization;
  dbInitialization = null;

  if (!dbInstance && pendingInit) {
    try {
      await pendingInit;
    } catch {
      // Ignored: in-flight init was superseded or already failed.
    }
  }

  if (dbInstance) {
    try {
      dbInstance.run(`
        DROP TABLE IF EXISTS media_items;
        DROP TABLE IF EXISTS series_watch_progress;
        DROP TABLE IF EXISTS watch_history_log;
        DROP TABLE IF EXISTS thumbnail_metadata_cache;
        DROP TABLE IF EXISTS smart_playlists;
        DROP TABLE IF EXISTS media_collections;
        DROP TABLE IF EXISTS user_watchlist;
        DROP TABLE IF EXISTS media_playback_settings;
        DROP TABLE IF EXISTS media_chapter_bookmarks;
      `);
    } catch (e) {
      console.warn('Error dropping tables during hard reset:', e);
    }

    try {
      dbInstance.close();
    } catch (e) {
      console.warn('Error closing SQLite DB instance:', e);
    }
    dbInstance = null;
  }

  mediaRepo.resetMediaIndexCache();
  lastPlaybackSettingsCache.clear();
  vaultStateStore.resetVaultStateCache();

  const filesToRemove = [
    DB_PATH,
    `${DB_PATH}-journal`,
    `${DB_PATH}-wal`,
    `${DB_PATH}-shm`,
    `${DB_PATH}.tmp`,
    VAULT_STATE_FILE,
    `${VAULT_STATE_FILE}.tmp`,
  ];

  filesToRemove.forEach((filePath) => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        console.info(`[Storage] Unlinked physical storage file: ${filePath}`);
      }
    } catch (err) {
      console.error(`[Storage] Failed to unlink file ${filePath}:`, err);
    }
  });

  const dbDeleted = !fs.existsSync(DB_PATH);
  const stateDeleted = !fs.existsSync(VAULT_STATE_FILE);

  return {
    success: dbDeleted && stateDeleted,
    dbDeleted,
    stateDeleted,
    dbPath: DB_PATH,
    statePath: VAULT_STATE_FILE,
    message: dbDeleted && stateDeleted
      ? 'Successfully dropped tables, closed SQLite database connection, and unlinked physical storage files from disk.'
      : 'Executed hard reset, but one or more physical storage files remained on disk.',
  };
}

export async function resetDatabaseInDb(): Promise<void> {
  await hardResetAndDeleteDatabaseFiles();
}

// Integrity audit and cleanup extracted to ./db/integrityService.ts
const integrityService = createIntegrityService({
  getDatabase,
  persistDbToDiskSync,
  getVaultStateFromDisk,
  dbPath: DB_PATH,
});

export const { runVaultIntegrityCheck, cleanVaultIntegrityIssues } = integrityService;