import React from 'react';
import { ArrowRight, Clock, Play, Sliders, Tv } from 'lucide-react';
import { SeriesWatchProgress } from '../../types';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';

interface VaultProgressTabProps {
  watchProgressList: SeriesWatchProgress[];
  onOpenProgressEditor: (prog: SeriesWatchProgress) => void;
  onAdvanceNextEpisode: (prog: SeriesWatchProgress) => void;
}

export const VaultProgressTab: React.FC<VaultProgressTabProps> = ({
  watchProgressList,
  onOpenProgressEditor,
  onAdvanceNextEpisode,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-white flex items-center gap-2">
          <Play className="w-4 h-4 text-emerald-400" />
          <span>Series In-Progress & Resume Queue</span>
        </h3>
        <span className="text-xs text-slate-400">
          Stored in SQLite table <code className="text-indigo-300 bg-slate-900 px-1 py-0.5 rounded font-mono">series_watch_progress</code>
        </span>
      </div>

      {watchProgressList.length === 0 ? (
        <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
          <Tv className="w-12 h-12 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-slate-300">No active series watch records yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Search for any TV show or click on an episode in the search tab to mark where you left off.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {watchProgressList.map((prog) => {
            const currentMin = Math.floor(prog.playback_position_seconds / 60);
            const totalMin = Math.floor((prog.total_duration_seconds || 3000) / 60);
            const percent = Math.min(100, Math.round(prog.progress_percentage || 0));

            return (
              <div
                key={prog.id}
                id={`progress-card-${prog.series_id}`}
                className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4 transition"
              >
                <div className="flex gap-4">
                  <div className="w-20 h-28 rounded-xl overflow-hidden bg-slate-950 shrink-0 border border-slate-800 shadow">
                    <img
                      src={prog.poster_url || buildLocalPosterDataUri(prog.series_title, 'series')}
                      alt={prog.series_title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 space-y-1.5 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-purple-900/50 text-purple-300 font-bold text-[10px] tracking-wider uppercase">
                        TV SERIES
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(prog.last_watched_at).toLocaleDateString()}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-white truncate">
                      {prog.series_title}
                    </h4>

                    <div className="p-2 bg-indigo-950/40 border border-indigo-800/30 rounded-lg">
                      <div className="text-xs font-semibold text-indigo-200 truncate">
                        Left off on S{String(prog.season_number).padStart(2, '0')}E
                        {String(prog.episode_number).padStart(2, '0')}: {prog.episode_title}
                      </div>
                      {prog.notes && (
                        <div className="text-[11px] text-slate-400 italic mt-0.5 truncate">
                          "{prog.notes}"
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-slate-400 font-mono">
                    <span className="text-slate-300 font-medium">
                      {currentMin}m / {totalMin}m
                    </span>
                    <span className="text-emerald-400 font-bold">{percent}% Watched</span>
                  </div>
                  <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                    <div
                      className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-full transition-all duration-300"
                      style={{ width: `${percent}%` }}
                    ></div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                  <button
                    id={`btn-edit-progress-${prog.id}`}
                    onClick={() => onOpenProgressEditor(prog)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 transition"
                  >
                    <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Update Timestamp / Spot</span>
                  </button>

                  <button
                    id={`btn-next-ep-${prog.id}`}
                    onClick={() => onAdvanceNextEpisode(prog)}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition shadow"
                  >
                    <span>Next Episode</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
