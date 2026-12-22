import { useState, useEffect } from 'react';
import { apiCall } from '../../lib/api';
import { MediaMetadata, EpisodeMetadata } from '../../types';
import { generateMetadataFile } from '../../utils/nfoGenerator';
import { sqliteBatchWriter } from '../../services/sqliteBatchWriter';
import { resolveMediaWithFallback } from '../../utils/clientMediaResolver';
import { saveMediaToTauriDb } from '../../utils/tauriBridge';
import { categorizeMediaWithRetry } from '../../utils/metadataCategorizer';

export interface EpisodeProgressRecord {
  playback_position_seconds: number;
  total_duration_seconds: number;
  progress_percentage: number;
  is_completed: number;
  last_watched_at: string;
}

export interface OmdbCastData {
  success?: boolean;
  error?: string;
  director?: string;
  writer?: string;
  imdbRating?: string;
  imdbVotes?: string;
  awards?: string;
  castMembers?: Array<{ name?: string; role?: string }>;
}

interface UseMediaDetailActionsParams {
  initialMedia: MediaMetadata;
  mediaLibrary?: MediaMetadata[];
  onUpdateMedia?: (media: MediaMetadata) => void;
  onSelectMedia?: (media: MediaMetadata) => void;
  onPushToSamba: (media: MediaMetadata) => void;
}

function getErrMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

