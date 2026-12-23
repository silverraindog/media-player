use rusqlite::{params, Connection, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct MediaItem {
    pub id: String,
    pub media_type: String,
    pub title: String,
    pub original_title: Option<String>,
    pub synopsis: String,
    pub year: Option<i32>,
    pub rating: Option<f64>,
    pub poster_url: Option<String>,
    pub fanart_url: Option<String>,
    pub genres: Option<String>,
    pub cast: Option<String>,
    pub recommended_folder: Option<String>,
    pub raw_data: Option<String>,
    pub file_size_bytes: Option<i64>,
    pub created_at: Option<String>,
    pub updated_at: Option<String>,
    pub file_path: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct WatchProgress {
    pub id: String,
    pub series_id: String,
    pub series_title: String,
    pub season_number: i32,
    pub episode_number: i32,
    pub episode_title: String,
    pub playback_position_seconds: i32,
    pub total_duration_seconds: i32,
    pub progress_percentage: f64,
    pub is_completed: i32,
    pub last_watched_at: String,
    pub notes: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct RequestLog {
    pub id: String,
    pub request_id: String,
    pub method: String,
    pub endpoint: String,
    pub params: Option<String>,
    pub status_code: i32,
    pub response_time_ms: i64,
    pub timestamp: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct UpdateRecord {
    pub id: String,
    pub table_name: String,
    pub change_type: String,
    pub affected_columns: String,
    pub changed_at: String,
    pub details: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ChapterBookmark {
    pub id: String,
    pub media_id: String,
    pub title: String,
    pub timestamp_seconds: f64,
    pub created_at: Option<String>,
}

pub fn get_data_dir(app_handle: &AppHandle) -> PathBuf {
    let home = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")).ok();
    let base_dir = if let Some(h) = home {
        PathBuf::from(h).join(".media-player")
    } else {
        app_handle.path_resolver().app_data_dir().unwrap_or_else(|| PathBuf::from("./data"))
    };
    if !base_dir.exists() {
        let _ = fs::create_dir_all(&base_dir);
    }
    // Migration: If ~/.media-player doesn't have media_vault.sqlite, check ~/.sambavault or ./data
    let target_sqlite = base_dir.join("media_vault.sqlite");
    if !target_sqlite.exists() {
        if let Ok(h) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
            let old_dir = PathBuf::from(h).join(".sambavault");
            let old_sqlite = old_dir.join("media_vault.sqlite");
            if old_sqlite.exists() {
                let _ = fs::copy(&old_sqlite, &target_sqlite);
            }
        }
    }
    base_dir
}

pub fn get_db_path(app_handle: &AppHandle) -> PathBuf {
    get_data_dir(app_handle).join("media_vault.sqlite")
}

pub fn init_db(app_handle: &AppHandle) -> Result<()> {
    let path = get_db_path(app_handle);
    let conn = Connection::open(path)?;

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS media_items (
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
            file_size_bytes INTEGER DEFAULT 0,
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

        CREATE TABLE IF NOT EXISTS media_playback_settings (
            media_id TEXT PRIMARY KEY,
            subtitle_offset_ms INTEGER DEFAULT 0,
            last_watched_seconds INTEGER DEFAULT 0,
            last_watched_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS media_chapter_bookmarks (
            id TEXT PRIMARY KEY,
            media_id TEXT NOT NULL,
            title TEXT NOT NULL,
            timestamp_seconds REAL NOT NULL,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS request_logs (
            id TEXT PRIMARY KEY,
            request_id TEXT UNIQUE NOT NULL,
            method TEXT NOT NULL,
            endpoint TEXT NOT NULL,
            params TEXT,
            status_code INTEGER DEFAULT 200,
            response_time_ms INTEGER DEFAULT 0,
            user_agent TEXT,
            created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS updates (
            id TEXT PRIMARY KEY,
            table_name TEXT,
            change_type TEXT NOT NULL,
            affected_columns TEXT,
            details TEXT,
            changed_at TEXT DEFAULT (datetime('now'))
        );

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
        CREATE INDEX IF NOT EXISTS idx_watch_history_watched_at ON watch_history_log(watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_history_type_watched ON watch_history_log(media_type, watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_history_type_completed_watched ON watch_history_log(media_type, is_completed, watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_history_completed_watched ON watch_history_log(is_completed, watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_history_media_id ON watch_history_log(media_id, watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_history_series_id ON watch_history_log(series_id, watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_watch_progress_series ON series_watch_progress(series_id);
        CREATE INDEX IF NOT EXISTS idx_watch_progress_series_ep ON series_watch_progress(series_id, season_number ASC, episode_number ASC);
        CREATE INDEX IF NOT EXISTS idx_watch_progress_last_watched ON series_watch_progress(last_watched_at DESC);
        CREATE INDEX IF NOT EXISTS idx_chapter_bookmarks_media_time ON media_chapter_bookmarks(media_id, timestamp_seconds ASC);
        CREATE INDEX IF NOT EXISTS idx_request_logs_status ON request_logs(status_code);
        CREATE INDEX IF NOT EXISTS idx_request_logs_created ON request_logs(created_at);
        CREATE INDEX IF NOT EXISTS idx_updates_table ON updates(table_name);"
    )?;

    if let Err(error) = conn.execute("ALTER TABLE media_items ADD COLUMN file_path TEXT", []) {
        if !error.to_string().contains("duplicate column name") {
            return Err(error);
        }
    }

    Ok(())
}

#[tauri::command]
pub fn get_all_media(app_handle: AppHandle) -> Result<Vec<MediaItem>, String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT * FROM media_items ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;

    let media_iter = stmt
        .query_map([], |row| {
            Ok(MediaItem {
                id: row.get(0)?,
                media_type: row.get(1)?,
                title: row.get(2)?,
                original_title: row.get(3)?,
                synopsis: row.get(4)?,
                year: row.get(5)?,
                rating: row.get(6)?,
                poster_url: row.get(7)?,
                fanart_url: row.get(8)?,
                genres: row.get(9)?,
                cast: row.get(10)?,
                recommended_folder: row.get(11)?,
                raw_data: row.get(12)?,
                file_size_bytes: row.get(13)?,
                created_at: row.get(14)?,
                updated_at: row.get(15)?,
                file_path: row.get("file_path")?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for item in media_iter {
        results.push(item.map_err(|e| e.to_string())?);
    }
    Ok(results)
}

#[tauri::command]
pub fn get_movies(app_handle: AppHandle) -> Result<Vec<MediaItem>, String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT * FROM media_items WHERE media_type = 'movie' ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;

    let media_iter = stmt
        .query_map([], |row| {
            Ok(MediaItem {
                id: row.get(0)?,
                media_type: row.get(1)?,
                title: row.get(2)?,
                original_title: row.get(3)?,
                synopsis: row.get(4)?,
                year: row.get(5)?,
                rating: row.get(6)?,
                poster_url: row.get(7)?,
                fanart_url: row.get(8)?,
                genres: row.get(9)?,
                cast: row.get(10)?,
                recommended_folder: row.get(11)?,
                raw_data: row.get(12)?,
                file_size_bytes: row.get(13)?,
                created_at: row.get(14)?,
                updated_at: row.get(15)?,
                file_path: row.get("file_path")?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for item in media_iter {
        results.push(item.map_err(|e| e.to_string())?);
    }
    Ok(results)
}

#[tauri::command]
pub fn get_series(app_handle: AppHandle) -> Result<Vec<MediaItem>, String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT * FROM media_items WHERE media_type = 'series' ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;

    let media_iter = stmt
        .query_map([], |row| {
            Ok(MediaItem {
                id: row.get(0)?,
                media_type: row.get(1)?,
                title: row.get(2)?,
                original_title: row.get(3)?,
                synopsis: row.get(4)?,
                year: row.get(5)?,
                rating: row.get(6)?,
                poster_url: row.get(7)?,
                fanart_url: row.get(8)?,
                genres: row.get(9)?,
                cast: row.get(10)?,
                recommended_folder: row.get(11)?,
                raw_data: row.get(12)?,
                file_size_bytes: row.get(13)?,
                created_at: row.get(14)?,
                updated_at: row.get(15)?,
                file_path: row.get("file_path")?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for item in media_iter {
        results.push(item.map_err(|e| e.to_string())?);
    }
    Ok(results)
}

#[tauri::command]
pub fn get_albums(app_handle: AppHandle) -> Result<Vec<MediaItem>, String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT * FROM media_items WHERE media_type IN ('album', 'music', 'audio') ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;

    let media_iter = stmt
        .query_map([], |row| {
            Ok(MediaItem {
                id: row.get(0)?,
                media_type: row.get(1)?,
                title: row.get(2)?,
                original_title: row.get(3)?,
                synopsis: row.get(4)?,
                year: row.get(5)?,
                rating: row.get(6)?,
                poster_url: row.get(7)?,
                fanart_url: row.get(8)?,
                genres: row.get(9)?,
                cast: row.get(10)?,
                recommended_folder: row.get(11)?,
                raw_data: row.get(12)?,
                file_size_bytes: row.get(13)?,
                created_at: row.get(14)?,
                updated_at: row.get(15)?,
                file_path: row.get("file_path")?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for item in media_iter {
        results.push(item.map_err(|e| e.to_string())?);
    }
    Ok(results)
}

#[tauri::command]
pub fn get_media_by_type(app_handle: AppHandle, media_type: String) -> Result<Vec<MediaItem>, String> {
    let lower = media_type.to_lowercase();
    match lower.as_str() {
        "movie" | "movies" => get_movies(app_handle),
        "series" | "tv" | "shows" => get_series(app_handle),
        "album" | "albums" | "music" | "audio" => get_albums(app_handle),
        _ => get_all_media(app_handle),
    }
}

#[tauri::command]
pub fn save_media(app_handle: AppHandle, media: MediaItem) -> Result<(), String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO media_items (id, media_type, title, original_title, synopsis, year, rating, poster_url, fanart_url, genres, cast, recommended_folder, raw_data, file_size_bytes, file_path, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, datetime('now'))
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
           updated_at = datetime('now')",
        params![
            media.id,
            media.media_type,
            media.title,
            media.original_title,
            media.synopsis,
            media.year,
            media.rating,
            media.poster_url,
            media.fanart_url,
            media.genres,
            media.cast,
            media.recommended_folder,
            media.raw_data,
            media.file_size_bytes,
            media.file_path,
        ],
    ).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn update_watch_progress(app_handle: AppHandle, progress: WatchProgress) -> Result<(), String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO series_watch_progress (id, series_id, series_title, season_number, episode_number, episode_title, playback_position_seconds, total_duration_seconds, progress_percentage, is_completed, last_watched_at, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, datetime('now'), ?11)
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
           notes = excluded.notes",
        params![
            progress.id,
            progress.series_id,
            progress.series_title,
            progress.season_number,
            progress.episode_number,
            progress.episode_title,
            progress.playback_position_seconds,
            progress.total_duration_seconds,
            progress.progress_percentage,
            progress.is_completed,
            progress.notes,
        ],
    ).map_err(|e| e.to_string())?;

    Ok(())
}

#[tauri::command]
pub fn reset_database(app_handle: AppHandle) -> Result<(), String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;

    conn.execute_batch(
        "DELETE FROM media_items;
         DELETE FROM series_watch_progress;
         DELETE FROM watch_history_log;
         DELETE FROM user_watchlist;
         DELETE FROM media_chapter_bookmarks;"
    ).map_err(|e| e.to_string())?;

    // Also wipe vault_state.json in data_dir
    let state_file = get_data_dir(&app_handle).join("vault_state.json");
    if state_file.exists() {
        let _ = fs::write(&state_file, "{\"mediaLibrary\":[],\"sambaTree\":[],\"version\":1}");
    }

    Ok(())
}

#[tauri::command]
pub fn save_media_batch(app_handle: AppHandle, items: Vec<MediaItem>) -> Result<(), String> {
    let path = get_db_path(&app_handle);
    let mut conn = Connection::open(path).map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;

    {
        let mut stmt = tx.prepare(
            "INSERT INTO media_items (id, media_type, title, original_title, synopsis, year, rating, poster_url, fanart_url, genres, cast, recommended_folder, raw_data, file_size_bytes, file_path, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, datetime('now'))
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
               updated_at = datetime('now')"
        ).map_err(|e| e.to_string())?;

        for media in items {
            stmt.execute(params![
                media.id,
                media.media_type,
                media.title,
                media.original_title,
                media.synopsis,
                media.year,
                media.rating,
                media.poster_url,
                media.fanart_url,
                media.genres,
                media.cast,
                media.recommended_folder,
                media.raw_data,
                media.file_size_bytes,
                media.file_path,
            ]).map_err(|e| e.to_string())?;
        }
    }

    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_vault_state(app_handle: AppHandle) -> Result<Option<String>, String> {
    let state_file = get_data_dir(&app_handle).join("vault_state.json");
    if state_file.exists() {
        let content = fs::read_to_string(&state_file).map_err(|e| e.to_string())?;
        Ok(Some(content))
    } else {
        if let Ok(h) = std::env::var("HOME").or_else(|_| std::env::var("USERPROFILE")) {
            let old_state = PathBuf::from(h).join(".sambavault").join("vault_state.json");
            if old_state.exists() {
                if let Ok(content) = fs::read_to_string(&old_state) {
                    let _ = fs::write(&state_file, &content);
                    return Ok(Some(content));
                }
            }
        }
        Ok(None)
    }
}

#[tauri::command]
pub fn save_vault_state(app_handle: AppHandle, state_json: String) -> Result<(), String> {
    let state_file = get_data_dir(&app_handle).join("vault_state.json");
    fs::write(&state_file, state_json).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn get_chapter_bookmarks(app_handle: AppHandle, media_id: String) -> Result<Vec<ChapterBookmark>, String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, media_id, title, timestamp_seconds, created_at
             FROM media_chapter_bookmarks
             WHERE media_id = ?1
             ORDER BY timestamp_seconds ASC",
        )
        .map_err(|e| e.to_string())?;

    let iter = stmt
        .query_map(params![media_id], |row| {
            Ok(ChapterBookmark {
                id: row.get(0)?,
                media_id: row.get(1)?,
                title: row.get(2)?,
                timestamp_seconds: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut results = Vec::new();
    for item in iter {
        results.push(item.map_err(|e| e.to_string())?);
    }
    Ok(results)
}

#[tauri::command]
pub fn add_chapter_bookmark(
    app_handle: AppHandle,
    media_id: String,
    title: String,
    timestamp_seconds: f64,
) -> Result<ChapterBookmark, String> {
    let clean_title = title.trim().to_string();
    if clean_title.is_empty() {
        return Err("Bookmark title is required".to_string());
    }
    let safe_timestamp = if timestamp_seconds.is_finite() && timestamp_seconds >= 0.0 {
        timestamp_seconds
    } else {
        0.0
    };
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let bookmark_id = format!("bm-{}", nanos);

    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO media_chapter_bookmarks (id, media_id, title, timestamp_seconds, created_at)
         VALUES (?1, ?2, ?3, ?4, datetime('now'))",
        params![bookmark_id, media_id, clean_title, safe_timestamp],
    )
    .map_err(|e| e.to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, media_id, title, timestamp_seconds, created_at
             FROM media_chapter_bookmarks
             WHERE id = ?1",
        )
        .map_err(|e| e.to_string())?;

    stmt.query_row(params![bookmark_id], |row| {
        Ok(ChapterBookmark {
            id: row.get(0)?,
            media_id: row.get(1)?,
            title: row.get(2)?,
            timestamp_seconds: row.get(3)?,
            created_at: row.get(4)?,
        })
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_chapter_bookmark(
    app_handle: AppHandle,
    media_id: String,
    bookmark_id: String,
) -> Result<(), String> {
    let path = get_db_path(&app_handle);
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute(
        "DELETE FROM media_chapter_bookmarks WHERE id = ?1 AND media_id = ?2",
        params![bookmark_id, media_id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}