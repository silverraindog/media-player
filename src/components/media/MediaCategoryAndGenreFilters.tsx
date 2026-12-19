import React from 'react';
import { Check, ChevronDown, ChevronUp, Filter, Search, Sparkles, Tag, Wand2, X } from 'lucide-react';
import type { MediaType } from '../../types';
import { MOVIE_SERIES_CATEGORIES } from '../../utils/mediaCategoryHelpers';

export interface GenreChipItem {
  name: string;
  count: number;
}

export interface MediaCategoryAndGenreFiltersProps {
  activeCategory: string;
  onSelectCategory: (categoryId: string) => void;
  categoryCounts: Record<string, number>;
  isBatchCategorizing: boolean;
  batchCategorizeSuccess: string | null;
  onBatchCategorizeAll: () => void;
  isCategorizingUncategorized: boolean;
  uncategorizedCount: number;
  onCategorizeUncategorized: () => void;
  availableGenres: GenreChipItem[];
  displayedGenreChips: GenreChipItem[];
  selectedGenres: string[];
  onToggleGenre: (genre: string) => void;
  onClearAllGenres: () => void;
  genreSearchInput: string;
  onChangeGenreSearch: (value: string) => void;
  showAllGenreChips: boolean;
  onToggleShowAllGenreChips: () => void;
  getGenreIcon: (genreName: string) => string;
  selectedType: 'all' | MediaType | 'collections';
  onSelectType: (type: 'all' | MediaType | 'collections') => void;
  allCount: number;
  moviesCount: number;
  seriesCount: number;
  albumsCount: number;
  isAnyFilterActive: boolean;
  yearRange: [number, number];
  minLibraryYear: number;
  maxLibraryYear: number;
  onResetYearRange: () => void;
  searchQuery: string;
  onClearSearch: () => void;
  onResetAllFilters: () => void;
}