export function useMediaDetailActions({
  initialMedia,
  mediaLibrary,
  onUpdateMedia,
  onSelectMedia,
  onPushToSamba,
}: UseMediaDetailActionsParams) {
  const [media, setMedia] = useState<MediaMetadata>(initialMedia);
  const [activeSeasonTab, setActiveSeasonTab] = useState<number>(
    initialMedia.seasons && initialMedia.seasons.length > 0 ? initialMedia.seasons[0].seasonNumber : 1
  );
  const [selectedEpisodeNumber, setSelectedEpisodeNumber] = useState<number | null>(
    (initialMedia.seasons && initialMedia.seasons[0]?.episodes?.[0]?.episodeNumber) ?? 1
  );
  const [copiedNfo, setCopiedNfo] = useState(false);
  const [copiedEpNfo, setCopiedEpNfo] = useState(false);
  const [isPushed, setIsPushed] = useState(false);
  const [isSavedSqlite, setIsSavedSqlite] = useState(false);
  const [trackedEpNum, setTrackedEpNum] = useState<number | null>(null);
  const [progressSaveNotice, setProgressSaveNotice] = useState<string | null>(null);
  const [episodeProgressMap, setEpisodeProgressMap] = useState<Record<string, EpisodeProgressRecord>>({});

  const [isGeneratingSynopsis, setIsGeneratingSynopsis] = useState(false);
  const [isBulkRefreshing, setIsBulkRefreshing] = useState(false);
  const [isGeneratingFanart, setIsGeneratingFanart] = useState(false);
  const [isFetchingArt, setIsFetchingArt] = useState(false);
  const [isForceRefreshing, setIsForceRefreshing] = useState(false);
  const [generatingEpNum, setGeneratingEpNum] = useState<number | null>(null);
  const [editingEpNum, setEditingEpNum] = useState<number | null>(null);
  const [customEpPlot, setCustomEpPlot] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'overview' | 'cast' | 'versions' | 'episodes' | 'tracks'>('overview');
  const [omdbCastData, setOmdbCastData] = useState<OmdbCastData | null>(null);
  const [isLoadingCast, setIsLoadingCast] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [retryAction, setRetryAction] = useState<(() => Promise<void>) | null>(null);
  const [pictureError, setPictureError] = useState<string | null>(null);

  const [autoRemoveWatchlist, setAutoRemoveWatchlist] = useState<boolean>(() => {
    return localStorage.getItem(`autoRemove_${initialMedia.id}`) === 'true';
  });

  const [isPictureSearchOpen, setIsPictureSearchOpen] = useState(false);
  const [pictureQuery, setPictureQuery] = useState('');
  const [isSearchingPics, setIsSearchingPics] = useState(false);
  const [foundPics, setFoundPics] = useState<string[]>([]);
  const [selectedPicUrl, setSelectedPicUrl] = useState('');
  const [customPicUrlInput, setCustomPicUrlInput] = useState('');
  const [picSaveSuccess, setPicSaveSuccess] = useState(false);

  useEffect(() => {
    if (activeTab === 'cast' && !omdbCastData && !isLoadingCast) {
      setIsLoadingCast(true);
      fetch('/api/media/omdb-cast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: media.title,
          type: media.type,
          year: media.year,
        }),
      })
        .then((res) => res.json())
        .then((data: OmdbCastData) => {
          if (data.success) {
            setOmdbCastData(data);
          } else {
            setOmdbCastData({ error: 'No OMDb cast data available.' });
          }
        })
        .catch((err) => {
          console.error('Failed to fetch OMDb cast:', err);
          setOmdbCastData({ error: 'Failed to fetch OMDb cast data.' });
        })
        .finally(() => setIsLoadingCast(false));
    }
  }, [activeTab, media.title, media.type, media.year, omdbCastData, isLoadingCast]);

  useEffect(() => {
    if (media.type === 'series') {
      fetch(`/api/db/progress/${media.id}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.episodeMap) {
            setEpisodeProgressMap(data.episodeMap);
          }
        })
        .catch((err) => console.error('Error fetching episode progress:', err));
    }
  }, [media.id, media.type]);

  const handleToggleAutoRemove = () => {
    const next = !autoRemoveWatchlist;
    setAutoRemoveWatchlist(next);
    if (media.id) {
      localStorage.setItem(`autoRemove_${media.id}`, String(next));
    }
  };

  const persistMediaChange = async (updated: MediaMetadata) => {
    try {
      if (onUpdateMedia) {
        onUpdateMedia(updated);
      }

      try {
        const stored: MediaMetadata[] = JSON.parse(localStorage.getItem('sambavault_media_library_v2') || '[]');
        const idx = stored.findIndex(
          (m) => m.id === updated.id || m.title?.toLowerCase() === updated.title?.toLowerCase()
        );
        if (idx >= 0) stored[idx] = updated;
        else stored.unshift(updated);
        localStorage.setItem('sambavault_media_library_v2', JSON.stringify(stored));
      } catch (e) {
        console.warn('[MediaDetailModal] Failed persisting media update to localStorage:', e);
      }

      saveMediaToTauriDb(updated).catch((e) => {
        console.warn('[MediaDetailModal] Failed persisting media update to Tauri SQLite:', e);
      });

      const updatedWithSynopsis = updated as MediaMetadata & { synopsis?: string };
      await apiCall('/api/db/media', {
        method: 'POST',
        body: JSON.stringify({
          id: updated.id,
          media_type: updated.type,
          title: updated.title,
          original_title: updated.originalTitle || updated.title,
          synopsis: updated.overview || updatedWithSynopsis.synopsis || '',
          year: updated.year,
          rating: updated.rating,
          poster_url: updated.posterUrl,
          fanart_url: updated.fanartUrl,
          genres: JSON.stringify(updated.genres),
          cast: updated.cast ? JSON.stringify(updated.cast) : null,
          recommended_folder: updated.recommendedFolderStructure,
          raw_data: updated.source || 'gemini-ai',
        }),
      });
    } catch (err: unknown) {
      console.error('Failed to persist media change to database:', err);
      setModalError(getErrMessage(err, 'Failed to persist metadata changes to the vault.'));
      setRetryAction(() => () => persistMediaChange(updated));
    }
  };

  const handleOpenPictureSearch = () => {
    setPictureQuery(media.title);
    setSelectedPicUrl(media.posterUrl || '');
    setCustomPicUrlInput(media.posterUrl || '');
    setFoundPics(media.posterUrl ? [media.posterUrl] : []);
    setPictureError(null);
    setIsPictureSearchOpen(true);
  };

  const handleExecutePictureSearch = async () => {
    const q = pictureQuery.trim() || media.title;
    if (!q) return;
    setIsSearchingPics(true);
    setPictureError(null);
    try {
      const data = await apiCall<{ success: boolean; posterUrl?: string; fanartUrl?: string; posters?: string[] }>(
        '/api/media/fetch-art',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: q,
            type: media.type,
            year: media.year,
          }),
        }
      );
      const list: string[] = [];
      if (Array.isArray(data?.posters)) {
        list.push(...data.posters);
      }
      if (data?.posterUrl && !list.includes(data.posterUrl)) {
        list.unshift(data.posterUrl);
      }
      if (data?.fanartUrl && !list.includes(data.fanartUrl)) {
        list.push(data.fanartUrl);
      }
      setFoundPics(list);
      if (list.length > 0 && !selectedPicUrl) {
        setSelectedPicUrl(list[0]);
      }
      if (list.length === 0) {
        setPictureError('No artwork matched that query. Try a broader title or paste a direct image URL below.');
      }
    } catch (err: unknown) {
      console.error('Failed to search pictures:', err);
      setPictureError(getErrMessage(err, 'Artwork search failed. Please retry.'));
    } finally {
      setIsSearchingPics(false);
    }
  };

  const handleSavePictureChoice = async () => {
    const finalUrl = (customPicUrlInput.trim() || selectedPicUrl.trim()).trim();
    if (!finalUrl) return;

    const updated: MediaMetadata = {
      ...media,
      posterUrl: finalUrl,
    };
    setMedia(updated);
    if (onUpdateMedia) {
      onUpdateMedia(updated);
    }
    await persistMediaChange(updated);
    setPicSaveSuccess(true);
    setTimeout(() => {
      setPicSaveSuccess(false);
      setIsPictureSearchOpen(false);
    }, 800);
  };

  const currentSeason = media.seasons?.find((s) => s.seasonNumber === activeSeasonTab);
  const selectedEpisode =
    currentSeason?.episodes?.find((e) => e.episodeNumber === selectedEpisodeNumber) ||
    currentSeason?.episodes?.[0] ||
    null;

  const handleCopyNfo = () => {
    const xml = generateMetadataFile(media);
    navigator.clipboard.writeText(xml);
    setCopiedNfo(true);
    setTimeout(() => setCopiedNfo(false), 2000);
  };

  const handleCopyEpisodeNfo = (ep: EpisodeMetadata) => {
    const epXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<episodedetails>
  <title>${ep.title}</title>
  <showtitle>${media.title}</showtitle>
  <season>${activeSeasonTab}</season>
  <episode>${ep.episodeNumber}</episode>
  <plot>${ep.plot || ''}</plot>
  <rating>${ep.rating || media.rating || 8.0}</rating>
  <aired>${ep.airDate || `${media.year}-01-01`}</aired>
</episodedetails>`;
    navigator.clipboard.writeText(epXml);
    setCopiedEpNfo(true);
    setTimeout(() => setCopiedEpNfo(false), 2000);
  };

  const handlePush = () => {
    onPushToSamba(media);
    setIsPushed(true);
    setTimeout(() => setIsPushed(false), 3000);
  };

  const handleSelectVersionBranch = (versionId: string) => {
    const selectedBranch = media.versions?.find((v) => v.id === versionId);
    if (!selectedBranch) return;

    let targetMedia: MediaMetadata | undefined = selectedBranch.media;
    if (!targetMedia && mediaLibrary) {
      targetMedia = mediaLibrary.find(
        (m) => m.id === versionId || m.title.toLowerCase() === selectedBranch.title.toLowerCase()
      );
    }

    if (targetMedia) {
      const updatedMedia: MediaMetadata = {
        ...targetMedia,
        versions: media.versions,
        selectedVersionId: versionId,
        isMultiVersion: true,
      };
      setMedia(updatedMedia);
      setActiveSeasonTab(updatedMedia.seasons?.[0]?.seasonNumber || 1);
      if (updatedMedia.seasons?.[0]?.episodes?.[0]) {
        setSelectedEpisodeNumber(updatedMedia.seasons[0].episodes[0].episodeNumber);
      }
      if (onSelectMedia) onSelectMedia(updatedMedia);
      if (onUpdateMedia) onUpdateMedia(updatedMedia);
    }
  };

  const handleSaveToSqlite = async () => {
    setModalError(null);
    try {
      sqliteBatchWriter.enqueue(media);
      const res = await sqliteBatchWriter.flushNow();
      if (res.success) {
        setIsSavedSqlite(true);
        setTimeout(() => setIsSavedSqlite(false), 3000);
      } else {
        setModalError('Failed to flush metadata record to SQLite.');
        setRetryAction(() => handleSaveToSqlite);
      }
    } catch (err: unknown) {
      console.error('Error saving to SQLite:', err);
      setModalError(getErrMessage(err, 'Failed to save metadata to SQLite.'));
      setRetryAction(() => handleSaveToSqlite);
    }
  };

  const handleUpdateEpisodeWatchProgress = async (
    ep: EpisodeMetadata,
    minutesWatched: number,
    totalMinutes: number = 48,
    markCompleted: boolean = false
  ) => {
    try {
      const totalSec = totalMinutes * 60;
      const watchedSec = Math.min(minutesWatched * 60, totalSec);
      const percentage = Math.round((watchedSec / totalSec) * 100);
      const isComplete = markCompleted || percentage >= 95;

      if (isComplete && autoRemoveWatchlist) {
        await fetch('/api/db/history', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            media_id: media.id,
            title: media.title,
            type: media.type,
            year: media.year,
            poster_url: media.posterUrl,
          }),
        }).catch((err) => {
          console.warn('[MediaDetailModal] Failed adding item to watchlist:', err);
        });
        await fetch(`/api/db/watchlist/${encodeURIComponent(media.id)}`, {
          method: 'DELETE',
        }).catch((err) => {
          console.warn('[MediaDetailModal] Failed removing item from watchlist:', err);
        });
      }

      const res = await fetch('/api/db/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          series_id: media.id,
          series_title: media.title,
          season_number: activeSeasonTab,
          episode_number: ep.episodeNumber,
          episode_title: ep.title,
          playback_position_seconds: isComplete ? totalSec : watchedSec,
          total_duration_seconds: totalSec,
          progress_percentage: isComplete ? 100 : percentage,
          is_completed: isComplete,
          notes: `Season ${activeSeasonTab} Episode ${ep.episodeNumber}`,
        }),
      });

      if (res.ok) {
        const key = `s${activeSeasonTab}-e${ep.episodeNumber}`;
        const updatedRecord: EpisodeProgressRecord = {
          playback_position_seconds: isComplete ? totalSec : watchedSec,
          total_duration_seconds: totalSec,
          progress_percentage: isComplete ? 100 : percentage,
          is_completed: isComplete ? 1 : 0,
          last_watched_at: new Date().toISOString(),
        };

        setEpisodeProgressMap((prev) => ({
          ...prev,
          [key]: updatedRecord,
        }));

        setTrackedEpNum(ep.episodeNumber);
        setProgressSaveNotice(
          `Saved progress (${isComplete ? '100% Watched' : `${minutesWatched}m / ${totalMinutes}m`}) & updated SQLite timestamp!`
        );
        setTimeout(() => {
          setTrackedEpNum(null);
          setProgressSaveNotice(null);
        }, 3000);
      } else {
        setModalError('Failed to save episode progress to SQLite.');
        setRetryAction(() => () => handleUpdateEpisodeWatchProgress(ep, minutesWatched, totalMinutes, markCompleted));
      }
    } catch (err: unknown) {
      console.error('Error updating episode progress in SQLite:', err);
      setModalError(getErrMessage(err, 'Failed to save episode progress to SQLite.'));
      setRetryAction(() => () => handleUpdateEpisodeWatchProgress(ep, minutesWatched, totalMinutes, markCompleted));
    }
  };

  const handleTrackEpisodeProgress = async (ep: EpisodeMetadata) => {
    await handleUpdateEpisodeWatchProgress(ep, 0, 48, false);
  };

  const getEpisodeProgress = (epNum: number) => {
    const key = `s${activeSeasonTab}-e${epNum}`;
    return episodeProgressMap[key] || null;
  };

  const handleRegenerateMainSynopsis = async () => {
    setIsGeneratingSynopsis(true);
    setModalError(null);
    try {
      const res = await fetch('/api/metadata/generate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: media.title,
          type: media.type,
          year: media.year,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const updated: MediaMetadata = {
            ...media,
            overview: json.data.overview || media.overview,
            tagline: json.data.tagline || media.tagline,
            genres: json.data.genres || media.genres,
            rating: json.data.rating || media.rating,
            posterUrl: json.data.posterUrl || media.posterUrl,
            fanartUrl: json.data.fanartUrl || media.fanartUrl,
            cast: json.data.cast || media.cast,
          };
          setMedia(updated);
          if (onUpdateMedia) onUpdateMedia(updated);
          void persistMediaChange(updated);
        } else {
          setModalError(json?.error || 'Could not regenerate synopsis.');
          setRetryAction(() => handleRegenerateMainSynopsis);
        }
      } else {
        setModalError('Failed to regenerate synopsis from metadata server.');
        setRetryAction(() => handleRegenerateMainSynopsis);
      }
    } catch (err: unknown) {
      console.error('Failed to regenerate main synopsis:', err);
      setModalError(getErrMessage(err, 'Failed to regenerate main synopsis.'));
      setRetryAction(() => handleRegenerateMainSynopsis);
    } finally {
      setIsGeneratingSynopsis(false);
    }
  };

  const handleGenerateEpisodeSynopsis = async (ep: EpisodeMetadata) => {
    setGeneratingEpNum(ep.episodeNumber);
    setModalError(null);
    try {
      const res = await fetch('/api/metadata/generate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: media.title,
          type: 'series',
          year: media.year,
          seasonNumber: activeSeasonTab,
          episodeNumber: ep.episodeNumber,
          episodeTitle: ep.title,
        }),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const newPlot = json.data.plot || json.data.overview;
          const updatedSeasons = media.seasons?.map((s) => {
            if (s.seasonNumber !== activeSeasonTab) return s;
            return {
              ...s,
              episodes: s.episodes?.map((e) => {
                if (e.episodeNumber !== ep.episodeNumber) return e;
                return {
                  ...e,
                  plot: newPlot,
                  title: json.data.episodeTitle || e.title,
                  rating: json.data.rating || e.rating,
                };
              }),
            };
          });

          const updated: MediaMetadata = {
            ...media,
            seasons: updatedSeasons,
          };
          setMedia(updated);
          if (onUpdateMedia) onUpdateMedia(updated);
          void persistMediaChange(updated);
        } else {
          setModalError(json?.error || `Failed to generate synopsis for Episode ${ep.episodeNumber}.`);
          setRetryAction(() => () => handleGenerateEpisodeSynopsis(ep));
        }
      } else {
        setModalError(`Failed to generate synopsis for Episode ${ep.episodeNumber}.`);
        setRetryAction(() => () => handleGenerateEpisodeSynopsis(ep));
      }
    } catch (err: unknown) {
      console.error('Failed to generate episode synopsis:', err);
      setModalError(getErrMessage(err, `Failed to generate synopsis for Episode ${ep.episodeNumber}.`));
      setRetryAction(() => () => handleGenerateEpisodeSynopsis(ep));
    } finally {
      setGeneratingEpNum(null);
    }
  };

  const handleSaveCustomEpisodePlot = (ep: EpisodeMetadata) => {
    const updatedSeasons = media.seasons?.map((s) => {
      if (s.seasonNumber !== activeSeasonTab) return s;
      return {
        ...s,
        episodes: s.episodes?.map((e) => {
          if (e.episodeNumber !== ep.episodeNumber) return e;
          return {
            ...e,
            plot: customEpPlot.trim() || e.plot,
          };
        }),
      };
    });

    const updated: MediaMetadata = {
      ...media,
      seasons: updatedSeasons,
    };
    setMedia(updated);
    if (onUpdateMedia) onUpdateMedia(updated);
    void persistMediaChange(updated);
    setEditingEpNum(null);
  };

  const handleGenerateFanart = async () => {
    setIsGeneratingFanart(true);
    setModalError(null);
    try {
      const data = await apiCall<{ success: boolean; url: string }>('/api/media/generate-fanart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: media.title,
          overview: media.overview,
          mediaPath: media.path,
          type: media.type,
        }),
      });

      if (data && data.success) {
        const updated: MediaMetadata = {
          ...media,
          fanartUrl: data.url,
        };
        setMedia(updated);
        if (onUpdateMedia) onUpdateMedia(updated);
        void persistMediaChange(updated);
      } else {
        setModalError('Fanart generation did not return an artwork URL.');
        setRetryAction(() => handleGenerateFanart);
      }
    } catch (err: unknown) {
      console.error('Fanart generation failed:', err);
      setModalError(getErrMessage(err, 'Fanart generation failed.'));
      setRetryAction(() => handleGenerateFanart);
    } finally {
      setIsGeneratingFanart(false);
    }
  };

  const handleFetchOfficialArt = async () => {
    setIsFetchingArt(true);
    setModalError(null);
    try {
      const data = await apiCall<{ success: boolean; posterUrl?: string; fanartUrl?: string }>(
        '/api/media/fetch-art',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: media.title,
            type: media.type,
            year: media.year,
          }),
        }
      );

      if (data && data.success && data.posterUrl) {
        const updated: MediaMetadata = {
          ...media,
          posterUrl: data.posterUrl,
          fanartUrl: data.fanartUrl || media.fanartUrl || data.posterUrl,
        };
        setMedia(updated);
        if (onUpdateMedia) onUpdateMedia(updated);
        void persistMediaChange(updated);
      } else {
        setModalError('No official artwork returned for this title.');
        setRetryAction(() => handleFetchOfficialArt);
      }
    } catch (err: unknown) {
      console.error('Fetch official artwork failed:', err);
      setModalError(getErrMessage(err, 'Fetch official artwork failed.'));
      setRetryAction(() => handleFetchOfficialArt);
    } finally {
      setIsFetchingArt(false);
    }
  };

  const handleBulkRefresh = async () => {
    setIsBulkRefreshing(true);
    setModalError(null);
    try {
      let data: Partial<MediaMetadata> | null = null;
      try {
        data = await apiCall<Partial<MediaMetadata>>('/api/metadata/generate-synopsis', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: media.title,
            type: media.type,
            year: media.year,
          }),
        });
      } catch (err) {
        console.warn('apiCall generate-synopsis failed, falling back to client resolver:', err);
      }

      if (!data || !data.overview) {
        const resolved = await resolveMediaWithFallback(media.title, media.type, media.year);
        if (resolved) {
          data = resolved;
        }
      }

      if (data) {
        const updated: MediaMetadata = {
          ...media,
          overview: data.overview || media.overview,
          tagline: data.tagline || media.tagline,
          genres: data.genres || media.genres,
          rating: data.rating || media.rating,
          runtime: data.runtime || media.runtime,
          certification: data.certification || media.certification,
          posterUrl: data.posterUrl || media.posterUrl,
          fanartUrl: data.fanartUrl || media.fanartUrl,
          cast: data.cast || media.cast,
          seasons: data.seasons || media.seasons,
        };
        setMedia(updated);
        if (onUpdateMedia) onUpdateMedia(updated);
        void persistMediaChange(updated);

        if (updated.seasons && updated.seasons.length > 0) {
          setActiveSeasonTab(updated.seasons[0].seasonNumber);
          if (updated.seasons[0].episodes && updated.seasons[0].episodes.length > 0) {
            setSelectedEpisodeNumber(updated.seasons[0].episodes[0].episodeNumber);
          }
        }
      } else {
        setModalError('Bulk metadata refresh returned no updated fields.');
        setRetryAction(() => handleBulkRefresh);
      }
    } catch (err: unknown) {
      console.error('Bulk refresh failed:', err);
      setModalError(getErrMessage(err, 'Bulk metadata refresh failed.'));
      setRetryAction(() => handleBulkRefresh);
    } finally {
      setIsBulkRefreshing(false);
    }
  };

  const handleForceRefresh = async () => {
    if (isForceRefreshing) return;
    setIsForceRefreshing(true);
    setModalError(null);
    try {
      const cacheKey = media.recommendedFolderStructure || media.title;
      await fetch(`/api/thumbnails/cache?path=${encodeURIComponent(cacheKey)}`, {
        method: 'DELETE',
      }).catch((err) => {
        console.warn('[MediaDetailModal] Failed deleting cached thumbnail:', err);
      });

      let refreshedData: MediaMetadata | null = await categorizeMediaWithRetry(
        media.title,
        media.type,
        media.year,
        { maxRetries: 3 }
      );

      if (!refreshedData) {
        refreshedData = await resolveMediaWithFallback(media.title, media.type, media.year);
      }

      if (refreshedData) {
        const refreshed: MediaMetadata = {
          ...media,
          ...refreshedData,
          id: media.id,
        };
        setMedia(refreshed);
        if (onUpdateMedia) onUpdateMedia(refreshed);
        void persistMediaChange(refreshed);
        setProgressSaveNotice('Cache bypassed & metadata forcefully refreshed from web!');
        setTimeout(() => setProgressSaveNotice(null), 4000);
      } else {
        setModalError('Force refresh could not find updated metadata for this title.');
        setRetryAction(() => handleForceRefresh);
      }
    } catch (err: unknown) {
      console.error('Force refresh failed:', err);
      setModalError(getErrMessage(err, 'Force refresh failed.'));
      setRetryAction(() => handleForceRefresh);
    } finally {
      setIsForceRefreshing(false);
    }
  };

  const dismissModalError = () => {
    setModalError(null);
    setRetryAction(null);
  };

  const clearModalErrorForRetry = () => {
    setModalError(null);
  };

  return {
    media,
    setMedia,
    activeTab,
    setActiveTab,
    activeSeasonTab,
    setActiveSeasonTab,
    selectedEpisodeNumber,
    setSelectedEpisodeNumber,
    selectedEpisode,
    copiedNfo,
    copiedEpNfo,
    isPushed,
    isSavedSqlite,
    trackedEpNum,
    progressSaveNotice,
    getEpisodeProgress,
    isGeneratingSynopsis,
    isBulkRefreshing,
    isGeneratingFanart,
    isFetchingArt,
    isForceRefreshing,
    generatingEpNum,
    editingEpNum,
    setEditingEpNum,
    customEpPlot,
    setCustomEpPlot,
    omdbCastData,
    isLoadingCast,
    modalError,
    retryAction,
    clearModalErrorForRetry,
    dismissModalError,
    pictureError,
    autoRemoveWatchlist,
    isPictureSearchOpen,
    setIsPictureSearchOpen,
    pictureQuery,
    setPictureQuery,
    isSearchingPics,
    foundPics,
    selectedPicUrl,
    setSelectedPicUrl,
    customPicUrlInput,
    setCustomPicUrlInput,
    picSaveSuccess,
    handleToggleAutoRemove,
    handleOpenPictureSearch,
    handleExecutePictureSearch,
    handleSavePictureChoice,
    handleCopyNfo,
    handleCopyEpisodeNfo,
    handlePush,
    handleSelectVersionBranch,
    handleSaveToSqlite,
    handleUpdateEpisodeWatchProgress,
    handleTrackEpisodeProgress,
    handleRegenerateMainSynopsis,
    handleGenerateEpisodeSynopsis,
    handleSaveCustomEpisodePlot,
    handleGenerateFanart,
    handleFetchOfficialArt,
    handleBulkRefresh,
    handleForceRefresh,
  };
}
