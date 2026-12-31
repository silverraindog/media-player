import { useState, useEffect, useCallback, useRef } from 'react';
import type { MediaMetadata, MediaType, SqliteMediaItem, WatchHistoryItem } from '../../types';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';
import { logger } from '../../utils/loggerService';
import { listMountedVolumes } from '../../utils/tauriBridge';
import type { MediaRetryBannerState } from './useMediaBatchCategorize';

async function readResponseError(res: Response): Promise<string> {
  try {
    const payload = await res.json();
    const detail = payload?.error || payload?.message || payload?.details;
    if (detail) return String(detail);
  } catch (parseErr) {
    console.warn('[MediaSearch] Failed parsing error response JSON:', parseErr);
  }
  return `HTTP ${res.status}`;
}

function formatRetryDetail(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const trimmed = raw.trim();
  return trimmed ? ` (${trimmed})` : '';
}

export interface UseMediaLibraryPersistenceOptions {
  mediaLibrary: MediaMetadata[];
  initialWatchlistIds?: string[] | null;
  setRetryBanner: React.Dispatch<React.SetStateAction<MediaRetryBannerState | null>>;
}

export function useMediaLibraryPersistence({
  mediaLibrary,
  initialWatchlistIds,
  setRetryBanner,
}: UseMediaLibraryPersistenceOptions) {
  const mediaLibraryRef = useRef<MediaMetadata[]>(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;

  const [watchlistIds, setWatchlistIds] = useState<Set<string>>(new Set());
  const watchlistIdsRef = useRef<Set<string>>(watchlistIds);
  watchlistIdsRef.current = watchlistIds;

  const [recentlyAdded, setRecentlyAdded] = useState<MediaMetadata[]>([]);
  const [isRecentLoading, setIsRecentLoading] = useState(false);

  const [watchedItemsMap, setWatchedItemsMap] = useState<
    Record<string, { isCompleted: boolean; progress: number }>
  >({});
  const watchedItemsMapRef = useRef(watchedItemsMap);
  watchedItemsMapRef.current = watchedItemsMap;
  const [rawHistory, setRawHistory] = useState<WatchHistoryItem[]>([]);

  const [savedDbIds, setSavedDbIds] = useState<Record<string, boolean>>({});
  const [fileIntegrityMap, setFileIntegrityMap] = useState<
    Record<string, 'verifying' | 'reachable' | 'corrupted'>
  >({});

  const fetchWatchStatus = useCallback(
    async (isCancelledRef?: { cancelled: boolean }) => {
      try {
        const res = await fetch('/api/db/history?limit=500');
        if (!res.ok) {
          throw new Error(await readResponseError(res));
        }
        const data = (await res.json()) as { success?: boolean; history?: WatchHistoryItem[] };
        if (!isCancelledRef?.cancelled && data.success && Array.isArray(data.history)) {
          setRawHistory(data.history);
          const map: Record<string, { isCompleted: boolean; progress: number }> = {};
          data.history.forEach((h) => {
            const isComp = Boolean(h.is_completed) || (h.progress_percentage || 0) >= 90;
            if (h.media_id) {
              map[h.media_id] = { isCompleted: isComp, progress: h.progress_percentage || 0 };
            }
            if (h.title) {
              map[h.title.toLowerCase()] = { isCompleted: isComp, progress: h.progress_percentage || 0 };
            }
          });
          setWatchedItemsMap(map);
          setRetryBanner((prev) => (prev?.source === 'history' ? null : prev));
        }
      } catch (err) {
        console.warn('Failed to load watch status badges:', err);
        if (!isCancelledRef?.cancelled) {
          setRetryBanner({
            source: 'history',
            message: `Could not load watch history badges from the local database.${formatRetryDetail(err)}`,
            retryAction: () => {
              void fetchWatchStatus();
            },
          });
        }
      }
    },
    [setRetryBanner]
  );

  useEffect(() => {
    const token = { cancelled: false };
    void fetchWatchStatus(token);
    return () => {
      token.cancelled = true;
    };
  }, [fetchWatchStatus]);

  const fetchWatchlist = useCallback(
    async (isCancelledRef?: { cancelled: boolean }) => {
      try {
        const res = await fetch('/api/db/watchlist');
        if (!res.ok) {
          throw new Error(await readResponseError(res));
        }
        const data = (await res.json()) as {
          success?: boolean;
          watchlist?: Array<{ media_id: string }>;
        };
        if (!isCancelledRef?.cancelled && data.success && Array.isArray(data.watchlist)) {
          const idSet = new Set<string>(data.watchlist.map((item) => item.media_id));
          setWatchlistIds(idSet);
          setRetryBanner((prev) => (prev?.source === 'watchlist' ? null : prev));
        }
      } catch (err) {
        console.error('Failed to load watchlist from SQLite:', err);
        if (!isCancelledRef?.cancelled) {
          setRetryBanner({
            source: 'watchlist',
            message: `Could not load your saved watchlist from the local database.${formatRetryDetail(err)}`,
            retryAction: () => {
              void fetchWatchlist();
            },
          });
        }
      }
    },
    [setRetryBanner]
  );

  useEffect(() => {
    if (Array.isArray(initialWatchlistIds)) {
      setWatchlistIds(new Set(initialWatchlistIds));
      return;
    }
    if (initialWatchlistIds === null) {
      return;
    }
    const token = { cancelled: false };
    void fetchWatchlist(token);
    return () => {
      token.cancelled = true;
    };
  }, [initialWatchlistIds, fetchWatchlist]);

  const fetchRecentMedia = useCallback(async () => {
    setIsRecentLoading(true);
    try {
      const res = await fetch('/api/db/media/recent?limit=20');
      if (!res.ok) {
        throw new Error(await readResponseError(res));
      }
      const data = (await res.json()) as { success?: boolean; items?: SqliteMediaItem[] };
      if (data.success && Array.isArray(data.items)) {
        const currentLibrary = mediaLibraryRef.current || [];
        const byId = new Map<string, MediaMetadata>();
        const byTitle = new Map<string, MediaMetadata>();
        for (const m of currentLibrary) {
          byId.set(m.id, m);
          if (m.title) byTitle.set(m.title.toLowerCase(), m);
        }

        const mapped: MediaMetadata[] = data.items.map((row) => {
          const existing =
            byId.get(row.id) || (row.title ? byTitle.get(String(row.title).toLowerCase()) : undefined);
          if (existing) return existing;

          let parsedGenres: string[] = [];
          try {
            parsedGenres = JSON.parse(row.genres || '[]');
          } catch (parseErr) {
            console.warn('[MediaSearch] Failed parsing recent item genres JSON:', parseErr);
            parsedGenres = row.genres ? row.genres.split(',').map((g: string) => g.trim()) : [];
          }

          return {
            id: row.id,
            title: row.title,
            originalTitle: row.original_title,
            type: row.media_type as MediaType,
            year: row.year || 2024,
            rating: row.rating || 8.5,
            posterUrl: row.poster_url || buildLocalPosterDataUri(row.title, row.media_type),
            fanartUrl: row.fanart_url,
            overview: row.synopsis || 'Recently added media title',
            genres: parsedGenres.length > 0 ? parsedGenres : ['Drama'],
            recommendedFolderStructure: row.recommended_folder || `Media/${row.title}/`,
            recommendedFilenames: [],
            source: 'sqlite-recent',
          };
        });
        setRecentlyAdded(mapped);
        setRetryBanner((prev) => (prev?.source === 'recent' ? null : prev));
      }
    } catch (err) {
      console.error('Failed to fetch recent media from SQLite:', err);
      setRetryBanner({
        source: 'recent',
        message: `Failed to load recently added titles from the local database.${formatRetryDetail(err)}`,
        retryAction: () => {
          void fetchRecentMedia();
        },
      });
    } finally {
      setIsRecentLoading(false);
    }
  }, [setRetryBanner]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchRecentMedia();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mediaLibrary.length, fetchRecentMedia]);

  const toggleWatchlist = useCallback(
    async (media: MediaMetadata, e?: React.MouseEvent) => {
      e?.stopPropagation();
      const isCurrentlySaved = watchlistIdsRef.current.has(media.id);
      setWatchlistIds((prev) => {
        const nextSet = new Set(prev);
        if (isCurrentlySaved) nextSet.delete(media.id);
        else nextSet.add(media.id);
        return nextSet;
      });

      try {
        const res = await fetch('/api/db/watchlist/toggle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaId: media.id,
            title: media.title,
            mediaType: media.type,
            year: media.year,
            rating: media.rating,
            posterUrl: media.posterUrl,
            genres: JSON.stringify(media.genres),
            synopsis: media.overview,
          }),
        });
        if (!res.ok) {
          throw new Error(await readResponseError(res));
        }
        setRetryBanner((prev) => (prev?.source === 'watchlist' ? null : prev));
      } catch (err) {
        console.error('Failed to toggle watchlist in DB:', err);
        setWatchlistIds((prev) => {
          const reverted = new Set(prev);
          if (isCurrentlySaved) reverted.add(media.id);
          else reverted.delete(media.id);
          return reverted;
        });
        setRetryBanner({
          source: 'watchlist',
          message: `Could not update watchlist for "${media.title}".${formatRetryDetail(err)}`,
          retryAction: () => {
            void toggleWatchlist(media);
          },
        });
      }
    },
    [setRetryBanner]
  );

  const verifyFileIntegrity = useCallback(async (media: MediaMetadata, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'verifying' }));
    logger.info(`Starting File Integrity verification check for "${media.title}"...`, 'Database');

    try {
      let vols: string[] = [];
      try {
        vols = await listMountedVolumes();
      } catch (err) {
        console.warn('Failed to query mounted volumes in verifyFileIntegrity:', err);
      }

      if (!vols || vols.length === 0) {
        vols = ['/Volumes/media', '/mnt/media', '/Volumes/share', '/Volumes/disk1', '/Volumes'];
      }

      const cleanTitle = (media.title || '').trim();
      const year = media.year;
      const mediaType = media.type || 'series';

      const titleVariants: string[] = [cleanTitle];
      if (year) titleVariants.push(`${cleanTitle} (${year})`);
      const noBrackets = cleanTitle.replace(/\s*\([^)]*\)/g, '').trim();
      if (noBrackets && noBrackets !== cleanTitle) {
        titleVariants.push(noBrackets);
        if (year) titleVariants.push(`${noBrackets} (${year})`);
      }

      const categories = [
        'series', 'tv shows', 'tv', 'shows', 'movies', 'music', 'comedy', "comedy's", 'comedy’s',
        'drama', 'dramas', 'action', 'thriller', 'terror', 'horror', 'scifi', 'sci-fi', '',
      ];

      const candidates: string[] = [];
      const rawPaths = [media.folderPath, media.playbackUrl, media.recommendedFolderStructure].filter(
        Boolean
      ) as string[];

      for (const p of rawPaths) {
        const normalized = p
          .replace(/\\/g, '/')
          .replace(/^TV Shows\//i, 'series/')
          .replace(/\/TV Shows\//i, '/series/');
        candidates.push(normalized);
        const cleanRel = normalized.replace(/^[/\\]+/, '');
        for (const vol of vols) {
          candidates.push(`${vol.replace(/\\/g, '/')}/${cleanRel}`);
        }
      }

      for (const vol of vols) {
        if (!vol) continue;
        const normVol = vol.replace(/\\/g, '/');
        for (const cat of categories) {
          for (const tVar of titleVariants) {
            const parts = [normVol];
            if (cat) parts.push(cat);
            parts.push(tVar);
            if (mediaType === 'series') parts.push('Season 01');
            candidates.push(parts.join('/'));
          }
        }
      }

      const uniqueCandidates = Array.from(new Set(candidates)).filter(Boolean);
      const response = await fetch('/api/samba/verify-paths', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: uniqueCandidates }),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.exists && data.verifiedPath) {
          logger.success(
            `[File Integrity] File Verified & Accessible for "${media.title}" at: ${data.verifiedPath}`,
            'Database',
            { verifiedPath: data.verifiedPath }
          );
          setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'reachable' }));
          return;
        }
      }

      logger.warn(
        `[File Integrity] Path unreachable on local system for "${media.title}". Checked ${uniqueCandidates.length} candidate paths.`,
        'Database',
        { testedPaths: uniqueCandidates.slice(0, 10) }
      );
      setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'corrupted' }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error(
        `[File Integrity] Check error for "${media.title}": ${msg}`,
        'Database'
      );
      setFileIntegrityMap((prev) => ({ ...prev, [media.id]: 'corrupted' }));
    }
  }, []);

  const toggleWatchedStatus = useCallback(async (media: MediaMetadata, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const watchInfo =
      watchedItemsMapRef.current[media.id] || watchedItemsMapRef.current[media.title.toLowerCase()];
    const nextWatched = !watchInfo?.isCompleted;

    setWatchedItemsMap((prev) => ({
      ...prev,
      [media.id]: { isCompleted: nextWatched, progress: nextWatched ? 100 : 0 },
      [media.title.toLowerCase()]: { isCompleted: nextWatched, progress: nextWatched ? 100 : 0 },
    }));

    try {
      await fetch('/api/db/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          media_id: media.id,
          media_type: media.type,
          title: media.title,
          poster_url: media.posterUrl,
          duration_seconds: 7200,
          playback_position_seconds: nextWatched ? 7200 : 0,
          progress_percentage: nextWatched ? 100 : 0,
          is_completed: nextWatched ? 1 : 0,
        }),
      });
    } catch (err) {
      console.error('Failed to update watched status in DB:', err);
    }
  }, []);

  const handleSaveToSqlite = useCallback(
    async (media: MediaMetadata) => {
      try {
        const res = await fetch('/api/db/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(media),
        });
        if (res.ok) {
          setSavedDbIds((prev) => ({ ...prev, [media.id]: true }));
          setTimeout(() => {
            setSavedDbIds((prev) => ({ ...prev, [media.id]: false }));
          }, 3000);
          fetchRecentMedia();
        }
      } catch (err) {
        console.error('Failed to save to SQLite:', err);
      }
    },
    [fetchRecentMedia]
  );

  return {
    watchlistIds,
    recentlyAdded,
    isRecentLoading,
    watchedItemsMap,
    rawHistory,
    savedDbIds,
    fileIntegrityMap,
    toggleWatchlist,
    toggleWatchedStatus,
    verifyFileIntegrity,
    handleSaveToSqlite,
  };
}
