export const REQUIRED_MEDIA_INDEXES = [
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
];

export const REQUIRED_WATCHLIST_INDEXES = [
  'idx_watchlist_media_id',
  'idx_watchlist_type_added_at',
  'idx_watchlist_type_year_title',
  'idx_watchlist_type_rating_title',
];

export const HISTORY_INDEX_SPECS: ReadonlyArray<{ name: string; columns: string[]; sql: string }> = [
  {
    name: 'idx_watch_history_watched',
    columns: ['watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_watched ON watch_history_log(watched_at);`,
  },
  {
    name: 'idx_watch_history_watched_at',
    columns: ['watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_watched_at ON watch_history_log(watched_at DESC);`,
  },
  {
    name: 'idx_watch_history_type_watched',
    columns: ['media_type', 'watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_type_watched ON watch_history_log(media_type, watched_at DESC);`,
  },
  {
    name: 'idx_watch_history_type_completed_watched',
    columns: ['media_type', 'is_completed', 'watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_type_completed_watched ON watch_history_log(media_type, is_completed, watched_at DESC);`,
  },
  {
    name: 'idx_watch_history_completed_watched',
    columns: ['is_completed', 'watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_completed_watched ON watch_history_log(is_completed, watched_at DESC);`,
  },
  {
    name: 'idx_watch_history_media_id',
    columns: ['media_id', 'watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_media_id ON watch_history_log(media_id, watched_at DESC);`,
  },
  {
    name: 'idx_watch_history_series_id',
    columns: ['series_id', 'watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_history_series_id ON watch_history_log(series_id, watched_at DESC);`,
  },
];

export const PROGRESS_INDEX_SPECS: ReadonlyArray<{ name: string; columns: string[]; sql: string }> = [
  {
    name: 'idx_watch_progress_series',
    columns: ['series_id'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_progress_series ON series_watch_progress(series_id);`,
  },
  {
    name: 'idx_watch_progress_series_ep',
    columns: ['series_id', 'season_number', 'episode_number'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_progress_series_ep ON series_watch_progress(series_id, season_number ASC, episode_number ASC);`,
  },
  {
    name: 'idx_watch_progress_last_watched',
    columns: ['last_watched_at'],
    sql: `CREATE INDEX IF NOT EXISTS idx_watch_progress_last_watched ON series_watch_progress(last_watched_at DESC);`,
  },
];

export function resolveMediaOrderBy(sort?: string): string {
  switch ((sort || '').trim().toLowerCase()) {
    case 'year-desc':
      return 'year DESC, rating DESC, title COLLATE NOCASE ASC';
    case 'year-asc':
      return 'year ASC, title COLLATE NOCASE ASC';
    case 'rating-desc':
      return 'rating DESC, title COLLATE NOCASE ASC';
    case 'rating-asc':
      return 'rating ASC, title COLLATE NOCASE ASC';
    case 'title-asc':
      return 'title COLLATE NOCASE ASC';
    case 'title-desc':
      return 'title COLLATE NOCASE DESC';
    case 'recently-added':
    case 'updated_at':
    default:
      return 'updated_at DESC, title COLLATE NOCASE ASC';
  }
}

export function resolveWatchlistOrderBy(sort?: string): string {
  switch ((sort || '').trim().toLowerCase()) {
    case 'year-desc':
      return 'year DESC, title COLLATE NOCASE ASC';
    case 'year-asc':
      return 'year ASC, title COLLATE NOCASE ASC';
    case 'rating-desc':
      return 'rating DESC, title COLLATE NOCASE ASC';
    case 'rating-asc':
      return 'rating ASC, title COLLATE NOCASE ASC';
    case 'title-asc':
      return 'title COLLATE NOCASE ASC';
    case 'title-desc':
      return 'title COLLATE NOCASE DESC';
    case 'recently-added':
    case 'added_at':
    default:
      return 'added_at DESC';
  }
}
