import React, { useRef } from 'react';
import { motion } from 'motion/react';
import { Play, ChevronLeft, ChevronRight, X, Clock, Tv, Film } from 'lucide-react';
import type { ContinueWatchingEntry } from '../../utils/continueWatching';
import { formatResumeTimestamp } from '../../utils/playbackResumeHelpers';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';
import type { EpisodeMetadata, MediaMetadata } from '../../types';

interface ContinueWatchingShelfProps {
  items: ContinueWatchingEntry[];
  onResume: (media: MediaMetadata, episode?: EpisodeMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onDismiss: (historyId: string) => void;
}

export const ContinueWatchingShelf: React.FC<ContinueWatchingShelfProps> = ({
  items,
  onResume,
  onOpenDetails,
  onDismiss,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!items || items.length === 0) return null;

  const scrollBy = (dir: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: dir === 'left' ? -360 : 360, behavior: 'smooth' });
  };

  return (
    <section
      id="continue-watching-shelf"
      className="bg-slate-900/70 border border-slate-800/80 rounded-2xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-400" />
          <h2 className="text-sm font-bold text-white tracking-tight">Continue Watching</h2>
          <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[10px] font-mono tabular-nums">
            {items.length}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollBy('left')}
            aria-label="Scroll continue watching left"
            className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy('right')}
            aria-label="Scroll continue watching right"
            className="p-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-3.5 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory"
      >
        {items.map((entry) => {
          const epTag =
            entry.media.type === 'series' && entry.history.season_number && entry.history.episode_number
              ? `S${String(entry.history.season_number).padStart(2, '0')}E${String(entry.history.episode_number).padStart(2, '0')}`
              : null;
          const imgSrc =
            entry.media.fanartUrl ||
            entry.media.posterUrl ||
            entry.history.poster_url ||
            buildLocalPosterDataUri(entry.media.title, entry.media.type);

          return (
            <motion.div
              key={entry.history.id}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.18 }}
              onClick={() => onResume(entry.media, entry.episode)}
              className="group relative snap-start shrink-0 w-64 sm:w-72 rounded-xl overflow-hidden bg-slate-950 border border-slate-800 hover:border-indigo-500/60 cursor-pointer shadow-lg transition-colors"
            >
              <div className="relative aspect-video bg-slate-900 overflow-hidden">
                <img
                  src={imgSrc}
                  alt={entry.media.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent" />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismiss(entry.history.id);
                  }}
                  aria-label={`Dismiss ${entry.media.title}`}
                  className="absolute top-2 right-2 p-1 rounded-full bg-slate-950/80 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-rose-600/80 transition opacity-0 group-hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="w-11 h-11 rounded-full bg-indigo-600/95 text-white flex items-center justify-center shadow-xl shadow-indigo-600/40">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </div>
                </div>

                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950/85 border border-slate-700/70 text-[10px] font-mono text-indigo-200">
                    {entry.media.type === 'series' ? (
                      <Tv className="w-2.5 h-2.5 text-purple-400" />
                    ) : (
                      <Film className="w-2.5 h-2.5 text-indigo-400" />
                    )}
                    {epTag ? `${epTag} • ` : ''}
                    {formatResumeTimestamp(entry.resumeSeconds)}
                  </span>
                  <span className="text-[10px] font-mono font-semibold text-white bg-slate-950/80 px-1.5 py-0.5 rounded">
                    {entry.progressPercent}%
                  </span>
                </div>
              </div>

              <div className="h-1 w-full bg-slate-800">
                <div
                  className="h-full bg-indigo-500 transition-all"
                  style={{ width: `${entry.progressPercent}%` }}
                />
              </div>

              <div className="p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate group-hover:text-indigo-300 transition">
                    {entry.media.title}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {entry.episode?.title || entry.history.episode_title || 'Resume playback'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDetails(entry.media);
                  }}
                  className="text-[10px] font-semibold text-slate-400 hover:text-white px-2 py-1 rounded hover:bg-slate-800 transition cursor-pointer shrink-0"
                >
                  Info
                </button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
};
