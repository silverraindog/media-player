import React from 'react';
import { motion } from 'motion/react';
import { Layers, Film, Tv, Music } from 'lucide-react';
import { MediaType } from '../../types';
import { COLLECTION_FALLBACK_POSTER, UnifiedCollection } from '../../utils/collections';
import { LazyThumbnail } from '../LazyThumbnail';

const COLLECTION_CARD_VARIANTS = {
  rest: { y: 0 },
  hover: { y: -4 },
};
const CARD_VARIANTS_REDUCED = {
  rest: { y: 0 },
  hover: { y: 0 },
};
const MEDIA_CARD_TRANSITION = { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };
const POSTER_IMG_VARIANTS = {
  rest: { scale: 1 },
  hover: { scale: 1.05 },
};
const POSTER_IMG_VARIANTS_REDUCED = {
  rest: { scale: 1 },
  hover: { scale: 1 },
};
const POSTER_IMG_TRANSITION = { duration: 0.25, ease: [0.16, 1, 0.3, 1] as const };

interface MediaCollectionsGridPanelProps {
  activeCollectionTab: 'all' | 'collections' | 'movie' | 'series' | 'album';
  selectedType: 'all' | MediaType | 'collections';
  onSelectCollectionTabAndType: (
    tab: 'all' | 'collections' | 'movie' | 'series' | 'album',
    type: 'all' | MediaType | 'collections'
  ) => void;
  universeCollections: UnifiedCollection[];
  allCount: number;
  moviesCount: number;
  seriesCount: number;
  albumsCount: number;
  onOpenCollectionsTab?: () => void;
  debouncedSearchQuery: string;
  shouldReduceMotion: boolean;
  onSelectCollection: (col: UnifiedCollection) => void;
  children: React.ReactNode;
}

export const MediaCollectionsGridPanel: React.FC<MediaCollectionsGridPanelProps> = ({
  activeCollectionTab,
  selectedType,
  onSelectCollectionTabAndType,
  universeCollections,
  allCount,
  moviesCount,
  seriesCount,
  albumsCount,
  onOpenCollectionsTab,
  debouncedSearchQuery,
  shouldReduceMotion,
  onSelectCollection,
  children,
}) => {
  const showCollectionsGrid = activeCollectionTab === 'collections' || selectedType === 'collections';

  return (
    <>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-indigo-600/20 text-indigo-400">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Media Collections & Universes</h3>
            <p className="text-xs text-slate-400">
              Browse unified franchise collections across movies, series, and music
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onSelectCollectionTabAndType('collections', 'collections')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeCollectionTab === 'collections' || selectedType === 'collections'
                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-amber-300" />
            <span>Collections / Universes ({universeCollections.length})</span>
          </button>
          <button
            onClick={() => onSelectCollectionTabAndType('all', 'all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeCollectionTab === 'all' && selectedType === 'all'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
            }`}
          >
            <span>All Media ({allCount})</span>
          </button>
          <button
            onClick={() => onSelectCollectionTabAndType('movie', 'movie')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeCollectionTab === 'movie' || selectedType === 'movie'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
            }`}
          >
            <Film className="w-3.5 h-3.5 text-emerald-300" />
            <span>Movies ({moviesCount})</span>
          </button>
          <button
            onClick={() => onSelectCollectionTabAndType('series', 'series')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeCollectionTab === 'series' || selectedType === 'series'
                ? 'bg-cyan-600 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
            }`}
          >
            <Tv className="w-3.5 h-3.5 text-cyan-300" />
            <span>Series ({seriesCount})</span>
          </button>
          <button
            onClick={() => onSelectCollectionTabAndType('album', 'album')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeCollectionTab === 'album' || selectedType === 'album'
                ? 'bg-purple-600 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700'
            }`}
          >
            <Music className="w-3.5 h-3.5 text-purple-300" />
            <span>Music ({albumsCount})</span>
          </button>
          {onOpenCollectionsTab && (
            <button
              onClick={onOpenCollectionsTab}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-indigo-500/30 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Manage Collections
            </button>
          )}
        </div>
      </div>

      <section id="media-results-area" aria-label="Media results" className="w-full">
        {showCollectionsGrid ? (
          <div
            id="media-collections-grid"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch"
          >
            {universeCollections
              .filter((col) => {
                const q = debouncedSearchQuery.trim().toLowerCase();
                if (!q) return true;
                return (
                  col.name.toLowerCase().includes(q) ||
                  (col.folderPath || '').toLowerCase().includes(q) ||
                  col.items.some((item) => item.title.toLowerCase().includes(q))
                );
              })
              .map((col) => (
                <motion.article
                  key={col.id}
                  initial="rest"
                  animate="rest"
                  whileHover="hover"
                  variants={shouldReduceMotion ? CARD_VARIANTS_REDUCED : COLLECTION_CARD_VARIANTS}
                  transition={MEDIA_CARD_TRANSITION}
                  onClick={() => onSelectCollection(col)}
                  className="bg-slate-900 border border-slate-800 hover:border-indigo-500/60 rounded-xl overflow-hidden flex flex-col group cursor-pointer transition-colors"
                >
                  <div className="relative w-full aspect-[16/10] bg-slate-950 overflow-hidden border-b border-slate-800 shrink-0">
                    <LazyThumbnail
                      src={col.posterUrl || COLLECTION_FALLBACK_POSTER}
                      alt={col.name}
                      variants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
                      transition={POSTER_IMG_TRANSITION}
                      className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-200 will-change-transform"
                      fallback={
                        <motion.img
                          src={COLLECTION_FALLBACK_POSTER}
                          alt={col.name}
                          variants={shouldReduceMotion ? POSTER_IMG_VARIANTS_REDUCED : POSTER_IMG_VARIANTS}
                          transition={POSTER_IMG_TRANSITION}
                          className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-200 will-change-transform"
                        />
                      }
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4">
                      <p className="text-[11px] font-mono text-indigo-300 truncate">
                        {col.folderPath
                          ? `Folder: ${col.folderPath}`
                          : col.source === 'custom' || col.source === 'hybrid'
                          ? 'Custom Universe'
                          : 'Franchise Universe'}
                      </p>
                      <h4 className="text-base font-bold text-white group-hover:text-indigo-300 transition-colors truncate">
                        {col.name}
                      </h4>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                        {col.overview}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-300 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Film className="w-3.5 h-3.5 text-cyan-400" />
                          <span>{col.movies.length} Movies</span>
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Tv className="w-3.5 h-3.5 text-purple-400" />
                          <span>{col.series.length} Series</span>
                        </span>
                        <span className="text-slate-600">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Music className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{col.music.length} Albums</span>
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-mono text-[11px] tabular-nums">
                        {col.items.length} Joined Titles
                      </span>
                      <button className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg text-xs transition-colors whitespace-nowrap shrink-0">
                        Explore Universe
                      </button>
                    </div>
                  </div>
                </motion.article>
              ))}
          </div>
        ) : (
          children
        )}
      </section>
    </>
  );
};
