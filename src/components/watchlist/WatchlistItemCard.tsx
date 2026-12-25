import React from 'react';
import {
  Play,
  Trash2,
  HardDrive,
  Star,
  Clock,
  CheckCircle2,
  CheckSquare,
  Square,
} from 'lucide-react';
import { WatchlistItem } from '../../types';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';

interface WatchlistItemCardProps {
  item: WatchlistItem;
  isSelectMode: boolean;
  isSelected: boolean;
  isPushed: boolean;
  isRemoving: boolean;
  onClick: (item: WatchlistItem) => void;
  onRemove: (mediaId: string, e: React.MouseEvent) => void;
  onPlay: (item: WatchlistItem, e: React.MouseEvent) => void;
  onPush: (item: WatchlistItem, e: React.MouseEvent) => void;
}

export const WatchlistItemCard: React.FC<WatchlistItemCardProps> = React.memo(({
  item,
  isSelectMode,
  isSelected,
  isPushed,
  isRemoving,
  onClick,
  onRemove,
  onPlay,
  onPush,
}) => {
  let genresList: string[] = [];
  try {
    if (item.genres) genresList = JSON.parse(item.genres);
  } catch {
    genresList = item.genres ? item.genres.split(',') : [];
  }

  return (
    <div
      id={`watchlist-card-${item.media_id}`}
      onClick={() => onClick(item)}
      className={`group relative bg-slate-900 border rounded-2xl overflow-hidden transition-all duration-300 flex flex-col cursor-pointer ${
        isSelectMode && isSelected
          ? 'border-amber-500 ring-1 ring-amber-500/50 shadow-xl shadow-amber-500/10'
          : 'border-slate-800 hover:border-amber-500/60 hover:shadow-xl hover:shadow-amber-500/10'
      }`}
    >
      {/* Poster & Quick Action Overlay */}
      <div className="relative aspect-[2/3] w-full bg-slate-950 overflow-hidden">
        {isSelectMode && (
          <div className="absolute top-2.5 left-2.5 z-20 p-1 rounded-md bg-slate-950/85 border border-slate-700 text-amber-400">
            {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
          </div>
        )}
        <img
          src={item.poster_url || buildLocalPosterDataUri(item.title, item.media_type)}
          alt={item.title}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        {/* Gradient Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-black/40 opacity-80 group-hover:opacity-90 transition-opacity" />

        {/* Top Badges */}
        <div
          className={`absolute top-2.5 right-2.5 flex items-center justify-between pointer-events-none ${
            isSelectMode ? 'left-11' : 'left-2.5'
          }`}
        >
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider backdrop-blur-md shadow-sm ${
              item.media_type === 'series'
                ? 'bg-purple-900/80 text-purple-200 border border-purple-700/50'
                : item.media_type === 'movie'
                ? 'bg-cyan-900/80 text-cyan-200 border border-cyan-700/50'
                : 'bg-emerald-900/80 text-emerald-200 border border-emerald-700/50'
            }`}
          >
            {item.media_type === 'series' ? 'TV Series' : item.media_type === 'movie' ? 'Movie' : 'Album'}
          </span>

          {/* Remove from watchlist button */}
          <button
            type="button"
            onClick={(e) => onRemove(item.media_id, e)}
            disabled={isRemoving}
            title="Remove from Watchlist"
            className="pointer-events-auto p-1.5 rounded-full bg-black/60 hover:bg-rose-900/80 text-amber-400 hover:text-rose-200 border border-white/10 transition cursor-pointer backdrop-blur-md"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center Play Button on Hover */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={(e) => onPlay(item, e)}
            className="w-12 h-12 rounded-full bg-amber-600/90 hover:bg-amber-500 text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-110 cursor-pointer"
            title="Play Media"
          >
            <Play className="w-5 h-5 fill-white ml-0.5" />
          </button>
        </div>

        {/* Bottom Rating & Year Badge inside poster */}
        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-xs text-white">
          {item.rating && (
            <span className="flex items-center gap-1 font-bold text-amber-400 text-xs drop-shadow-md">
              <Star className="w-3.5 h-3.5 fill-amber-400" />
              <span>{item.rating}</span>
            </span>
          )}
          {item.year && (
            <span className="text-[11px] text-slate-300 font-mono font-medium drop-shadow-md">
              {item.year}
            </span>
          )}
        </div>
      </div>

      {/* Content Section */}
      <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
        <div>
          <h3 className="text-sm font-bold text-white group-hover:text-amber-400 transition-colors line-clamp-1">
            {item.title}
          </h3>
          {item.synopsis && (
            <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-relaxed">
              {item.synopsis}
            </p>
          )}
        </div>

        {/* Genres Tags */}
        {genresList.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {genresList.slice(0, 2).map((g) => (
              <span
                key={g}
                className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10px] text-slate-300 border border-slate-700/50"
              >
                {g.trim()}
              </span>
            ))}
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 text-[11px]">
          <span className="text-slate-500 font-mono text-[10px] flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-500" />
            <span>{item.added_at ? new Date(item.added_at).toLocaleDateString() : 'Saved'}</span>
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={(e) => onPlay(item, e)}
              className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
              title="Stream Now"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>Play</span>
            </button>

            <button
              type="button"
              onClick={(e) => onPush(item, e)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                isPushed
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
              }`}
              title="Push to Samba Share"
            >
              {isPushed ? (
                <>
                  <CheckCircle2 className="w-3 h-3 text-white" />
                  <span>Pushed</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3 h-3 text-emerald-400" />
                  <span>SMB</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
