import React, { useState, useEffect } from 'react';
import { buildLocalPosterDataUri, buildLocalFanartDataUri } from '../utils/artworkFallback';
import {
  X,
  Search,
  Tv,
  Film,
  Music,
  Sparkles,
  Check,
  AlertCircle,
  Folder,
  FileText,
  Layers,
  Database,
  Wand2,
  RefreshCw,
} from 'lucide-react';
import {
  MediaMetadata,
  MediaType,
  EpisodeMetadata,
  SeasonMetadata,
} from '../types';
import { resolveMediaWithFallback } from '../utils/clientMediaResolver';
import {
  extractSeasonNumberFromPath,
  extractEpisodeInfoFromFilename,
  parseTitleAndYear,
  detectMediaType,
} from '../utils/mediaExtractor';
import { CURATED_MEDIA_DATABASE } from '../data/curatedMedia';
import { saveMediaToTauriDb } from '../utils/tauriBridge';
import { ManualMatchSeriesEpisodes } from './manual-match/ManualMatchSeriesEpisodes';
import { ManualMatchArtworkSection } from './manual-match/ManualMatchArtworkSection';
import { ManualMatchPreviewCard } from './manual-match/ManualMatchPreviewCard';

export interface ManualMatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  rawPathOrName?: string;
  onSaveMatchedMedia: (media: MediaMetadata) => void;
  initialMediaType?: MediaType;
}