export const MediaCategoryAndGenreFilters: React.FC<MediaCategoryAndGenreFiltersProps> = ({
  activeCategory,
  onSelectCategory,
  categoryCounts,
  isBatchCategorizing,
  batchCategorizeSuccess,
  onBatchCategorizeAll,
  isCategorizingUncategorized,
  uncategorizedCount,
  onCategorizeUncategorized,
  availableGenres,
  displayedGenreChips,
  selectedGenres,
  onToggleGenre,
  onClearAllGenres,
  genreSearchInput,
  onChangeGenreSearch,
  showAllGenreChips,
  onToggleShowAllGenreChips,
  getGenreIcon,
  selectedType,
  onSelectType,
  allCount,
  moviesCount,
  seriesCount,
  albumsCount,
  isAnyFilterActive,
  yearRange,
  minLibraryYear,
  maxLibraryYear,
  onResetYearRange,
  searchQuery,
  onClearSearch,
  onResetAllFilters,
}) => (
  <>
    {/* Categories Bar for Movies & TV Shows */}
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-white flex items-center gap-1.5 text-sm">
            <Tag className="w-4 h-4 text-indigo-400" />
            <span>Movie &amp; Series Categories</span>
          </span>
          <span className="text-slate-400 text-xs">Filter or search web categories by name</span>
        </div>

        <div className="flex items-center gap-2">
          {batchCategorizeSuccess && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-950 border border-emerald-700/60 text-emerald-300 text-xs font-semibold animate-in fade-in">
              {batchCategorizeSuccess}
            </span>
          )}
          <button
            onClick={onBatchCategorizeAll}
            disabled={isBatchCategorizing}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-indigo-300 hover:text-white text-xs font-semibold border border-indigo-500/30 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            title="Query web metadata to auto-categorize all library items into Sci-Fi, Drama, Comedy, etc."
          >
            <Wand2 className={`w-3.5 h-3.5 text-indigo-400 ${isBatchCategorizing ? 'animate-spin' : ''}`} />
            <span>{isBatchCategorizing ? 'Categorizing Library...' : 'Auto-Categorize All'}</span>
          </button>
          <button
            onClick={onCategorizeUncategorized}
            disabled={isCategorizingUncategorized}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-cyan-300 hover:text-white text-xs font-semibold border border-cyan-500/30 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            title="Run categorizeMediaWithRetry on all uncategorized items in library"
          >
            <Sparkles className={`w-3.5 h-3.5 text-cyan-400 ${isCategorizingUncategorized ? 'animate-spin' : ''}`} />
            <span>
              {isCategorizingUncategorized
                ? 'Categorizing...'
                : `Categorize Uncategorized (${uncategorizedCount})`}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1 overflow-x-auto pb-1">
        {MOVIE_SERIES_CATEGORIES.map((category) => {
          const isActive = activeCategory === category.id;
          const count = categoryCounts[category.id] || 0;

          return (
            <button
              key={category.id}
              id={`category-pill-${category.id}`}
              onClick={() => onSelectCategory(category.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap border ${
                isActive
                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-md shadow-indigo-600/30 ring-1 ring-indigo-400'
                  : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
              }`}
            >
              <span>{category.icon}</span>
              <span>{category.name}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  isActive ? 'bg-indigo-900 text-indigo-100' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>

    {/* Dynamic Genre Filter Chips */}
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/25 text-purple-400">
            <Filter className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-white text-sm">Library Genres</h3>
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[10px] font-mono text-purple-300 border border-purple-500/30">
                {availableGenres.length} {availableGenres.length === 1 ? 'Genre' : 'Genres'}
              </span>
              {selectedGenres.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-purple-600 text-[10px] font-bold text-white font-mono shadow-sm">
                  {selectedGenres.length} Selected
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Dynamically generated from your media library — click chips to filter titles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {availableGenres.length > 6 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Find genre..."
                value={genreSearchInput}
                onChange={(e) => onChangeGenreSearch(e.target.value)}
                className="w-36 sm:w-44 pl-8 pr-6 py-1 bg-slate-950/80 border border-slate-700/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/40 transition"
              />
              {genreSearchInput && (
                <button
                  type="button"
                  onClick={() => onChangeGenreSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {selectedGenres.length > 0 && (
            <button
              type="button"
              onClick={onClearAllGenres}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-purple-950/50 hover:bg-purple-900/60 border border-purple-500/40 text-purple-300 text-xs font-semibold transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear ({selectedGenres.length})</span>
            </button>
          )}

          {availableGenres.length > 12 && !genreSearchInput && (
            <button
              type="button"
              onClick={onToggleShowAllGenreChips}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-750 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
            >
              <span>{showAllGenreChips ? 'Show Top 12' : `All (${availableGenres.length})`}</span>
              {showAllGenreChips ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          id="genre-chip-all"
          onClick={onClearAllGenres}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer border ${
            selectedGenres.length === 0
              ? 'bg-purple-600 border-purple-500 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400'
              : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
          }`}
          title="Show all media across all genres"
        >
          <span>🌟</span>
          <span>All Genres</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
              selectedGenres.length === 0 ? 'bg-purple-800 text-purple-100 font-bold' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {selectedType === 'series'
              ? seriesCount
              : selectedType === 'movie'
              ? moviesCount
              : selectedType === 'album'
              ? albumsCount
              : allCount}
          </span>
        </button>

        {displayedGenreChips.map((genre) => {
          const isSelected = selectedGenres.includes(genre.name);
          const chipId = `genre-chip-${genre.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;

          return (
            <button
              key={genre.name}
              id={chipId}
              type="button"
              onClick={() => onToggleGenre(genre.name)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer border ${
                isSelected
                  ? 'bg-purple-600 border-purple-500 text-white shadow-md shadow-purple-600/30 ring-1 ring-purple-400 font-bold'
                  : 'bg-slate-950/80 hover:bg-slate-800 text-slate-300 hover:text-white border-slate-800 hover:border-slate-700'
              }`}
              title={`${isSelected ? 'Deselect' : 'Select'} ${genre.name} (${genre.count} items)`}
            >
              <span>{getGenreIcon(genre.name)}</span>
              <span>{genre.name}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono transition ${
                  isSelected ? 'bg-purple-900 text-purple-100 font-bold' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {genre.count}
              </span>
              {isSelected && <Check className="w-3 h-3 text-white ml-0.5" />}
            </button>
          );
        })}

        {displayedGenreChips.length === 0 && genreSearchInput && (
          <div className="py-2 text-xs text-slate-500 italic">
            No genres found matching &ldquo;{genreSearchInput}&rdquo;
          </div>
        )}
      </div>
    </div>

    {/* Active Filter Badges Bar */}
    {isAnyFilterActive && (
      <div className="bg-slate-900/60 border border-slate-800/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400 text-[11px] font-medium">Active Filters:</span>
          {selectedType !== 'all' && (
            <span
              className={`px-2 py-0.5 rounded-md border text-[11px] flex items-center gap-1 ${
                selectedType === 'series'
                  ? 'bg-purple-950 border-purple-700/60 text-purple-300'
                  : selectedType === 'movie'
                  ? 'bg-cyan-950 border-cyan-700/60 text-cyan-300'
                  : selectedType === 'collections'
                  ? 'bg-amber-950 border-amber-700/60 text-amber-300'
                  : 'bg-emerald-950 border-emerald-700/60 text-emerald-300'
              }`}
            >
              <span>
                Type:{' '}
                {selectedType === 'series'
                  ? 'TV Series'
                  : selectedType === 'movie'
                  ? 'Movies'
                  : selectedType === 'collections'
                  ? 'Collections'
                  : 'Music Albums'}
              </span>
              <button
                onClick={() => onSelectType('all')}
                className="hover:text-white ml-0.5 cursor-pointer"
                title="Clear type filter"
              >
                ×
              </button>
            </span>
          )}
          {activeCategory !== 'all' && (
            <span className="px-2 py-0.5 rounded-md bg-indigo-950 border border-indigo-700/60 text-indigo-300 text-[11px] flex items-center gap-1">
              <span>Category: {MOVIE_SERIES_CATEGORIES.find((c) => c.id === activeCategory)?.name}</span>
              <button onClick={() => onSelectCategory('all')} className="hover:text-white ml-0.5 cursor-pointer">
                ×
              </button>
            </span>
          )}
          {selectedGenres.map((genre) => (
            <span
              key={genre}
              className="px-2 py-0.5 rounded-md bg-purple-950 border border-purple-700/60 text-purple-300 text-[11px] flex items-center gap-1"
            >
              <span>Genre: {genre}</span>
              <button onClick={() => onToggleGenre(genre)} className="hover:text-white ml-0.5 cursor-pointer">
                ×
              </button>
            </span>
          ))}
          {(yearRange[0] > minLibraryYear || yearRange[1] < maxLibraryYear) && (
            <span className="px-2 py-0.5 rounded-md bg-cyan-950 border border-cyan-700/60 text-cyan-300 text-[11px] flex items-center gap-1">
              <span>
                Years: {yearRange[0]}–{yearRange[1]}
              </span>
              <button onClick={onResetYearRange} className="hover:text-white ml-0.5 cursor-pointer">
                ×
              </button>
            </span>
          )}
          {searchQuery.trim() && (
            <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-200 text-[11px] flex items-center gap-1">
              <span>Query: &ldquo;{searchQuery}&rdquo;</span>
              <button onClick={onClearSearch} className="hover:text-white ml-0.5 cursor-pointer">
                ×
              </button>
            </span>
          )}
        </div>

        <button
          id="btn-reset-media-filters"
          onClick={onResetAllFilters}
          className="text-[11px] text-rose-400 hover:text-rose-300 font-medium underline cursor-pointer"
        >
          Reset All Filters
        </button>
      </div>
    )}
  </>
);
