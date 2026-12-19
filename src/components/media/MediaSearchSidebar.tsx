import React from 'react';
import { Calendar, ChevronDown, Filter, Globe, SlidersHorizontal } from 'lucide-react';
import { MediaType } from '../../types';

export interface MediaSearchSidebarProps {
  isAnyFilterActive: boolean;
  onResetAllFilters: () => void;
  selectedType: 'all' | MediaType | 'collections';
  onSelectType: (type: 'all' | MediaType | 'collections') => void;
  counts: {
    all: number;
    movies: number;
    series: number;
    albums: number;
    collections: number;
  };
  yearRange: [number, number];
  minLibraryYear: number;
  maxLibraryYear: number;
  onChangeYearRange: (range: [number, number]) => void;
  availableGenres: Array<{ name: string; count: number }>;
  selectedGenres: string[];
  onSelectAllGenres: () => void;
  onClearAllGenres: () => void;
  onToggleGenre: (genre: string) => void;
  getGenreIcon: (genre: string) => React.ReactNode;
  onOpenWebCategorizer: () => void;
}

export const MediaSearchSidebar: React.FC<MediaSearchSidebarProps> = ({
  isAnyFilterActive,
  onResetAllFilters,
  selectedType,
  onSelectType,
  counts,
  yearRange,
  minLibraryYear,
  maxLibraryYear,
  onChangeYearRange,
  availableGenres,
  selectedGenres,
  onSelectAllGenres,
  onClearAllGenres,
  onToggleGenre,
  getGenreIcon,
  onOpenWebCategorizer,
}) => {
  return (
    <aside className="lg:col-span-1 bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-6 shadow-xl sticky top-20">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h3 className="font-bold text-white flex items-center gap-2 text-sm">
          <SlidersHorizontal className="w-4 h-4 text-indigo-400" />
          <span>Search Filters</span>
        </h3>

        {isAnyFilterActive && (
          <button
            id="btn-sidebar-reset-filters"
            onClick={onResetAllFilters}
            className="text-xs text-rose-400 hover:text-rose-300 font-medium transition cursor-pointer"
          >
            Reset All
          </button>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="sidebar-mediatype-select" className="font-bold text-slate-200 flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-indigo-400" />
            <span>Media Type Filter</span>
          </label>
          {selectedType !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectType('all')}
              className="text-[10px] text-indigo-400 hover:text-indigo-300 underline font-medium cursor-pointer"
            >
              Show All
            </button>
          )}
        </div>
        <div className="relative">
          <select
            id="sidebar-mediatype-select"
            value={selectedType}
            onChange={(e) => onSelectType(e.target.value as 'all' | MediaType | 'collections')}
            className="w-full appearance-none bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-3.5 py-2.5 pr-9 text-xs text-white font-medium cursor-pointer transition shadow-inner"
          >
            <option value="all">🌟 All Media Types ({counts.all})</option>
            <option value="movie">🎬 Movies ({counts.movies})</option>
            <option value="series">📺 TV Series ({counts.series})</option>
            <option value="album">🎵 Music Albums ({counts.albums})</option>
            <option value="collections">🗂️ Collections &amp; Universes ({counts.collections})</option>
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400">
            <ChevronDown className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-200 flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-cyan-400" />
            <span>Release Year Range</span>
          </span>
          <span className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700/60 text-cyan-300 font-mono font-bold text-[11px]">
            {yearRange[0]} — {yearRange[1]}
          </span>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
            <span>From: {yearRange[0]}</span>
            <span>To: {yearRange[1]}</span>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>Start Year</span>
              <span className="font-mono text-slate-400">{yearRange[0]}</span>
            </div>
            <input
              id="filter-year-min-slider"
              type="range"
              min={minLibraryYear}
              max={maxLibraryYear}
              value={yearRange[0]}
              onChange={(e) => {
                const newMin = Math.min(Number(e.target.value), yearRange[1]);
                onChangeYearRange([newMin, yearRange[1]]);
              }}
              className="w-full accent-cyan-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>End Year</span>
              <span className="font-mono text-slate-400">{yearRange[1]}</span>
            </div>
            <input
              id="filter-year-max-slider"
              type="range"
              min={minLibraryYear}
              max={maxLibraryYear}
              value={yearRange[1]}
              onChange={(e) => {
                const newMax = Math.max(Number(e.target.value), yearRange[0]);
                onChangeYearRange([yearRange[0], newMax]);
              }}
              className="w-full accent-cyan-500 cursor-pointer h-1.5 bg-slate-800 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              onClick={() => onChangeYearRange([2020, 2026])}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                yearRange[0] === 2020 && yearRange[1] === 2026
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              2020s
            </button>
            <button
              onClick={() => onChangeYearRange([2010, 2019])}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                yearRange[0] === 2010 && yearRange[1] === 2019
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              2010s
            </button>
            <button
              onClick={() => onChangeYearRange([2000, 2009])}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                yearRange[0] === 2000 && yearRange[1] === 2009
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              2000s
            </button>
            <button
              onClick={() => onChangeYearRange([1970, 1999])}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold transition cursor-pointer ${
                yearRange[0] === 1970 && yearRange[1] === 1999
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Classic (&lt;2000)
            </button>
            <button
              onClick={() => onChangeYearRange([minLibraryYear, maxLibraryYear])}
              className="px-2 py-1 rounded-md text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-400 transition cursor-pointer"
            >
              All Years
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 pt-4 border-t border-slate-800">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white flex items-center gap-1.5 text-xs">
            <Filter className="w-3.5 h-3.5 text-indigo-400" />
            <span>Genres Multi-Select</span>
            {selectedGenres.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-indigo-600 text-[10px] font-bold text-white font-mono">
                {selectedGenres.length}
              </span>
            )}
          </span>

          <div className="flex items-center gap-1.5 text-[11px]">
            <button
              onClick={onSelectAllGenres}
              className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
            >
              All
            </button>
            <span className="text-slate-600">•</span>
            <button
              onClick={onClearAllGenres}
              className="text-slate-400 hover:text-slate-300 font-medium cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-700">
          {availableGenres.map((g) => {
            const isChecked = selectedGenres.includes(g.name);
            return (
              <label
                key={g.name}
                id={`checkbox-genre-${g.name.toLowerCase().replace(/\s+/g, '-')}`}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer select-none ${
                  isChecked
                    ? 'bg-indigo-950/60 text-white border border-indigo-500/40 font-semibold'
                    : 'hover:bg-slate-800/60 text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleGenre(g.name)}
                    className="rounded border-slate-700 text-indigo-600 focus:ring-indigo-500 w-3.5 h-3.5 bg-slate-900 cursor-pointer"
                  />
                  <span>{getGenreIcon(g.name)}</span>
                  <span>{g.name}</span>
                </div>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    isChecked ? 'bg-indigo-800 text-indigo-200' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {g.count}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-gradient-to-br from-indigo-950/40 via-purple-950/30 to-slate-900 border border-indigo-500/20 text-xs space-y-2">
        <span className="font-semibold text-indigo-300 flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-indigo-400" />
          <span>Categorize by Name</span>
        </span>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Enter any title to query web metadata and discover Sci-Fi, Drama, Comedy genres automatically.
        </p>
        <button
          onClick={onOpenWebCategorizer}
          className="w-full py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition shadow cursor-pointer text-center"
        >
          Open Web Categorizer
        </button>
      </div>
    </aside>
  );
};
