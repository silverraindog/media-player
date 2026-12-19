import React from 'react';
import { Sparkles, Target, X } from 'lucide-react';
import { GenreAffinityScore } from '../../types';

export interface GenreAffinityModalProps {
  isOpen: boolean;
  topAffinityGenres: GenreAffinityScore[];
  totalWatchEventsCount: number;
  onClose: () => void;
}

export const GenreAffinityModal: React.FC<GenreAffinityModalProps> = ({
  isOpen,
  topAffinityGenres,
  totalWatchEventsCount,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      id="genre-affinity-breakdown-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in"
    >
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-5 max-h-[85vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-400">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Genre Affinity Breakdown</h3>
              <p className="text-xs text-slate-400">
                Calculated dynamically from your watch history and completion rates
              </p>
            </div>
          </div>
          <button
            id="btn-close-affinity-modal"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-800/40 text-xs text-slate-300 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span>How Affinity Scoring Works</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Each watch session contributes to genre weights. Completed movies &amp; series award{' '}
            <strong>2.5× weight</strong>, partial progress scales by watched percentage, and longer watch durations
            provide proportional bonuses.
          </p>
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Top Watched Genres ({topAffinityGenres.length})
          </h4>

          {topAffinityGenres.length === 0 ? (
            <div className="py-6 text-center text-slate-500 text-xs italic">
              No watch history recorded yet. Start watching media to generate affinity scores!
            </div>
          ) : (
            <div className="space-y-2.5">
              {topAffinityGenres.map((affinity) => (
                <div
                  key={affinity.genre}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-sm capitalize">{affinity.genre}</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-950 border border-emerald-700/50 text-emerald-300 font-mono text-[10px] font-bold">
                        {affinity.percentage}% Affinity
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-400 text-[11px] font-mono">
                      <span>
                        {affinity.watchCount} watch{affinity.watchCount !== 1 ? 'es' : ''}
                      </span>
                      <span className="text-slate-600">•</span>
                      <span className="text-emerald-400">{affinity.completedCount} completed</span>
                    </div>
                  </div>

                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(8, affinity.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Total history events: <strong className="text-slate-200">{totalWatchEventsCount}</strong>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
