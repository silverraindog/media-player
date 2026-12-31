import type { Database } from 'sql.js';
import {
  clampUserRating,
  normalizeCustomTags,
  sanitizePersonalNotes,
} from '../../utils/mediaCurationHelpers';

const MAX_PLAYBACK_SETTINGS_CACHE = 200;

interface CachedPlaybackSettings {
  subtitleOffsetMs: number;
  lastWatchedSeconds: number;
  playbackSpeed: number;
  userRating: number;
  customTagsJson: string;
  personalNotes: string;
}

export interface SavePlaybackSettingsExtra {
  userRating?: number;
  customTags?: string[];
  personalNotes?: string;
}

export interface PlaybackSettingsContext {
  getDatabase: () => Promise<Database>;
  persistDbToDisk: () => void;
}

export function createPlaybackSettingsRepo({ getDatabase, persistDbToDisk }: PlaybackSettingsContext) {
  const lastPlaybackSettingsCache = new Map<string, CachedPlaybackSettings>();

  async function getMediaPlaybackSettings(mediaId: string) {
    const db = await getDatabase();
    const stmt = db.prepare(
      'SELECT subtitle_offset_ms, last_watched_seconds, playback_speed, user_rating, custom_tags, personal_notes, last_watched_at FROM media_playback_settings WHERE media_id = ?'
    );
    try {
      stmt.bind([mediaId]);
      if (!stmt.step()) {
        return {
          subtitle_offset_ms: 0,
          last_watched_seconds: 0,
          playback_speed: 1,
          user_rating: 0,
          custom_tags: [] as string[],
          personal_notes: '',
          last_watched_at: null,
        };
      }
      const row = stmt.getAsObject() as {
        subtitle_offset_ms?: number;
        last_watched_seconds?: number;
        playback_speed?: number;
        user_rating?: number;
        custom_tags?: string;
        personal_notes?: string;
        last_watched_at?: string | null;
      };
      const rawSpeed = Number(row.playback_speed);
      const safeSpeed = Number.isFinite(rawSpeed) && rawSpeed >= 0.25 && rawSpeed <= 4 ? rawSpeed : 1;
      return {
        subtitle_offset_ms: row.subtitle_offset_ms ?? 0,
        last_watched_seconds: row.last_watched_seconds ?? 0,
        playback_speed: safeSpeed,
        user_rating: clampUserRating(row.user_rating ?? 0),
        custom_tags: normalizeCustomTags(row.custom_tags ?? '[]'),
        personal_notes: sanitizePersonalNotes(row.personal_notes ?? ''),
        last_watched_at: row.last_watched_at ?? null,
      };
    } finally {
      stmt.free();
    }
  }

  async function saveMediaPlaybackSettings(
    mediaId: string,
    subtitleOffsetMs?: number,
    lastWatchedSeconds?: number,
    playbackSpeed?: number,
    extra?: SavePlaybackSettingsExtra
  ) {
    const db = await getDatabase();
    let existingOffset = 0;
    let existingSeconds = 0;
    let existingSpeed = 1;
    let existingRating = 0;
    let existingTagsJson = '[]';
    let existingNotes = '';
    const cached = lastPlaybackSettingsCache.get(mediaId);
    if (cached) {
      existingOffset = cached.subtitleOffsetMs;
      existingSeconds = cached.lastWatchedSeconds;
      existingSpeed = cached.playbackSpeed;
      existingRating = cached.userRating;
      existingTagsJson = cached.customTagsJson;
      existingNotes = cached.personalNotes;
    } else {
      const checkStmt = db.prepare(
        'SELECT subtitle_offset_ms, last_watched_seconds, playback_speed, user_rating, custom_tags, personal_notes FROM media_playback_settings WHERE media_id = ?'
      );
      try {
        checkStmt.bind([mediaId]);
        if (checkStmt.step()) {
          const prev = checkStmt.getAsObject() as {
            subtitle_offset_ms?: number;
            last_watched_seconds?: number;
            playback_speed?: number;
            user_rating?: number;
            custom_tags?: string;
            personal_notes?: string;
          };
          existingOffset = Number.isFinite(Number(prev.subtitle_offset_ms)) ? Number(prev.subtitle_offset_ms) : 0;
          existingSeconds = Number.isFinite(Number(prev.last_watched_seconds)) ? Number(prev.last_watched_seconds) : 0;
          const prevSpeed = Number(prev.playback_speed);
          existingSpeed = Number.isFinite(prevSpeed) && prevSpeed >= 0.25 && prevSpeed <= 4 ? prevSpeed : 1;
          existingRating = clampUserRating(prev.user_rating ?? 0);
          existingTagsJson = JSON.stringify(normalizeCustomTags(prev.custom_tags ?? '[]'));
          existingNotes = sanitizePersonalNotes(prev.personal_notes ?? '');
        }
      } finally {
        checkStmt.free();
      }
    }

    const normalizedOffset =
      subtitleOffsetMs !== undefined && Number.isFinite(subtitleOffsetMs)
        ? Math.round(subtitleOffsetMs)
        : existingOffset;
    const normalizedSeconds =
      lastWatchedSeconds !== undefined && Number.isFinite(lastWatchedSeconds)
        ? Math.floor(lastWatchedSeconds)
        : existingSeconds;
    const normalizedSpeed =
      playbackSpeed !== undefined && Number.isFinite(playbackSpeed)
        ? Math.round(Math.max(0.25, Math.min(4, playbackSpeed)) * 100) / 100
        : existingSpeed;
    const normalizedRating =
      extra?.userRating !== undefined ? clampUserRating(extra.userRating) : existingRating;
    const normalizedTagsJson =
      extra?.customTags !== undefined
        ? JSON.stringify(normalizeCustomTags(extra.customTags))
        : existingTagsJson;
    const normalizedNotes =
      extra?.personalNotes !== undefined
        ? sanitizePersonalNotes(extra.personalNotes)
        : existingNotes;

    if (
      cached &&
      cached.subtitleOffsetMs === normalizedOffset &&
      cached.lastWatchedSeconds === normalizedSeconds &&
      cached.playbackSpeed === normalizedSpeed &&
      cached.userRating === normalizedRating &&
      cached.customTagsJson === normalizedTagsJson &&
      cached.personalNotes === normalizedNotes
    ) {
      return;
    }

    db.run(
      `INSERT OR REPLACE INTO media_playback_settings
       (media_id, subtitle_offset_ms, last_watched_seconds, playback_speed, user_rating, custom_tags, personal_notes, last_watched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        mediaId,
        normalizedOffset,
        normalizedSeconds,
        normalizedSpeed,
        normalizedRating,
        normalizedTagsJson,
        normalizedNotes,
      ]
    );
    if (lastPlaybackSettingsCache.size >= MAX_PLAYBACK_SETTINGS_CACHE) {
      const oldest = lastPlaybackSettingsCache.keys().next().value;
      if (oldest !== undefined) lastPlaybackSettingsCache.delete(oldest);
    }
    lastPlaybackSettingsCache.set(mediaId, {
      subtitleOffsetMs: normalizedOffset,
      lastWatchedSeconds: normalizedSeconds,
      playbackSpeed: normalizedSpeed,
      userRating: normalizedRating,
      customTagsJson: normalizedTagsJson,
      personalNotes: normalizedNotes,
    });
    persistDbToDisk();
  }

  async function getAllMediaCuration(): Promise<
    Record<string, { userRating: number; customTags: string[]; personalNotes: string }>
  > {
    const db = await getDatabase();
    const stmt = db.prepare(
      `SELECT media_id, user_rating, custom_tags, personal_notes
       FROM media_playback_settings
       WHERE COALESCE(user_rating, 0) > 0
          OR (custom_tags IS NOT NULL AND custom_tags != '' AND custom_tags != '[]')
          OR (personal_notes IS NOT NULL AND personal_notes != '')`
    );
    const result: Record<string, { userRating: number; customTags: string[]; personalNotes: string }> = {};
    try {
      while (stmt.step()) {
        const row = stmt.getAsObject() as {
          media_id?: string;
          user_rating?: number;
          custom_tags?: string;
          personal_notes?: string;
        };
        if (!row.media_id) continue;
        result[row.media_id] = {
          userRating: clampUserRating(row.user_rating ?? 0),
          customTags: normalizeCustomTags(row.custom_tags ?? '[]'),
          personalNotes: sanitizePersonalNotes(row.personal_notes ?? ''),
        };
      }
      return result;
    } finally {
      stmt.free();
    }
  }

  function resetPlaybackSettingsCache() {
    lastPlaybackSettingsCache.clear();
  }

  return {
    getMediaPlaybackSettings,
    saveMediaPlaybackSettings,
    getAllMediaCuration,
    resetPlaybackSettingsCache,
  };
}
