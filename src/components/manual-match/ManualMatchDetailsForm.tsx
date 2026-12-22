import React from 'react';
import {
  AlertCircle,
  FileText,
  Film,
  Folder,
  Layers,
  Music,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  Wand2,
  X,
} from 'lucide-react';
import type { EpisodeMetadata, MediaType } from '../../types';
import { ManualMatchSeriesEpisodes } from './ManualMatchSeriesEpisodes';

interface ManualMatchDetailsFormProps {
  rawPathOrName: string;
  folderName: string;
  fileName: string;
  detectedSeason?: number;
  detectedEpisode?: number;
  mediaType: MediaType;
  onChangeMediaType: (type: MediaType) => void;
  customTitle: string;
  onChangeCustomTitle: (title: string) => void;
  customYear: number;
  onChangeCustomYear: (year: number) => void;
  customSeasonNumber: number;
  onChangeCustomSeasonNumber: (season: number) => void;
  customOverview: string;
  onChangeCustomOverview: (overview: string) => void;
  customTagline: string;
  onChangeCustomTagline: (tagline: string) => void;
  customGenres: string;
  onChangeCustomGenres: (genres: string) => void;
  customRating: number;
  onChangeCustomRating: (rating: number) => void;
  episodesList: EpisodeMetadata[];
  expandedEpisodeIndex: number | null;
  onToggleExpandEpisode: (idx: number) => void;
  generatingEpIndex: number | null;
  episodeError: { index: number; message: string } | null;
  onDismissEpisodeError: () => void;
  onAddEpisode: () => void;
  onUpdateEpisode: (index: number, field: keyof EpisodeMetadata, val: EpisodeMetadata[keyof EpisodeMetadata]) => void;
  onDeleteEpisode: (index: number) => void;
  onFetchEpisodeSynopsis: (index: number) => void;
  isFetchingSynopsisOnly: boolean;
  onFetchSynopsisWithGemini: () => void;
  isSearching: boolean;
  searchError: string | null;
  onDismissSearchError: () => void;
  onTriggerLookup: () => void;
  onSubmitSearch: (e: React.FormEvent) => void;
}

export const ManualMatchDetailsForm: React.FC<ManualMatchDetailsFormProps> = ({
  rawPathOrName,
  folderName,
  fileName,
  detectedSeason,
  detectedEpisode,
  mediaType,
  onChangeMediaType,
  customTitle,
  onChangeCustomTitle,
  customYear,
  onChangeCustomYear,
  customSeasonNumber,
  onChangeCustomSeasonNumber,
  customOverview,
  onChangeCustomOverview,
  customTagline,
  onChangeCustomTagline,
  customGenres,
  onChangeCustomGenres,
  customRating,
  onChangeCustomRating,
  episodesList,
  expandedEpisodeIndex,
  onToggleExpandEpisode,
  generatingEpIndex,
  episodeError,
  onDismissEpisodeError,
  onAddEpisode,
  onUpdateEpisode,
  onDeleteEpisode,
  onFetchEpisodeSynopsis,
  isFetchingSynopsisOnly,
  onFetchSynopsisWithGemini,
  isSearching,
  searchError,
  onDismissSearchError,
  onTriggerLookup,
  onSubmitSearch,
}) => {
  return (
    <>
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

      <form onSubmit={onSubmitSearch} className="space-y-4">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
            <span>1. Media Type & Title Identifier</span>
          </label>

          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 space-x-1">
            <button
              type="button"
              onClick={() => onChangeMediaType('series')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mediaType === 'series' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>TV Series</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMediaType('movie')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                mediaType === 'movie' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Movie</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMediaType('album')}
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
                onChange={(e) => onChangeCustomTitle(e.target.value)}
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
              onChange={(e) => onChangeCustomYear(Number(e.target.value))}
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
              onClick={onFetchSynopsisWithGemini}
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
              onChange={(e) => onChangeCustomOverview(e.target.value)}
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
                onChange={(e) => onChangeCustomTagline(e.target.value)}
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
                      onClick={() => onChangeCustomGenres(customGenres.split(',').map((g) => g.trim()).filter((g) => g !== genre).join(', '))}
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
                      onChangeCustomGenres(customGenres ? `${customGenres}, ${val}` : val);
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
                onChange={(e) => onChangeCustomRating(Number(e.target.value))}
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs font-semibold"
              />
            </div>
          </div>
        </div>

        {mediaType === 'series' && (
          <ManualMatchSeriesEpisodes
            folderName={folderName}
            customSeasonNumber={customSeasonNumber}
            onChangeSeasonNumber={onChangeCustomSeasonNumber}
            episodesList={episodesList}
            expandedEpisodeIndex={expandedEpisodeIndex}
            onToggleExpandEpisode={onToggleExpandEpisode}
            generatingEpIndex={generatingEpIndex}
            episodeError={episodeError}
            onDismissEpisodeError={onDismissEpisodeError}
            onAddEpisode={onAddEpisode}
            onUpdateEpisode={onUpdateEpisode}
            onDeleteEpisode={onDeleteEpisode}
            onFetchEpisodeSynopsis={onFetchEpisodeSynopsis}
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
                onClick={onTriggerLookup}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry Lookup</span>
              </button>
              <button
                type="button"
                onClick={onDismissSearchError}
                aria-label="Dismiss lookup error"
                className="p-1 text-amber-300 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </form>
    </>
  );
};
