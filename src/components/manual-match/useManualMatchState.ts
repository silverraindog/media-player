import React, { useState, useEffect } from 'react';
import { buildLocalPosterDataUri, buildLocalFanartDataUri, hasRealArtworkUrl } from '../../utils/artworkFallback';
import type {
  MediaMetadata,
  MediaType,
  EpisodeMetadata,
  SeasonMetadata,
} from '../../types';
import { resolveMediaWithFallback } from '../../utils/clientMediaResolver';
import {
  extractSeasonNumberFromPath,
  extractEpisodeInfoFromFilename,
  parseTitleAndYear,
  detectMediaType,
} from '../../utils/mediaExtractor';
import { CURATED_MEDIA_DATABASE } from '../../data/curatedMedia';
import { saveMediaToTauriDb } from '../../utils/tauriBridge';

interface SynopsisApiPayload {
  success?: boolean;
  data?: {
    title?: string;
    year?: number;
    overview?: string;
    plot?: string;
    tagline?: string;
    genres?: string[];
    rating?: number;
    posterUrl?: string;
    fanartUrl?: string;
    episodeTitle?: string;
    seasons?: SeasonMetadata[];
  };
}

interface UseManualMatchStateParams {
  isOpen: boolean;
  rawPathOrName: string;
  initialMediaType?: MediaType;
  onSaveMatchedMedia: (media: MediaMetadata) => void;
  onClose: () => void;
}

function getErrMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

function parseSafeJson(text: string, context: string): SynopsisApiPayload | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as SynopsisApiPayload;
  } catch (err) {
    console.warn(`[ManualMatchModal] Failed parsing JSON in ${context}:`, err);
    return null;
  }
}

