import React from 'react';
import { BarChart3, Bookmark, Film, Layers, Music, Tv, Youtube } from 'lucide-react';
import type { AppTab, MediaType } from '../../types';

interface MenuBarCategoryNavProps {
  activeTab: AppTab;
  selectedMediaType: 'all' | MediaType | 'collections';
  setActiveTab: (tab: AppTab) => void;
  onSelectViewMediaType?: (type: 'all' | MediaType | 'collections') => void;
}

export const MenuBarCategoryNav: React.FC<MenuBarCategoryNavProps> = ({
  activeTab,
  selectedMediaType,
  setActiveTab,
  onSelectViewMediaType,
}) => (
  <div className="bg-slate-900/80 px-3 sm:px-6 lg:px-8 py-1 border-t border-slate-850">
    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5 sm:gap-2">
      {/* 1. Movies */}
      <button
        id="category-nav-movies-btn"
        onClick={() => {
          setActiveTab('search');
          if (onSelectViewMediaType) onSelectViewMediaType('movie');
        }}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'search' && selectedMediaType === 'movie'
            ? 'bg-cyan-600 text-white shadow-xs ring-1 ring-cyan-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Film
          className={`w-3.5 h-3.5 ${
            activeTab === 'search' && selectedMediaType === 'movie' ? 'text-white' : 'text-cyan-400'
          }`}
        />
        <span>Movies</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘3</span>
      </button>

      {/* 2. Series */}
      <button
        id="category-nav-series-btn"
        onClick={() => {
          setActiveTab('search');
          if (onSelectViewMediaType) onSelectViewMediaType('series');
        }}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'search' && selectedMediaType === 'series'
            ? 'bg-purple-600 text-white shadow-xs ring-1 ring-purple-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Tv
          className={`w-3.5 h-3.5 ${
            activeTab === 'search' && selectedMediaType === 'series' ? 'text-white' : 'text-purple-400'
          }`}
        />
        <span>Series</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘2</span>
      </button>

      {/* 3. Music */}
      <button
        id="category-nav-music-btn"
        onClick={() => {
          setActiveTab('music');
          if (onSelectViewMediaType) onSelectViewMediaType('album');
        }}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'music' || (activeTab === 'search' && selectedMediaType === 'album')
            ? 'bg-emerald-600 text-white shadow-xs ring-1 ring-emerald-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Music
          className={`w-3.5 h-3.5 ${
            activeTab === 'music' || (activeTab === 'search' && selectedMediaType === 'album')
              ? 'text-white'
              : 'text-emerald-400'
          }`}
        />
        <span>Music</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘4</span>
      </button>

      {/* 4. Collections */}
      <button
        id="category-nav-collections-btn"
        onClick={() => setActiveTab('collections')}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'collections' || (activeTab === 'search' && selectedMediaType === 'collections')
            ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Layers
          className={`w-3.5 h-3.5 ${
            activeTab === 'collections' || (activeTab === 'search' && selectedMediaType === 'collections')
              ? 'text-white'
              : 'text-indigo-400'
          }`}
        />
        <span>Collections</span>
      </button>

      {/* 5. Watchlist */}
      <button
        id="category-nav-watchlist-btn"
        onClick={() => setActiveTab('watchlist')}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'watchlist'
            ? 'bg-amber-600 text-white shadow-xs ring-1 ring-amber-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Bookmark className={`w-3.5 h-3.5 ${activeTab === 'watchlist' ? 'text-white' : 'text-amber-400'}`} />
        <span>Watchlist</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘W</span>
      </button>

      {/* 6. YouTube Feed */}
      <button
        id="category-nav-youtube-btn"
        onClick={() => setActiveTab('youtube')}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
          activeTab === 'youtube'
            ? 'bg-red-600 text-white shadow-xs ring-1 ring-red-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <Youtube className={`w-3.5 h-3.5 ${activeTab === 'youtube' ? 'text-white' : 'text-red-400'}`} />
        <span>YouTube</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘Y</span>
      </button>

      {/* 7. Stats */}
      <button
        id="category-nav-stats-btn"
        onClick={() => setActiveTab('stats')}
        className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer col-span-2 sm:col-span-1 ${
          activeTab === 'stats'
            ? 'bg-indigo-600 text-white shadow-xs ring-1 ring-indigo-400/50 font-bold'
            : 'bg-slate-950/70 text-slate-300 hover:text-white hover:bg-slate-850 border border-slate-800/80'
        }`}
      >
        <BarChart3 className={`w-3.5 h-3.5 ${activeTab === 'stats' ? 'text-white' : 'text-indigo-400'}`} />
        <span>Stats</span>
        <span className="text-[10px] font-mono text-slate-500 ml-auto hidden sm:inline">⌘7</span>
      </button>
    </div>
  </div>
);