export const ManualMatchModal: React.FC<ManualMatchModalProps> = ({
  isOpen,
  onClose,
  rawPathOrName = '',
  onSaveMatchedMedia,
  initialMediaType,
}) => {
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
      setCustomYear(parsedGeneral.year || new Date().getFullYear());

      setCustomOverview(`${initialCandidate || 'Media Title'} synopsis and description.`);
      setCustomTagline('Original Media Vault Edition');
      setCustomPosterUrl(buildLocalPosterDataUri(initialCandidate || 'Media Title', detectedType));

      void handleAutoLookup(initialCandidate, detectedType, resolvedSeason, resolvedEpisode, epInfo.episodeTitle);
    }
  }, [isOpen, rawPathOrName, initialMediaType]);

  const parseSafeJson = (text: string, context: string): any => {
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch (err) {
      console.warn(`[ManualMatchModal] Failed parsing JSON in ${context}:`, err);
      return null;
    }
  };

  const handleAutoLookup = async (
    titleQuery: string,
    type: MediaType,
    seasonNum: number = 1,
    episodeNum: number = 1,
    epTitleGuess?: string
  ) => {
    if (!titleQuery.trim()) return;
    setIsSearching(true);
    setSearchError(null);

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
          year: customYear,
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
          let poster = d.posterUrl && !d.posterUrl.includes('unsplash.com') ? d.posterUrl : '';
          let fanart = d.fanartUrl && !d.fanartUrl.includes('unsplash.com') ? d.fanartUrl : '';

          if (!poster) {
            try {
              const artRes = await fetch('/api/media/fetch-art', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ title: d.title || titleQuery, type, year: d.year || customYear }),
              });
              if (artRes.ok) {
                const artData = await artRes.json();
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
            year: d.year || customYear,
            overview: overviewText,
            tagline: taglineText,
            genres: genreList,
            rating: ratingNum,
            posterUrl: poster,
            fanartUrl: fanart,
            recommendedFolderStructure:
              type === 'series'
                ? `TV Shows/${titleQuery}/Season ${String(seasonNum).padStart(2, '0')}/`
                : `Movies/${titleQuery} (${customYear})/`,
            recommendedFilenames: [
              fileName || `${titleQuery}.${type === 'album' ? 'mp3' : 'mkv'}`,
              type === 'series' ? 'tvshow.nfo' : 'movie.nfo',
              'poster.jpg',
            ],
            matchedFilename: fileName,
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

      const resolved = await resolveMediaWithFallback(titleQuery, type, customYear);
      if (resolved) {
        setCustomOverview(resolved.overview);
        setCustomTagline(resolved.tagline || '');
        setCustomGenres(resolved.genres.join(', '));
        setCustomRating(resolved.rating || 8.5);
        setCustomPosterUrl(resolved.posterUrl);

        const newMedia: MediaMetadata = {
          ...resolved,
          id: `matched-${type}-${Date.now()}`,
          matchedFilename: fileName,
        };

        setPreviewMedia(newMedia);
        if (newMedia.seasons && newMedia.seasons[0]) {
          setEpisodesList(newMedia.seasons[0].episodes || []);
        }
      }
    } catch (err: any) {
      console.warn('Auto match lookup error:', err);
      setSearchError(err?.message || 'Could not auto-match metadata. You can retry or edit fields directly.');
    } finally {
      setIsSearching(false);
    }
  };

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
    } catch (err: any) {
      console.error('Failed to fetch synopsis with Gemini:', err);
      setSearchError(err?.message || 'Could not generate synopsis with Gemini. You can retry or type it directly.');
    } finally {
      setIsFetchingSynopsisOnly(false);
    }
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
        throw new Error(`Failed fetching synopsis for E${String(ep.episodeNumber).padStart(2, '0')} (HTTP ${res.status})`);
      }

      const text = await res.text();
      const json = parseSafeJson(text, 'episode-synopsis');
      if (json && json.success && json.data) {
        const newPlot = json.data.plot || json.data.overview;
        if (newPlot) handleUpdateEpisode(index, 'plot', newPlot);
        if (json.data.episodeTitle) handleUpdateEpisode(index, 'title', json.data.episodeTitle);
      }
    } catch (err: any) {
      console.error('Failed to fetch episode synopsis:', err);
      setEpisodeError({
        index,
        message: err?.message || `Failed generating AI synopsis for Episode ${ep.episodeNumber}.`,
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

  const handleUpdateEpisode = (index: number, field: keyof EpisodeMetadata, val: any) => {
    setEpisodesList((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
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
      const data = await res.json();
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
    } catch (err: any) {
      console.warn('[ManualMatchModal] Picture search failed:', err);
      setPictureSearchError(err?.message || 'Failed to search pictures. Check connection or enter image URL directly.');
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
        overview: customOverview || `${customTitle} is a ${mediaType === 'series' ? 'TV series' : 'movie'} cataloged in SambaVault.`,
        tagline: customTagline || 'Custom matched title',
        genres: parsedGenreArray.length > 0 ? parsedGenreArray : (mediaType === 'series' ? ['Drama', 'TV Series'] : ['Feature Film']),
        rating: customRating || 8.5,
        posterUrl: customPosterUrl || buildLocalPosterDataUri(customTitle, mediaType),
        fanartUrl: buildLocalFanartDataUri(customTitle, mediaType),
        recommendedFolderStructure:
          mediaType === 'series'
            ? `TV Shows/${customTitle}/Season ${String(customSeasonNumber).padStart(2, '0')}/`
            : `Movies/${customTitle} (${customYear})/`,
        recommendedFilenames: [fileName || `${customTitle}.mkv`, mediaType === 'series' ? 'tvshow.nfo' : 'movie.nfo', 'poster.jpg'],
        source: 'gemini-ai',
      }),
      title: customTitle.trim(),
      type: mediaType,
      year: customYear,
      overview: customOverview || `${customTitle} synopsis and metadata.`,
      tagline: customTagline || previewMedia?.tagline,
      genres: parsedGenreArray.length > 0 ? parsedGenreArray : (previewMedia?.genres || ['Drama']),
      rating: customRating || previewMedia?.rating || 8.5,
      posterUrl: customPosterUrl || previewMedia?.posterUrl,
      matchedFilename: fileName || rawPathOrName,
      seasons: finalSeasons,
    };

    try {
      onSaveMatchedMedia(finalized);
      setPreviewMedia(finalized);

      try {
        const stored = JSON.parse(localStorage.getItem('sambavault_media_library_v2') || '[]');
        const idx = stored.findIndex((m: any) => m.id === finalized.id || m.title?.toLowerCase() === finalized.title?.toLowerCase());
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
    } catch (err: any) {
      console.error('Failed to save changes to vault/Samba:', err);
      setSaveError(err?.message || 'Failed saving metadata changes to Vault/Samba.');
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="p-5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Manual Media Matcher & Synopsis Resolver</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-normal">
                  Folder & File Hierarchy
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Match unknown folder names, parse Season / Episode numbers, and generate or manually supply synopses
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold border ${
              saveStatus === 'Saved to Vault'
                ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/60'
                : saveStatus === 'Writing to Samba...'
                ? 'bg-indigo-950/80 text-indigo-300 border-indigo-800/60 animate-pulse'
                : 'bg-amber-950/80 text-amber-300 border-amber-800/60'
            }`}>
              {saveStatus}
            </span>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* Detected Raw Information Box */}
          <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-amber-400" />
              <span>Discovered Path Inspection</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">Folder Name:</span>
                <span className="text-slate-200 truncate block">{folderName || '(Root Directory)'}</span>
              </div>
              <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                <span className="text-slate-500 block text-[10px]">File Name:</span>
                <span className="text-slate-200 truncate block">{fileName || rawPathOrName}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
              {detectedSeason !== undefined && (
                <span className="px-2 py-0.5 rounded-md bg-purple-950/80 text-purple-300 border border-purple-800/60 font-semibold flex items-center gap-1">
                  <Layers className="w-3 h-3" />
                  <span>Detected Season: {detectedSeason === 0 ? 'Specials (Season 0)' : `Season ${detectedSeason}`}</span>
                </span>
              )}
              {detectedEpisode !== undefined && (
                <span className="px-2 py-0.5 rounded-md bg-cyan-950/80 text-cyan-300 border border-cyan-800/60 font-semibold flex items-center gap-1">
                  <FileText className="w-3 h-3" />
                  <span>Detected Episode: E{String(detectedEpisode).padStart(2, '0')}</span>
                </span>
              )}
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleManualSearch} className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                <span>1. Media Type & Title Identifier</span>
              </label>

              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 space-x-1">
                <button
                  type="button"
                  onClick={() => setMediaType('series')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    mediaType === 'series' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>TV Series</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaType('movie')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    mediaType === 'movie' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Movie</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMediaType('album')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    mediaType === 'album' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Music / Audio</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-8">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  {mediaType === 'series' ? 'TV Series Name:' : mediaType === 'movie' ? 'Movie Title:' : 'Album / Artist Title:'}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={
                      mediaType === 'series'
                        ? 'e.g. Breaking Bad, Severance, Game of Thrones...'
                        : 'e.g. Interstellar, Oppenheimer, Dune...'
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-sm font-medium"
                  />
                  <Search className="absolute right-3.5 top-3 w-4 h-4 text-slate-500 pointer-events-none" />
                </div>
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Release Year:
                </label>
                <input
                  type="number"
                  value={customYear}
                  onChange={(e) => setCustomYear(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 text-sm font-medium"
                />
              </div>
            </div>

            {/* Synopsis & Metadata Editing Field */}
            <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" />
                  <span>2. Movie / TV Show Synopsis & Overview</span>
                </span>

                <button
                  type="button"
                  disabled={isFetchingSynopsisOnly || !customTitle.trim()}
                  onClick={handleFetchSynopsisWithGemini}
                  className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 border border-indigo-500/30 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50"
                  title="Fetch synopsis and storyline using Gemini API"
                >
                  <Wand2 className={`w-3.5 h-3.5 ${isFetchingSynopsisOnly ? 'animate-spin' : ''}`} />
                  <span>{isFetchingSynopsisOnly ? 'Fetching with Gemini...' : 'Fetch AI Synopsis with Gemini'}</span>
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] text-slate-400 block">
                  Synopsis / Overview (Edit or supply your own if missing/incorrect):
                </label>
                <textarea
                  rows={3}
                  value={customOverview}
                  onChange={(e) => setCustomOverview(e.target.value)}
                  placeholder="Enter or paste the plot summary / synopsis for this title..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white text-xs leading-relaxed focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Tagline:</label>
                  <input
                    type="text"
                    value={customTagline}
                    onChange={(e) => setCustomTagline(e.target.value)}
                    placeholder="e.g. In space no one can hear you scream"
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Genres / Categories:</label>
                  <div className="flex flex-wrap gap-1 mb-2">
                    {customGenres.split(',').map((g) => g.trim()).filter(Boolean).map((genre) => (
                      <span key={genre} className="px-2 py-0.5 rounded-full bg-indigo-900 text-indigo-200 text-[10px] flex items-center gap-1">
                        {genre}
                        <button
                          type="button"
                          onClick={() => setCustomGenres(customGenres.split(',').map((g) => g.trim()).filter((g) => g !== genre).join(', '))}
                          className="hover:text-white cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="Type new genre & press enter..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = e.currentTarget.value.trim();
                        if (val && !customGenres.includes(val)) {
                          setCustomGenres(customGenres ? `${customGenres}, ${val}` : val);
                          e.currentTarget.value = '';
                        }
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 block mb-1">Rating (out of 10):</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={customRating}
                    onChange={(e) => setCustomRating(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs font-semibold"
                  />
                </div>
              </div>
            </div>

            {mediaType === 'series' && (
              <ManualMatchSeriesEpisodes
                folderName={folderName}
                customSeasonNumber={customSeasonNumber}
                onChangeSeasonNumber={setCustomSeasonNumber}
                episodesList={episodesList}
                expandedEpisodeIndex={expandedEpisodeIndex}
                onToggleExpandEpisode={(idx) => setExpandedEpisodeIndex(expandedEpisodeIndex === idx ? null : idx)}
                generatingEpIndex={generatingEpIndex}
                episodeError={episodeError}
                onDismissEpisodeError={() => setEpisodeError(null)}
                onAddEpisode={handleAddEpisode}
                onUpdateEpisode={handleUpdateEpisode}
                onDeleteEpisode={handleDeleteEpisode}
                onFetchEpisodeSynopsis={handleFetchSingleEpisodeSynopsis}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                disabled={isSearching || !customTitle.trim()}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition cursor-pointer"
              >
                <Sparkles className={`w-4 h-4 ${isSearching ? 'animate-spin' : ''}`} />
                <span>{isSearching ? 'Fetching Full Metadata Package...' : 'Search & Fetch Full AI Package'}</span>
              </button>
            </div>

            {searchError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-amber-950/50 border border-amber-800/60 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{searchError}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isSearching || !customTitle.trim()}
                    onClick={handleTriggerLookup}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry Lookup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchError(null)}
                    aria-label="Dismiss lookup error"
                    className="p-1 text-amber-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </form>

          <ManualMatchArtworkSection
            customTitle={customTitle}
            pictureSearchQuery={pictureSearchQuery}
            onChangePictureSearchQuery={setPictureSearchQuery}
            isSearchingPictures={isSearchingPictures}
            onSearchPictures={handleSearchPictures}
            pictureSearchError={pictureSearchError}
            onDismissPictureError={() => setPictureSearchError(null)}
            pictureResults={pictureResults}
            customPosterUrl={customPosterUrl}
            onChangeCustomPosterUrl={setCustomPosterUrl}
          />

          {previewMedia && (
            <ManualMatchPreviewCard
              previewMedia={previewMedia}
              mediaType={mediaType}
              customYear={customYear}
              customTitle={customTitle}
              customTagline={customTagline}
              customOverview={customOverview}
              customGenres={customGenres}
              customPosterUrl={customPosterUrl}
            />
          )}

          {saveError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-950/50 border border-rose-800/70 text-rose-200 text-xs flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{saveError}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveChanges}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Sync</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSaveError(null)}
                  aria-label="Dismiss save error"
                  className="p-1 text-rose-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs font-semibold transition cursor-pointer"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveChanges}
              disabled={!customTitle.trim()}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-indigo-600/30 transition cursor-pointer"
            >
              <Database className="w-4 h-4" />
              <span>Save Changes</span>
            </button>
            <button
              type="button"
              onClick={handleApplyMatch}
              disabled={!customTitle.trim()}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save & Apply Synopsis to Library</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
