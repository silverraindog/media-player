import React from 'react';
import { motion, type Transition, type Variants } from 'motion/react';
import { Bookmark, ChevronLeft, ChevronRight, Film, Music, Play, Sparkles, Star, Tv } from 'lucide-react';
import { EpisodeMetadata, MediaMetadata, TrackMetadata } from '../../types';
import { LazyThumbnail } from '../LazyThumbnail';
import { hasRealArtworkUrl } from '../../utils/artworkFallback';

export interface RecentlyAddedShelfProps {
  items: MediaMetadata[];
  watchlistIds: Set<string>;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onScroll: (direction: 'left' | 'right') => void;
  onToggleWatchlist: (item: MediaMetadata, e: React.MouseEvent) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
  cardVariants: Variants;
  cardTransition: Transition;
  posterVariants: Variants;
  posterTransition: Transition;
}

export const RecentlyAddedShelf: React.FC<RecentlyAddedShelfProps> = ({
  items,
  watchlistIds,
  scrollRef,
  onScroll,
  onToggleWatchlist,
  onOpenDetails,
  onPlayMedia,
  cardVariants,
  cardTransition,
  posterVariants,
  posterTransition,
}) => {
  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <span>Recently Added</span>
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-[11px] font-mono text-slate-400 border border-slate-700">
                Top 10 in SQLite
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              Latest media items saved to your local database • Scroll horizontally for quick access
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="recent-scroll-left"
            onClick={() => onScroll('left')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
            title="Scroll left"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            id="recent-scroll-right"
            onClick={() => onScroll('right')}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition cursor-pointer"
            title="Scroll right"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto pb-3 pt-1 scroll-smooth scrollbar-thin scrollbar-thumb-slate-700 scrollbar-track-slate-900"
      >
        {items.length > 0 ? (
          items.map((item) => {
            const isSavedWatchlist = watchlistIds.has(item.id);
            const hasFull =
              hasRealArtworkUrl(item.posterUrl) &&
              item.overview &&
              item.overview.length > 50;
            return (
              <motion.article
                key={`recent-${item.id}`}
                id={`recent-card-${item.id}`}
                initial="rest"
                animate="rest"
                whileHover="hover"
                variants={cardVariants}
                transition={cardTransition}
                onClick={() => onOpenDetails(item)}
                className="group relative w-48 sm:w-56 shrink-0 bg-slate-950 border border-slate-800 hover:border-indigo-500/60 rounded-xl overflow-hidden transition-colors duration-200 hover:shadow-xl hover:shadow-indigo-500/10 cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[16/10] w-full bg-slate-900 overflow-hidden">
                  <LazyThumbnail
                    src={item.fanartUrl || item.posterUrl}
                    alt={item.title}
                    rootMargin="120px 180px"
                    variants={posterVariants}
                    transition={posterTransition}
                    className="w-full h-full object-cover will-change-transform"
                    fallback={
                      <div className="w-full h-full bg-gradient-to-br from-slate-900 via-indigo-950/40 to-slate-950 flex items-center justify-center">
                        {item.type === 'series' ? (
                          <Tv className="w-8 h-8 text-slate-600" />
                        ) : item.type === 'movie' ? (
                          <Film className="w-8 h-8 text-slate-600" />
                        ) : (
                          <Music className="w-8 h-8 text-slate-600" />
                        )}
                      </div>
                    }
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

                  <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                        item.type === 'series'
                          ? 'bg-purple-900/90 text-purple-200'
                          : item.type === 'movie'
                          ? 'bg-cyan-900/90 text-cyan-200'
                          : 'bg-emerald-900/90 text-emerald-200'
                      }`}
                    >
                      {item.type === 'series' ? 'Series' : item.type === 'movie' ? 'Movie' : 'Album'}
                    </span>

                    <button
                      type="button"
                      id={`watchlist-toggle-recent-${item.id}`}
                      onClick={(e) => onToggleWatchlist(item, e)}
                      className={`pointer-events-auto p-1.5 rounded-full transition cursor-pointer backdrop-blur-md ${
                        isSavedWatchlist
                          ? 'bg-amber-500/30 text-amber-300 border border-amber-500/50'
                          : 'bg-black/60 hover:bg-slate-800 text-slate-300 hover:text-white border border-white/10'
                      }`}
                      title={isSavedWatchlist ? 'Remove from Watchlist' : 'Add to Watchlist'}
                    >
                      <Bookmark
                        className={`w-3.5 h-3.5 ${isSavedWatchlist ? 'fill-amber-400 text-amber-400' : ''}`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onPlayMedia) onPlayMedia(item);
                      else onOpenDetails(item);
                    }}
                    className="absolute inset-0 m-auto w-10 h-10 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xl cursor-pointer"
                    title="Play Media"
                  >
                    <Play className="w-4 h-4 fill-white ml-0.5" />
                  </button>

                  <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-xs text-white">
                    <span className="flex items-center gap-1 font-bold text-amber-400 text-[11px]">
                      <Star className="w-3 h-3 fill-amber-400" />
                      <span>{item.rating?.toFixed(1) || '8.5'}</span>
                    </span>
                    <span className="text-[10px] text-slate-300 font-mono">{item.year || '2024'}</span>
                  </div>
                </div>

                <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-white group-hover:text-indigo-400 transition-colors line-clamp-1">
                        {item.title}
                      </h3>
                      <div
                        className={`shrink-0 w-2 h-2 rounded-full mt-1 ${
                          hasFull
                            ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                            : 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]'
                        }`}
                        title={
                          hasFull ? 'Full Metadata' : 'Partial Metadata (Missing Artwork or Synopsis)'
                        }
                      />
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                      {item.genres?.slice(0, 2).join(' • ') || 'Drama'}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onPlayMedia) onPlayMedia(item);
                        else onOpenDetails(item);
                      }}
                      className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-semibold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>Play</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDetails(item);
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] transition cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })
        ) : (
          <div className="w-full py-8 text-center text-xs text-slate-400 font-mono">
            Loading recent media from SQLite database...
          </div>
        )}
      </div>
    </div>
  );
};
