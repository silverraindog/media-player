import React from 'react';
import { Check, Film, Tv, Music } from 'lucide-react';
import type { MediaMetadata } from '../../types';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';

interface MediaBulkSelectGridProps {
  items: MediaMetadata[];
  selectedIds: Set<string>;
  onToggleItem: (id: string) => void;
}

export const MediaBulkSelectGrid: React.FC<MediaBulkSelectGridProps> = ({
  items,
  selectedIds,
  onToggleItem,
}) => (
  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
    {items.map((item) => {
      const checked = selectedIds.has(item.id);
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onToggleItem(item.id)}
          className={`group relative rounded-xl border p-2 text-left transition cursor-pointer flex items-center gap-2.5 ${
            checked
              ? 'bg-indigo-950/50 border-indigo-500 shadow-md shadow-indigo-500/20'
              : 'bg-slate-900 border-slate-800 hover:border-slate-600'
          }`}
        >
          <div className="relative w-11 h-16 rounded-lg overflow-hidden bg-slate-950 border border-slate-800 shrink-0">
            <img
              src={item.posterUrl || buildLocalPosterDataUri(item.title, item.type)}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div
              className={`absolute top-1 left-1 w-4 h-4 rounded flex items-center justify-center border transition ${
                checked
                  ? 'bg-indigo-600 border-indigo-400 text-white'
                  : 'bg-slate-950/80 border-slate-600 text-transparent'
              }`}
            >
              <Check className="w-3 h-3" />
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-bold text-white truncate">{item.title}</div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
              {item.type === 'movie' ? (
                <Film className="w-3 h-3 text-indigo-400 shrink-0" />
              ) : item.type === 'series' ? (
                <Tv className="w-3 h-3 text-purple-400 shrink-0" />
              ) : (
                <Music className="w-3 h-3 text-emerald-400 shrink-0" />
              )}
              <span className="capitalize">{item.type}</span>
              {item.year > 0 && <span className="font-mono">• {item.year}</span>}
            </div>
          </div>
        </button>
      );
    })}
  </div>
);
