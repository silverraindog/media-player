import React, { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, Star } from 'lucide-react';
import type { MediaMetadata } from '../../types';
import { rankSimilarMedia } from '../../utils/similarMediaHelpers';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';

interface SimilarMediaSectionProps {
  media: MediaMetadata;
  mediaLibrary?: MediaMetadata[];
  setMedia: (media: MediaMetadata) => void;
  setActiveSeasonTab: (season: number) => void;
  setSelectedEpisodeNumber: (ep: number | null) => void;
  onSelectMedia?: (media: MediaMetadata) => void;
}

export const SimilarMediaSection: React.FC<SimilarMediaSectionProps> = ({
  media,
  mediaLibrary = [],
  setMedia,
  setActiveSeasonTab,
  setSelectedEpisodeNumber,
  onSelectMedia,
}) => {
  const railRef = useRef<HTMLDivElement>(null);

  const scored = useMemo(() => rankSimilarMedia(media, mediaLibrary, 10), [media, mediaLibrary]);

  if (scored.length === 0) return null;

  const scrollRail = (dir: 'left' | 'right') => {
    railRef.current?.scrollBy({ left: dir === 'left' ? -300 : 300, behavior: 'smooth' });
  };

  return (
    <div className="space-y-3 bg-slate-950/80 border border-indigo-500/30 rounded-xl p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-indigo-400" />
            <span>Similar Titles Rail ({scored.length})</span>
          </h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Ranked by shared genres, cast, directors, studio, and era
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => scrollRail('left')}
            aria-label="Scroll similar titles left"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => scrollRail('right')}
            aria-label="Scroll similar titles right"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={railRef}
        className="flex items-stretch gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-slate-700"
      >
        {scored.map(({ item, matchReasons }) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMedia(item);
              if (item.seasons?.[0]) {
                setActiveSeasonTab(item.seasons[0].seasonNumber);
                if (item.seasons[0].episodes?.[0]) {
                  setSelectedEpisodeNumber(item.seasons[0].episodes[0].episodeNumber);
                }
              }
              if (onSelectMedia) onSelectMedia(item);
            }}
            className="group snap-start shrink-0 w-60 flex items-center gap-3 p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-indigo-500/60 hover:bg-slate-800/80 transition text-left cursor-pointer"
          >
            <div className="w-12 h-16 rounded-lg overflow-hidden bg-slate-950 shrink-0 border border-slate-700">
              <img
                src={item.posterUrl || buildLocalPosterDataUri(item.title, item.type)}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h4 className="text-xs font-bold text-white group-hover:text-indigo-300 transition truncate">
                {item.title}
              </h4>
              <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono tabular-nums">
                <span>{item.year}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Star className="w-3 h-3 fill-amber-300" /> {Number(item.rating || 0).toFixed(1)}
                </span>
              </div>
              {matchReasons.length > 0 && (
                <p className="text-[10px] text-indigo-300 truncate">
                  {matchReasons.slice(0, 2).join(' · ')}
                </p>
              )}
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-indigo-300 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
};
