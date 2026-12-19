import React from 'react';
import { Film, Globe, Sparkles, Tv } from 'lucide-react';
import type { SmartSearchSuggestion } from '../../utils/globalSearchIndexer';

export interface MediaSearchEmptyStateProps {
  searchQuery: string;
  smartSuggestions: SmartSearchSuggestion[];
  onApplySuggestion: (suggestion: SmartSearchSuggestion) => void;
  onResetFilters: () => void;
  onSearchWeb: (title: string) => void;
}

export const MediaSearchEmptyState: React.FC<MediaSearchEmptyStateProps> = ({
  searchQuery,
  smartSuggestions,
  onApplySuggestion,
  onResetFilters,
  onSearchWeb,
}) => (
  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 sm:p-12 text-center space-y-6 shadow-xl">
    <div className="w-16 h-16 rounded-2xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center mx-auto text-slate-400 shadow-inner">
      {smartSuggestions.length > 0 ? (
        <Sparkles className="w-8 h-8 text-amber-400 animate-pulse" />
      ) : (
        <Globe className="w-8 h-8 text-indigo-400" />
      )}
    </div>
    <div className="space-y-1">
      <h3 className="text-lg font-bold text-white">
        {smartSuggestions.length > 0
          ? `No local matches found for "${searchQuery}", but Smart Search found recommendations:`
          : 'No media found for this category/filter'}
      </h3>
      <p className="text-sm text-slate-400 max-w-lg mx-auto">
        {smartSuggestions.length > 0
          ? 'Our Global Search Indexer queried TVMaze, TMDB and the Encyclopedic Vault to find the closest matches:'
          : 'You can search the web by title to discover and download categories, plot synopses, and folder paths directly.'}
      </p>
    </div>

    {smartSuggestions.length > 0 && (
      <div className="max-w-2xl mx-auto space-y-2 text-left pt-2">
        <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Did you mean one of these titles?</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {smartSuggestions.map((s, i) => (
            <div
              key={i}
              onClick={() => onApplySuggestion(s)}
              className="p-3 bg-slate-950/90 border border-amber-500/30 hover:border-amber-400 rounded-xl flex items-center gap-3 transition cursor-pointer group shadow-sm"
            >
              {s.posterUrl ? (
                <img
                  src={s.posterUrl}
                  alt={s.title}
                  referrerPolicy="no-referrer"
                  className="w-10 h-14 object-cover rounded bg-slate-800 border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-10 h-14 rounded bg-amber-950/60 border border-amber-800/60 flex items-center justify-center text-amber-400 shrink-0">
                  {s.type === 'series' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="font-bold text-white text-xs group-hover:text-amber-300 transition truncate">
                  {s.title} {s.year ? `(${s.year})` : ''}
                </div>
                <div className="flex items-center gap-1.5 text-[9px] font-mono mt-0.5">
                  <span className="text-emerald-400 font-bold">{Math.round(s.confidence)}% Match</span>
                  <span className="text-slate-500">•</span>
                  <span className="text-slate-400 uppercase">{s.source}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onApplySuggestion(s);
                  }}
                  className="mt-1.5 text-[10px] text-amber-400 group-hover:text-amber-300 font-semibold underline"
                >
                  Load &ldquo;{s.title}&rdquo; →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    )}

    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
      <button
        onClick={onResetFilters}
        className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
      >
        Reset Filters
      </button>
      <button
        onClick={() => onSearchWeb(searchQuery || 'Severance')}
        className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-md shadow-indigo-600/30 cursor-pointer"
      >
        <Globe className="w-4 h-4" />
        <span>Search Web for &ldquo;{searchQuery || 'Title'}&rdquo;</span>
      </button>
    </div>
  </div>
);