export function useManualMatchState({
  isOpen,
  rawPathOrName,
  initialMediaType,
  onSaveMatchedMedia,
  onClose,
}: UseManualMatchStateParams) {
  const [folderName, setFolderName] = useState('');
  const [fileName, setFileName] = useState('');
  const [detectedSeason, setDetectedSeason] = useState<number | undefined>(undefined);
  const [detectedEpisode, setDetectedEpisode] = useState<number | undefined>(undefined);

  const [mediaType, setMediaType] = useState<MediaType>(initialMediaType || 'series');
  const [customTitle, setCustomTitle] = useState('');
  const [customYear, setCustomYear] = useState<number>(new Date().getFullYear());
  const [customSeasonNumber, setCustomSeasonNumber] = useState<number>(1);

  const [customOverview, setCustomOverview] = useState('');
  const [customTagline, setCustomTagline] = useState('');
  const [customGenres, setCustomGenres] = useState('Drama, Feature');
  const [customRating, setCustomRating] = useState<number>(8.5);
  const [customPosterUrl, setCustomPosterUrl] = useState('');

  const [pictureSearchQuery, setPictureSearchQuery] = useState('');
  const [isSearchingPictures, setIsSearchingPictures] = useState(false);
  const [pictureResults, setPictureResults] = useState<string[]>([]);
  const [pictureSearchError, setPictureSearchError] = useState<string | null>(null);

  const [isSearching, setIsSearching] = useState(false);
  const [isFetchingSynopsisOnly, setIsFetchingSynopsisOnly] = useState(false);
  const [generatingEpIndex, setGeneratingEpIndex] = useState<number | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [episodeError, setEpisodeError] = useState<{ index: number; message: string } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<MediaMetadata | null>(null);

  const [episodesList, setEpisodesList] = useState<EpisodeMetadata[]>([]);
  const [expandedEpisodeIndex, setExpandedEpisodeIndex] = useState<number | null>(0);
  const [saveStatus, setSaveStatus] = useState<'Unsaved Changes' | 'Writing to Samba...' | 'Saved to Vault'>('Unsaved Changes');

  useEffect(() => {
    setSaveStatus('Unsaved Changes');
  }, [customTitle, customOverview, customTagline, customGenres, customRating, customPosterUrl, customSeasonNumber]);

  const handleAutoLookup = async (
    titleQuery: string,
    type: MediaType,
    seasonNum: number = 1,
    episodeNum: number = 1,
    epTitleGuess?: string,
    overrides?: { year?: number; matchedFilename?: string }
  ) => {
    if (!titleQuery.trim()) return;
    setIsSearching(true);
    setSearchError(null);
    const activeYear = overrides?.year ?? customYear;
    const activeFileName = overrides?.matchedFilename ?? fileName;

    try {
      const localMatch = CURATED_MEDIA_DATABASE.find(
        (m) => m.title.toLowerCase() === titleQuery.toLowerCase().trim() && m.type === type
      );

      if (localMatch) {
        setPreviewMedia(localMatch);
        setCustomOverview(localMatch.overview || '');
        setCustomTagline(localMatch.tagline || '');
        setCustomGenres(localMatch.genres?.join(', ') || 'Drama, Feature');
        setCustomRating(localMatch.rating || 8.5);
        if (localMatch.posterUrl) setCustomPosterUrl(localMatch.posterUrl);

        if (localMatch.seasons && localMatch.seasons.length > 0) {
          const matchedSeason = localMatch.seasons.find((s) => s.seasonNumber === seasonNum) || localMatch.seasons[0];
          setEpisodesList(matchedSeason.episodes || []);
        }
        return;
      }

      const res = await fetch('/api/metadata/generate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: titleQuery,
          type,
          year: activeYear,
          seasonNumber: seasonNum,
          episodeNumber: episodeNum,
          episodeTitle: epTitleGuess,
        }),
      });

      if (res.ok) {
        const text = await res.text();
        const json = parseSafeJson(text, 'auto-lookup');
        if (json && json.success && json.data) {
          const d = json.data;
          const overviewText = d.overview || `${titleQuery} synopsis and media package.`;
          const taglineText = d.tagline || 'Original Media Vault Edition';
          const genreList = d.genres || (type === 'series' ? ['Drama', 'Series'] : ['Feature Film', 'Cinema']);
          const ratingNum = d.rating || 8.5;
          let poster = d.posterUrl && hasRealArtworkUrl(d.posterUrl) ? d.posterUrl : '';
          let fanart = d.fanartUrl && hasRealArtworkUrl(d.fanartUrl) ? d.fanartUrl : '';

          if (!poster) {
            try {
              const artRes = await fetch('/api/media/fetch-art', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: d.title || titleQuery, type, year: d.year || activeYear }),
              });
              if (artRes.ok) {
                const artData = (await artRes.json()) as { posterUrl?: string; fanartUrl?: string };
                if (artData.posterUrl) poster = artData.posterUrl;
                if (artData.fanartUrl) fanart = artData.fanartUrl;
              }
            } catch (e) {
              console.warn('Modal live art fetch error:', e);
            }
          }

          if (!poster) poster = buildLocalPosterDataUri(d.title || titleQuery, type);
          if (!fanart) fanart = poster;

          setCustomOverview(overviewText);
          setCustomTagline(taglineText);
          setCustomGenres(genreList.join(', '));
          setCustomRating(ratingNum);
          setCustomPosterUrl(poster);

          const newMedia: MediaMetadata = {
            id: `matched-${type}-${Date.now()}`,
            type,
            title: d.title || titleQuery,
            year: d.year || activeYear,
            overview: overviewText,
            tagline: taglineText,
            genres: genreList,
            rating: ratingNum,
            posterUrl: poster,
            fanartUrl: fanart,
            recommendedFolderStructure:
              type === 'series'
                ? `TV Shows/${titleQuery}/Season ${String(seasonNum).padStart(2, '0')}/`
                : `Movies/${titleQuery} (${activeYear})/`,
            recommendedFilenames: [
              activeFileName || `${titleQuery}.${type === 'album' ? 'mp3' : 'mkv'}`,
              type === 'series' ? 'tvshow.nfo' : 'movie.nfo',
              'poster.jpg',
            ],
            matchedFilename: activeFileName,
            source: 'gemini-ai',
            seasons:
              type === 'series'
                ? d.seasons || [
                    {
                      seasonNumber: seasonNum,
                      name: `Season ${seasonNum}`,
                      episodeCount: 1,
                      episodes: [
                        {
                          episodeNumber: episodeNum,
                          seasonNumber: seasonNum,
                          title: d.episodeTitle || epTitleGuess || `Episode ${episodeNum}`,
                          plot: d.plot || `Synopsis for Season ${seasonNum} Episode ${episodeNum} of ${titleQuery}.`,
                          rating: d.rating || 8.5,
                        },
                      ],
                    },
                  ]
                : undefined,
          };

          setPreviewMedia(newMedia);
          if (newMedia.seasons && newMedia.seasons[0]) {
            setEpisodesList(newMedia.seasons[0].episodes || []);
          }
          return;
        }
      } else {
        throw new Error(`Metadata service returned HTTP ${res.status}`);
      }

      const resolved = await resolveMediaWithFallback(titleQuery, type, activeYear);
      if (resolved) {
        setCustomOverview(resolved.overview);
        setCustomTagline(resolved.tagline || '');
        setCustomGenres(resolved.genres.join(', '));
        setCustomRating(resolved.rating || 8.5);
        setCustomPosterUrl(resolved.posterUrl);

        const newMedia: MediaMetadata = {
          ...resolved,
          id: `matched-${type}-${Date.now()}`,
          matchedFilename: activeFileName,
        };

        setPreviewMedia(newMedia);
        if (newMedia.seasons && newMedia.seasons[0]) {
          setEpisodesList(newMedia.seasons[0].episodes || []);
        }
      }
    } catch (err: unknown) {
      console.warn('Auto match lookup error:', err);
      setSearchError(getErrMessage(err, 'Could not auto-match metadata. You can retry or edit fields directly.'));
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (isOpen && rawPathOrName) {
      const normalized = rawPathOrName.replace(/\\/g, '/');
      const segments = normalized.split('/').filter(Boolean);

      const lastSegment = segments[segments.length - 1] || '';
      const parentFolder = segments.length > 1 ? segments[segments.length - 2] : '';

      setFileName(lastSegment);
      setFolderName(parentFolder || segments[0] || '');

      const seasonFromFolder = extractSeasonNumberFromPath(rawPathOrName);
      const epInfo = extractEpisodeInfoFromFilename(lastSegment);
      const parsedGeneral = parseTitleAndYear(lastSegment);

      const detectedType = initialMediaType || detectMediaType(rawPathOrName);
      setMediaType(detectedType);

      const resolvedSeason = epInfo.season ?? seasonFromFolder ?? 1;
      const resolvedEpisode = epInfo.episode ?? parsedGeneral.episode ?? 1;
      const resolvedYear = parsedGeneral.year || new Date().getFullYear();

      setDetectedSeason(seasonFromFolder ?? epInfo.season);
      setDetectedEpisode(epInfo.episode);
      setCustomSeasonNumber(resolvedSeason);

      let candidateTitle = parsedGeneral.title;
      if (!candidateTitle || candidateTitle === lastSegment) {
        if (parentFolder && !/^(season|staffel|saison|s\d+|specials)$/i.test(parentFolder)) {
          candidateTitle = parseTitleAndYear(parentFolder).title;
        }
      }
      const initialCandidate = candidateTitle || '';
      setCustomTitle(initialCandidate);
      setCustomYear(resolvedYear);

      setCustomOverview(`${initialCandidate || 'Media Title'} synopsis and description.`);
      setCustomTagline('Original Media Vault Edition');
      setCustomPosterUrl(buildLocalPosterDataUri(initialCandidate || 'Media Title', detectedType));

      void handleAutoLookup(initialCandidate, detectedType, resolvedSeason, resolvedEpisode, epInfo.episodeTitle, {
        year: resolvedYear,
        matchedFilename: lastSegment,
      });
    }
  }, [isOpen, rawPathOrName, initialMediaType]);

  const handleFetchSynopsisWithGemini = async () => {
    if (!customTitle.trim()) return;
    setIsFetchingSynopsisOnly(true);
    setSearchError(null);

    try {
      const res = await fetch('/api/metadata/generate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          type: mediaType,
          year: customYear,
          seasonNumber: customSeasonNumber,
        }),
      });

      if (!res.ok) {
        throw new Error(`Synopsis generation failed (HTTP ${res.status})`);
      }

      const text = await res.text();
      const json = parseSafeJson(text, 'fetch-synopsis');
      if (json && json.success && json.data) {
        const d = json.data;
        if (d.overview) setCustomOverview(d.overview);
        if (d.tagline) setCustomTagline(d.tagline);
        if (d.genres && d.genres.length > 0) setCustomGenres(d.genres.join(', '));
        if (d.rating) setCustomRating(d.rating);
      } else {
        throw new Error('Metadata service returned an empty synopsis response.');
      }
    } catch (err: unknown) {
      console.error('Failed to fetch synopsis with Gemini:', err);
      setSearchError(
        getErrMessage(err, 'Could not generate synopsis with Gemini. You can retry or type it directly.')
      );
    } finally {
      setIsFetchingSynopsisOnly(false);
    }
  };

  const handleUpdateEpisode = (
    index: number,
    field: keyof EpisodeMetadata,
    val: EpisodeMetadata[keyof EpisodeMetadata]
  ) => {
    setEpisodesList((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
  };

  const handleFetchSingleEpisodeSynopsis = async (index: number) => {
    const ep = episodesList[index];
    if (!ep) return;
    setGeneratingEpIndex(index);
    setEpisodeError(null);

    try {
      const res = await fetch('/api/metadata/generate-synopsis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: customTitle.trim(),
          type: 'series',
          year: customYear,
          seasonNumber: customSeasonNumber,
          episodeNumber: ep.episodeNumber,
          episodeTitle: ep.title,
        }),
      });

      if (!res.ok) {
        throw new Error(
          `Failed fetching synopsis for E${String(ep.episodeNumber).padStart(2, '0')} (HTTP ${res.status})`
        );
      }

      const text = await res.text();
      const json = parseSafeJson(text, 'episode-synopsis');
      if (json && json.success && json.data) {
        const newPlot = json.data.plot || json.data.overview;
        if (newPlot) handleUpdateEpisode(index, 'plot', newPlot);
        if (json.data.episodeTitle) handleUpdateEpisode(index, 'title', json.data.episodeTitle);
      }
    } catch (err: unknown) {
      console.error('Failed to fetch episode synopsis:', err);
      setEpisodeError({
        index,
        message: getErrMessage(err, `Failed generating AI synopsis for Episode ${ep.episodeNumber}.`),
      });
    } finally {
      setGeneratingEpIndex(null);
    }
  };

  const handleTriggerLookup = () => {
    if (!customTitle.trim()) return;
    const seasonFromFolder = extractSeasonNumberFromPath(rawPathOrName);
    const epInfo = extractEpisodeInfoFromFilename(fileName);
    const resolvedSeason = customSeasonNumber || seasonFromFolder || 1;
    const resolvedEpisode = epInfo.episode || detectedEpisode || 1;
    void handleAutoLookup(customTitle.trim(), mediaType, resolvedSeason, resolvedEpisode, epInfo.episodeTitle);
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    handleTriggerLookup();
  };

  const handleAddEpisode = () => {
    const nextNum = episodesList.length + 1;
    const newEp: EpisodeMetadata = {
      episodeNumber: nextNum,
      seasonNumber: customSeasonNumber,
      title: `Episode ${nextNum}`,
      plot: `Plot summary for ${customTitle || 'Series'} Season ${customSeasonNumber} Episode ${nextNum}.`,
      rating: 8.5,
    };
    setEpisodesList([...episodesList, newEp]);
    setExpandedEpisodeIndex(episodesList.length);
  };

  const handleDeleteEpisode = (index: number) => {
    setEpisodesList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSearchPictures = async () => {
    const query = pictureSearchQuery.trim() || customTitle.trim();
    if (!query) return;
    setIsSearchingPictures(true);
    setPictureSearchError(null);
    try {
      const res = await fetch('/api/media/fetch-art', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: query, type: mediaType, year: customYear }),
      });
      if (!res.ok) {
        throw new Error(`Artwork search returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as {
        posters?: string[];
        posterUrl?: string;
        fanartUrl?: string;
      };
      const list: string[] = [];
      if (Array.isArray(data.posters) && data.posters.length > 0) list.push(...data.posters);
      if (data.posterUrl && !list.includes(data.posterUrl)) list.unshift(data.posterUrl);
      if (data.fanartUrl && !list.includes(data.fanartUrl)) list.push(data.fanartUrl);

      if (list.length === 0) {
        setPictureSearchError('No matching pictures found for this query. Retry or paste a direct image URL below.');
      } else {
        setPictureResults(list);
        if (!customPosterUrl) setCustomPosterUrl(list[0]);
      }
    } catch (err: unknown) {
      console.warn('[ManualMatchModal] Picture search failed:', err);
      setPictureSearchError(
        getErrMessage(err, 'Failed to search pictures. Check connection or enter image URL directly.')
      );
    } finally {
      setIsSearchingPictures(false);
    }
  };

  const handleSaveChanges = async (): Promise<MediaMetadata | null> => {
    if (!customTitle.trim()) return null;
    setSaveStatus('Writing to Samba...');
    setSaveError(null);

    const parsedGenreArray = customGenres
      .split(',')
      .map((g) => g.trim())
      .filter(Boolean);

    const finalSeasons: SeasonMetadata[] | undefined =
      mediaType === 'series'
        ? [
            {
              seasonNumber: customSeasonNumber,
              name: `Season ${customSeasonNumber}`,
              episodeCount: episodesList.length || 1,
              episodes:
                episodesList.length > 0
                  ? episodesList
                  : [
                      {
                        episodeNumber: detectedEpisode || 1,
                        seasonNumber: customSeasonNumber,
                        title: `Episode ${detectedEpisode || 1}`,
                        plot: `Synopsis for ${customTitle} S${String(customSeasonNumber).padStart(2, '0')}E${String(detectedEpisode || 1).padStart(2, '0')}.`,
                        rating: customRating || 8.5,
                      },
                    ],
            },
          ]
        : undefined;

    const finalized: MediaMetadata = {
      ...(previewMedia || {
        id: `manual-${mediaType}-${Date.now()}`,
        type: mediaType,
        title: customTitle.trim(),
        year: customYear,
        overview:
          customOverview ||
          `${customTitle} is a ${mediaType === 'series' ? 'TV series' : 'movie'} cataloged in SambaVault.`,
        tagline: customTagline || 'Custom matched title',
        genres:
          parsedGenreArray.length > 0
            ? parsedGenreArray
            : mediaType === 'series'
            ? ['Drama', 'TV Series']
            : ['Feature Film'],
        rating: customRating || 8.5,
        posterUrl: customPosterUrl || buildLocalPosterDataUri(customTitle, mediaType),
        fanartUrl: buildLocalFanartDataUri(customTitle, mediaType),
        recommendedFolderStructure:
          mediaType === 'series'
            ? `TV Shows/${customTitle}/Season ${String(customSeasonNumber).padStart(2, '0')}/`
            : `Movies/${customTitle} (${customYear})/`,
        recommendedFilenames: [
          fileName || `${customTitle}.mkv`,
          mediaType === 'series' ? 'tvshow.nfo' : 'movie.nfo',
          'poster.jpg',
        ],
        source: 'gemini-ai',
      }),
      title: customTitle.trim(),
      type: mediaType,
      year: customYear,
      overview: customOverview || `${customTitle} synopsis and metadata.`,
      tagline: customTagline || previewMedia?.tagline,
      genres: parsedGenreArray.length > 0 ? parsedGenreArray : previewMedia?.genres || ['Drama'],
      rating: customRating || previewMedia?.rating || 8.5,
      posterUrl: customPosterUrl || previewMedia?.posterUrl,
      matchedFilename: fileName || rawPathOrName,
      seasons: finalSeasons,
    };

    try {
      onSaveMatchedMedia(finalized);
      setPreviewMedia(finalized);

      try {
        const stored: MediaMetadata[] = JSON.parse(localStorage.getItem('sambavault_media_library_v2') || '[]');
        const idx = stored.findIndex(
          (m) => m.id === finalized.id || m.title?.toLowerCase() === finalized.title?.toLowerCase()
        );
        if (idx >= 0) stored[idx] = finalized;
        else stored.unshift(finalized);
        localStorage.setItem('sambavault_media_library_v2', JSON.stringify(stored));
      } catch (e) {
        console.warn('[ManualMatchModal] Failed persisting match to localStorage:', e);
      }

      saveMediaToTauriDb(finalized).catch((e) => {
        console.warn('[ManualMatchModal] Failed persisting match to Tauri SQLite:', e);
      });

      const partialWarnings: string[] = [];

      try {
        const dbRes = await fetch('/api/db/media', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: finalized.id,
            media_type: finalized.type,
            title: finalized.title,
            original_title: finalized.title,
            synopsis: finalized.overview,
            year: finalized.year,
            rating: finalized.rating,
            poster_url: finalized.posterUrl,
            fanart_url: finalized.fanartUrl,
            genres: JSON.stringify(finalized.genres),
            cast: finalized.cast ? JSON.stringify(finalized.cast) : null,
            recommended_folder: finalized.recommendedFolderStructure,
            raw_data: finalized.source || 'manual-match',
          }),
        });
        if (!dbRes.ok) {
          partialWarnings.push(`SQLite sync returned HTTP ${dbRes.status}`);
        }
      } catch (err) {
        console.warn('[ManualMatchModal] Failed saving match metadata to database:', err);
        partialWarnings.push('SQLite sync unreachable');
      }

      const rootTag = finalized.type === 'series' ? 'tvshow' : 'movie';
      const nfoContent = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>
<${rootTag}>
  <title>${finalized.title}</title>
  <originaltitle>${finalized.title}</originaltitle>
  <year>${finalized.year}</year>
  <rating>${finalized.rating}</rating>
  <plot>${finalized.overview}</plot>
  <tagline>${finalized.tagline || ''}</tagline>
  ${finalized.genres.map((g) => `<genre>${g}</genre>`).join('\n  ')}
</${rootTag}>`;

      try {
        const artWriteRes = await fetch('/api/samba/write-artwork', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            folderPath: finalized.recommendedFolderStructure,
            posterUrl: finalized.posterUrl,
            fanartUrl: finalized.fanartUrl,
            mediaTitle: finalized.title,
            type: finalized.type,
            nfoContent,
          }),
        });
        if (!artWriteRes.ok) {
          partialWarnings.push(`Samba sidecar write returned HTTP ${artWriteRes.status}`);
        }
      } catch (err) {
        console.warn('[ManualMatchModal] Failed writing NFO sidecar file:', err);
        partialWarnings.push('Samba sidecar write unreachable');
      }

      if (partialWarnings.length > 0) {
        setSaveError(`Saved to library state, but backend sync reported: ${partialWarnings.join('; ')}.`);
      }
      setSaveStatus('Saved to Vault');
      return finalized;
    } catch (err: unknown) {
      console.error('Failed to save changes to vault/Samba:', err);
      setSaveError(getErrMessage(err, 'Failed saving metadata changes to Vault/Samba.'));
      setSaveStatus('Unsaved Changes');
      return null;
    }
  };

  const handleApplyMatch = async () => {
    const finalized = await handleSaveChanges();
    if (finalized) {
      onSaveMatchedMedia(finalized);
      onClose();
    }
  };

  return {
    folderName,
    fileName,
    detectedSeason,
    detectedEpisode,
    mediaType,
    setMediaType,
    customTitle,
    setCustomTitle,
    customYear,
    setCustomYear,
    customSeasonNumber,
    setCustomSeasonNumber,
    customOverview,
    setCustomOverview,
    customTagline,
    setCustomTagline,
    customGenres,
    setCustomGenres,
    customRating,
    setCustomRating,
    customPosterUrl,
    setCustomPosterUrl,
    pictureSearchQuery,
    setPictureSearchQuery,
    isSearchingPictures,
    pictureResults,
    pictureSearchError,
    setPictureSearchError,
    isSearching,
    isFetchingSynopsisOnly,
    generatingEpIndex,
    searchError,
    setSearchError,
    episodeError,
    setEpisodeError,
    saveError,
    setSaveError,
    previewMedia,
    episodesList,
    expandedEpisodeIndex,
    setExpandedEpisodeIndex,
    saveStatus,
    handleManualSearch,
    handleTriggerLookup,
    handleFetchSynopsisWithGemini,
    handleAddEpisode,
    handleUpdateEpisode,
    handleDeleteEpisode,
    handleFetchSingleEpisodeSynopsis,
    handleSearchPictures,
    handleSaveChanges,
    handleApplyMatch,
  };
}
