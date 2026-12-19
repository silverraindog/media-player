import React from 'react';
import { Film, Layers, Music, Play, Tv, X } from 'lucide-react';
import { EpisodeMetadata, MediaMetadata, TrackMetadata } from '../../types';
import { UnifiedCollection } from '../../utils/collections';

export interface FranchiseCollectionModalProps {
  collection: UnifiedCollection | null;
  onClose: () => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
}

export const FranchiseCollectionModal: React.FC<FranchiseCollectionModalProps> = ({
  collection,
  onClose,
  onOpenDetails,
  onPlayMedia,
}) => {
  if (!collection) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden text-slate-100 max-h-[90vh] flex flex-col">
        <div className="relative h-48 sm:h-64 bg-slate-900 overflow-hidden shrink-0">
          <img
            src={collection.posterUrl}
            alt={collection.name}
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent" />
          <div className="absolute top-4 right-4">
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-black/60 hover:bg-black text-slate-300 hover:text-white transition-colors cursor-pointer border border-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="absolute bottom-6 left-6 right-6">
            <span className="px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 text-xs font-semibold mb-2 inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              <span>Franchise Universe Collection</span>
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              {collection.name}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300 max-w-2xl line-clamp-2">
              {collection.overview}
            </p>
          </div>
        </div>

        <div className="p-6 flex-1 overflow-y-auto space-y-6">
          {collection.movies.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                <Film className="w-4 h-4" />
                <span>Movies ({collection.movies.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {collection.movies.map((mov) => (
                  <div
                    key={mov.id}
                    onClick={() => {
                      onClose();
                      onOpenDetails(mov);
                    }}
                    className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                  >
                    <img src={mov.posterUrl} alt={mov.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-white truncate">{mov.title}</h4>
                      <p className="text-[11px] text-slate-400">
                        {mov.year} • ★ {mov.rating}
                      </p>
                      <p className="text-[11px] text-slate-300 truncate mt-1">{mov.overview}</p>
                    </div>
                    {onPlayMedia && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          onPlayMedia(mov);
                        }}
                        className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 shadow"
                        title="Play Movie"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {collection.series.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-cyan-400 flex items-center gap-2">
                <Tv className="w-4 h-4" />
                <span>TV Series ({collection.series.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {collection.series.map((ser) => (
                  <div
                    key={ser.id}
                    onClick={() => {
                      onClose();
                      onOpenDetails(ser);
                    }}
                    className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                  >
                    <img src={ser.posterUrl} alt={ser.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-white truncate">{ser.title}</h4>
                      <p className="text-[11px] text-slate-400">
                        {ser.year} • {ser.seasons?.length || 1} Season(s)
                      </p>
                      <p className="text-[11px] text-slate-300 truncate mt-1">{ser.overview}</p>
                    </div>
                    {onPlayMedia && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onClose();
                          onPlayMedia(ser);
                        }}
                        className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 shadow"
                        title="Play Series"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {collection.music.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-purple-400 flex items-center gap-2">
                <Music className="w-4 h-4" />
                <span>Music &amp; Soundtracks ({collection.music.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {collection.music.map((mus) => (
                  <div
                    key={mus.id}
                    onClick={() => {
                      onClose();
                      onOpenDetails(mus);
                    }}
                    className="bg-slate-900 hover:bg-slate-855 border border-slate-800 hover:border-purple-500/50 rounded-xl p-3 flex items-center gap-3 cursor-pointer transition"
                  >
                    <img src={mus.posterUrl} alt={mus.title} className="w-12 h-16 object-cover rounded-lg shrink-0" />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-white truncate">{mus.title}</h4>
                      <p className="text-[11px] text-slate-400">{mus.year} • Music Album</p>
                      <p className="text-[11px] text-slate-300 truncate mt-1">{mus.overview}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
          <span className="text-xs text-slate-400">
            Total media items joined in {collection.name}:{' '}
            <strong className="text-white">{collection.items.length}</strong>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Close Collection
          </button>
        </div>
      </div>
    </div>
  );
};
