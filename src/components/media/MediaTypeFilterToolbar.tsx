import React from 'react';
import {
  Layers,
  Tv,
  Film,
  Music,
  Filter,
  ChevronDown,
  Search,
  Loader2,
  X,
  Globe,
} from 'lucide-react';
import { MediaType } from '../../types';

interface MediaTypeFilterToolbarProps {
  selectedType: 'all' | MediaType | 'collections';
  onSelectType: (type: 'all' | MediaType | 'collections') => void;
  activeCollectionTab: 'all' | 'collections' | 'movie' | 'series' | 'album';
  onSelectCollectionTab: (tab: 'all' | 'collections' | 'movie' | 'series' | 'album') => void;
  allCount: number;
  seriesCount: number;
  moviesCount: number;
  albumsCount: number;
  collectionsCount: number;
  typeDropdownRef: React.RefObject<HTMLDivElement | null>;
  isTypeDropdownOpen: boolean;
  onToggleTypeDropdown: () => void;
  onCloseTypeDropdown: () => void;
  rawSearchInput: string;
  onChangeSearchInput: (value: string) => void;
  isDebouncing: boolean;
  isLoading: boolean;
  onSearchSubmit: (e: React.FormEvent) => void;
}

export const MediaTypeFilterToolbar: React.FC<MediaTypeFilterToolbarProps> = ({
  selectedType,
  onSelectType,
  activeCollectionTab,
  onSelectCollectionTab,
  allCount,
  seriesCount,
  moviesCount,
  albumsCount,
  collectionsCount,
  typeDropdownRef,
  isTypeDropdownOpen,
  onToggleTypeDropdown,
  onCloseTypeDropdown,
  rawSearchInput,
  onChangeSearchInput,
  isDebouncing,
  isLoading,
  onSearchSubmit,
}) => {
  return (
    <div className="flex flex-col xl:flex-row gap-4 items-stretch xl:items-center justify-between">
      {/* Type Tabs with live counts (Desktop view) */}
      <div className="hidden sm:flex bg-slate-900 p-1.5 rounded-2xl border border-slate-800 text-xs sm:text-sm overflow-x-auto shrink-0">
        <button
          id="search-filter-all"
          onClick={() => onSelectType('all')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
            selectedType === 'all'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>All Media</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              selectedType === 'all' ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {allCount}
          </span>
        </button>

        <button
          id="search-filter-series"
          onClick={() => onSelectType('series')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
            selectedType === 'series'
              ? 'bg-purple-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Tv className="w-4 h-4" />
          <span>TV Series</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              selectedType === 'series'
                ? 'bg-purple-800 text-purple-100'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {seriesCount}
          </span>
        </button>

        <button
          id="search-filter-movie"
          onClick={() => onSelectType('movie')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
            selectedType === 'movie'
              ? 'bg-cyan-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Film className="w-4 h-4" />
          <span>Movies</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              selectedType === 'movie' ? 'bg-cyan-800 text-cyan-100' : 'bg-slate-800 text-slate-400'
            }`}
          >
            {moviesCount}
          </span>
        </button>

        <button
          id="search-filter-album"
          onClick={() => onSelectType('album')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
            selectedType === 'album'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Music className="w-4 h-4" />
          <span>Music Albums</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              selectedType === 'album'
                ? 'bg-emerald-800 text-emerald-100'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {albumsCount}
          </span>
        </button>

        <button
          id="search-filter-collections"
          onClick={() => {
            onSelectType('collections');
            onSelectCollectionTab('collections');
          }}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-semibold transition cursor-pointer whitespace-nowrap ${
            selectedType === 'collections' || activeCollectionTab === 'collections'
              ? 'bg-amber-600 text-white shadow-md'
              : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Collections</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
              selectedType === 'collections' || activeCollectionTab === 'collections'
                ? 'bg-amber-800 text-amber-100'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {collectionsCount}
          </span>
        </button>
      </div>

      {/* Action Controls & Search Input Row */}
      <div className="flex flex-1 items-center gap-3 flex-wrap lg:flex-nowrap justify-end">
        {/* Dropdown Filter for MediaType */}
        <div ref={typeDropdownRef} className="relative shrink-0">
          <button
            id="dropdown-mediatype-trigger"
            type="button"
            onClick={onToggleTypeDropdown}
            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition cursor-pointer shadow-sm ${
              selectedType !== 'all'
                ? selectedType === 'series'
                  ? 'bg-purple-950/70 border-purple-500/50 text-purple-200 ring-1 ring-purple-500/30'
                  : selectedType === 'movie'
                  ? 'bg-cyan-950/70 border-cyan-500/50 text-cyan-200 ring-1 ring-cyan-500/30'
                  : selectedType === 'collections'
                  ? 'bg-amber-950/70 border-amber-500/50 text-amber-200 ring-1 ring-amber-500/30'
                  : 'bg-emerald-950/70 border-emerald-500/50 text-emerald-200 ring-1 ring-emerald-500/30'
                : 'bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-200 hover:text-white'
            }`}
          >
            <div className="flex items-center gap-2">
              {selectedType === 'series' ? (
                <Tv className="w-4 h-4 text-purple-400" />
              ) : selectedType === 'movie' ? (
                <Film className="w-4 h-4 text-cyan-400" />
              ) : selectedType === 'album' ? (
                <Music className="w-4 h-4 text-emerald-400" />
              ) : selectedType === 'collections' ? (
                <Layers className="w-4 h-4 text-amber-400" />
              ) : (
                <Filter className="w-4 h-4 text-indigo-400" />
              )}
              <span>
                {selectedType === 'series'
                  ? 'Series'
                  : selectedType === 'movie'
                  ? 'Movies'
                  : selectedType === 'album'
                  ? 'Albums'
                  : selectedType === 'collections'
                  ? 'Collections'
                  : 'All Media Types'}
              </span>
              <span className="px-1.5 py-0.2 rounded-full bg-slate-800 text-[10px] font-mono text-slate-300 font-bold border border-slate-700">
                {selectedType === 'series'
                  ? seriesCount
                  : selectedType === 'movie'
                  ? moviesCount
                  : selectedType === 'album'
                  ? albumsCount
                  : selectedType === 'collections'
                  ? collectionsCount
                  : allCount}
              </span>
            </div>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                isTypeDropdownOpen ? 'rotate-180 text-indigo-400' : ''
              }`}
            />
          </button>

          {isTypeDropdownOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-slate-900 border border-slate-700/80 rounded-xl p-1.5 shadow-2xl z-50 space-y-1">
              <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                Filter Library by Type
              </div>
              <button
                id="dropdown-filter-all"
                type="button"
                onClick={() => {
                  onSelectType('all');
                  onCloseTypeDropdown();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedType === 'all'
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-indigo-300" />
                  <span>All Media Types</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-slate-200">
                  {allCount}
                </span>
              </button>

              <button
                id="dropdown-filter-series"
                type="button"
                onClick={() => {
                  onSelectType('series');
                  onCloseTypeDropdown();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedType === 'series'
                    ? 'bg-purple-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Tv className="w-4 h-4 text-purple-300" />
                  <span>TV Series</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-purple-200">
                  {seriesCount}
                </span>
              </button>

              <button
                id="dropdown-filter-movie"
                type="button"
                onClick={() => {
                  onSelectType('movie');
                  onCloseTypeDropdown();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedType === 'movie'
                    ? 'bg-cyan-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Film className="w-4 h-4 text-cyan-300" />
                  <span>Movies</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-cyan-200">
                  {moviesCount}
                </span>
              </button>

              <button
                id="dropdown-filter-album"
                type="button"
                onClick={() => {
                  onSelectType('album');
                  onCloseTypeDropdown();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedType === 'album'
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Music className="w-4 h-4 text-emerald-300" />
                  <span>Music Albums</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-emerald-200">
                  {albumsCount}
                </span>
              </button>

              <button
                id="dropdown-filter-collections"
                type="button"
                onClick={() => {
                  onSelectType('collections');
                  onSelectCollectionTab('collections');
                  onCloseTypeDropdown();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedType === 'collections'
                    ? 'bg-amber-600 text-white font-semibold'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-amber-300" />
                  <span>Collections & Universes</span>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/30 text-amber-200 tabular-nums">
                  {collectionsCount}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Search Bar with Debounce indicator & Clear Action */}
        <form onSubmit={onSearchSubmit} className="flex-1 max-w-xl flex gap-2 w-full">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              id="media-search-input"
              type="text"
              value={rawSearchInput}
              onChange={(e) => onChangeSearchInput(e.target.value)}
              placeholder="Search or enter movie/series name to web categorize..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
              {isDebouncing && (
                <span title="Debouncing search...">
                  <Loader2 className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
                </span>
              )}
              {rawSearchInput && (
                <button
                  type="button"
                  onClick={() => onChangeSearchInput('')}
                  className="p-1 rounded-md text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
          <button
            id="media-search-submit-btn"
            type="submit"
            disabled={isLoading}
            className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-2 transition shadow-md shadow-indigo-600/20 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Globe className="w-4 h-4 text-indigo-200" />
            <span>Search</span>
          </button>
        </form>
      </div>
    </div>
  );
};
