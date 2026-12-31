import React from 'react';
import { ArrowUpDown, Info, Sparkles, Star, Tag, Target } from 'lucide-react';
import type { GenreAffinityScore, MediaSortOption, MediaType } from '../../types';
import { MOVIE_SERIES_CATEGORIES } from '../../utils/mediaCategoryHelpers';

export interface MediaResultsHeaderBarProps {
  totalCount: number;
  activeCategory: string;
  selectedType: 'all' | MediaType | 'collections';
  searchQuery: string;
  onClearSearch: () => void;
  sortBy: MediaSortOption;
  onChangeSort: (sort: MediaSortOption) => void;
  minRating?: number;
  onChangeMinRating?: (rating: number) => void;
  availablePersonalTags?: Array<{ tag: string; count: number }>;
  selectedPersonalTag?: string;
  onChangePersonalTag?: (tag: string) => void;
  minPersonalRating?: number;
  onChangeMinPersonalRating?: (rating: number) => void;
  isIndexedQuerying?: boolean;
  topAffinityGenres: GenreAffinityScore[];
  totalWatchEventsCount: number;
  onOpenAffinityBreakdown: () => void;
}

export const MediaResultsHeaderBar: React.FC<MediaResultsHeaderBarProps> = ({
  totalCount,
  activeCategory,
  selectedType,
  searchQuery,
  onClearSearch,
  sortBy,
  onChangeSort,
  minRating = 0,
  onChangeMinRating,
  availablePersonalTags = [],
  selectedPersonalTag = 'all',
  onChangePersonalTag,
  minPersonalRating = 0,
  onChangeMinPersonalRating,
  isIndexedQuerying = false,
  topAffinityGenres,
  totalWatchEventsCount,
  onOpenAffinityBreakdown,
}) => (
  <>
    {/* Results Header Status & Sort Controls */}
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400 px-1 bg-slate-900/40 p-2.5 rounded-xl border border-slate-800/80">
      <div className="flex items-center gap-2 flex-wrap">
        <div>
          Showing <span className="text-white font-bold">{totalCount}</span> media item
          {totalCount === 1 ? '' : 's'} in{' '}
          <span className="text-indigo-400 font-semibold capitalize">
            {activeCategory !== 'all'
              ? MOVIE_SERIES_CATEGORIES.find((c) => c.id === activeCategory)?.name
              : selectedType === 'all'
              ? 'All Media'
              : selectedType === 'series'
              ? 'TV Series'
              : selectedType === 'movie'
              ? 'Movies'
              : selectedType === 'collections'
              ? 'Collections'
              : 'Music Albums'}
          </span>
        </div>
        {searchQuery && (
          <button
            onClick={onClearSearch}
            className="text-slate-400 hover:text-slate-200 underline text-[11px] cursor-pointer"
          >
            Clear Search
          </button>
        )}
      </div>

      {/* Sort Controls */}
      <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
        <button
          id="btn-toggle-genre-affinity"
          onClick={() => onChangeSort(sortBy === 'affinity' ? 'rating-desc' : 'affinity')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
            sortBy === 'affinity'
              ? 'bg-gradient-to-r from-emerald-900/80 to-teal-900/80 border-emerald-500/60 text-emerald-200 shadow-md shadow-emerald-950/40 ring-1 ring-emerald-500/40'
              : 'bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border-slate-700'
          }`}
          title="Sort by user's most-watched genres from watch history"
        >
          <Sparkles className={`w-3.5 h-3.5 ${sortBy === 'affinity' ? 'text-emerald-400 animate-pulse' : 'text-slate-400'}`} />
          <span>Genre Affinity</span>
          {topAffinityGenres.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-950 text-emerald-300 text-[10px] font-mono border border-emerald-700/50">
              {topAffinityGenres.length}
            </span>
          )}
        </button>

        {onChangeMinRating && (
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300">
            <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <label htmlFor="media-min-rating-select" className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
              Rating:
            </label>
            <select
              id="media-min-rating-select"
              value={minRating}
              onChange={(e) => onChangeMinRating(parseFloat(e.target.value) || 0)}
              className="bg-transparent text-xs text-slate-200 focus:outline-hidden cursor-pointer font-medium"
            >
              <option value="0" className="bg-slate-900 text-slate-200">Any Rating</option>
              <option value="6" className="bg-slate-900 text-slate-200">6.0+</option>
              <option value="7" className="bg-slate-900 text-slate-200">7.0+</option>
              <option value="8" className="bg-slate-900 text-slate-200">8.0+</option>
              <option value="9" className="bg-slate-900 text-slate-200">9.0+</option>
            </select>
          </div>
        )}

        {onChangeMinPersonalRating && (
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300">
            <Star className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <select
              id="media-min-personal-rating-select"
              aria-label="Filter by personal rating"
              value={minPersonalRating}
              onChange={(e) => onChangeMinPersonalRating(parseInt(e.target.value, 10) || 0)}
              className="bg-transparent text-xs text-slate-200 focus:outline-hidden cursor-pointer font-medium"
            >
              <option value="0" className="bg-slate-900 text-slate-200">My Score: Any</option>
              <option value="1" className="bg-slate-900 text-slate-200">My Rated (1+)</option>
              <option value="7" className="bg-slate-900 text-slate-200">My Score 7+</option>
              <option value="8" className="bg-slate-900 text-slate-200">My Score 8+</option>
              <option value="9" className="bg-slate-900 text-slate-200">My Score 9+</option>
            </select>
          </div>
        )}

        {onChangePersonalTag && (availablePersonalTags.length > 0 || selectedPersonalTag !== 'all') && (
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300">
            <Tag className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <select
              id="media-personal-tag-select"
              aria-label="Filter by personal tag"
              value={selectedPersonalTag}
              onChange={(e) => onChangePersonalTag(e.target.value)}
              className="bg-transparent text-xs text-slate-200 focus:outline-hidden cursor-pointer font-medium max-w-[140px]"
            >
              <option value="all" className="bg-slate-900 text-slate-200">All My Tags</option>
              {availablePersonalTags.map((t) => (
                <option key={t.tag} value={t.tag} className="bg-slate-900 text-slate-200">
                  #{t.tag} ({t.count})
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300">
          <ArrowUpDown className={`w-3.5 h-3.5 shrink-0 ${isIndexedQuerying ? 'text-emerald-400 animate-pulse' : 'text-indigo-400'}`} />
          <label htmlFor="media-sort-select" className="text-[11px] text-slate-400 shrink-0 hidden sm:inline">
            Sort:
          </label>
          <select
            id="media-sort-select"
            value={sortBy}
            onChange={(e) => onChangeSort(e.target.value as MediaSortOption)}
            className="bg-transparent text-xs text-slate-200 focus:outline-hidden cursor-pointer font-medium"
          >
            <option value="affinity" className="bg-slate-900 text-emerald-300">
              🎯 Genre Affinity (Watch History)
            </option>
            <option value="rating-desc" className="bg-slate-900 text-slate-200">
              ⭐ Highest Rating
            </option>
            <option value="year-desc" className="bg-slate-900 text-slate-200">
              📅 Newest Releases
            </option>
            <option value="year-asc" className="bg-slate-900 text-slate-200">
              📅 Oldest Releases
            </option>
            <option value="title-asc" className="bg-slate-900 text-slate-200">
              🔤 Title (A → Z)
            </option>
            <option value="title-desc" className="bg-slate-900 text-slate-200">
              🔤 Title (Z → A)
            </option>
            <option value="recently-added" className="bg-slate-900 text-slate-200">
              ⚡ Recently Added / Imported
            </option>
          </select>
        </div>
      </div>
    </div>

    {/* Genre Affinity Active Profile Banner */}
    {sortBy === 'affinity' && (
      <div className="bg-gradient-to-r from-emerald-950/70 via-slate-900 to-teal-950/70 border border-emerald-500/40 rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg shadow-emerald-950/20">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-900/60 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0 shadow-inner">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <span>Genre Affinity Sort Active</span>
                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Personalized
                </span>
              </h4>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {topAffinityGenres.length > 0 ? (
                <span>
                  Prioritizing your top watched genres:{' '}
                  <strong className="text-emerald-300">
                    {topAffinityGenres
                      .slice(0, 3)
                      .map((g) => `${g.genre} (${g.watchCount} watch${g.watchCount > 1 ? 'es' : ''})`)
                      .join(', ')}
                  </strong>
                </span>
              ) : (
                <span className="text-slate-400">
                  No watch history recorded yet. As you stream and finish items, your top genres will automatically boost here.
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-center shrink-0">
          {topAffinityGenres.length > 0 && (
            <button
              id="btn-open-affinity-breakdown"
              onClick={onOpenAffinityBreakdown}
              className="px-3 py-1.5 rounded-xl bg-emerald-900/40 hover:bg-emerald-800/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <Info className="w-3.5 h-3.5 text-emerald-400" />
              <span>Affinity Weights ({totalWatchEventsCount} events)</span>
            </button>
          )}
        </div>
      </div>
    )}
  </>
);
