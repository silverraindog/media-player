import React from 'react';
import { Film, Loader2, Sparkles, Tv } from 'lucide-react';
import type { IndexerTelemetry, SmartSearchSuggestion } from '../../utils/globalSearchIndexer';

export interface SmartSearchSuggestionsBannerProps {
  indexerTelemetry: IndexerTelemetry;
  isSmartSearching: boolean;
  smartSuggestions: SmartSearchSuggestion[];
  searchQuery: string;
  onApplySuggestion: (suggestion: SmartSearchSuggestion) => void;
  onInspectSuggestion: (suggestion: SmartSearchSuggestion) => void;
}

export const SmartSearchSuggestionsBanner: React.FC<SmartSearchSuggestionsBannerProps> = ({
  indexerTelemetry,
  isSmartSearching,
  smartSuggestions,
  searchQuery,
  onApplySuggestion,
  onInspectSuggestion,
}) => (
  <>
    {/* Global Search & Discovery Indexer Status Bar */}
    <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400">
      <div className="flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
        <span className="font-semibold text-slate-300">Global Search &amp; Discovery Indexer</span>
        <span className="text-slate-500">•</span>
        <span className="font-mono text-slate-400">
          {indexerTelemetry.totalIndexedItems} indexed titles across TVMaze / TMDB / Local Vault
        </span>
      </div>
      <div className="flex items-center gap-2">
        {isSmartSearching && (
          <span className="flex items-center gap-1 text-indigo-400 font-mono text-[10px]">
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>Scanning alternate DBs...</span>
          </span>
        )}
        <span className="text-[10px] font-mono text-slate-500 hidden sm:inline">
          Aliases: {indexerTelemetry.totalAliases} | Latency: ~{indexerTelemetry.lastQueryTimeMs.toFixed(1)}ms
        </span>
      </div>
    </div>

    {/* Smart Search & Discovery "Did you mean?" Suggestion Banner */}
    {smartSuggestions.length > 0 && searchQuery.trim().length > 0 && (
      <div className="bg-gradient-to-r from-indigo-950/80 via-slate-900 to-purple-950/80 border border-indigo-500/50 rounded-2xl p-4 space-y-3 shadow-xl shadow-indigo-950/20">
        <div className="flex items-center justify-between pb-2 border-b border-indigo-800/40">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
            <h4 className="text-xs font-bold text-white">Smart Search &amp; Discovery Suggestions</h4>
            <span className="px-2 py-0.5 rounded-full bg-indigo-900/70 text-indigo-200 text-[10px] font-mono border border-indigo-600/40">
              TVMaze / TMDB Fallback
            </span>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {smartSuggestions.length} match{smartSuggestions.length > 1 ? 'es' : ''} found
          </span>
        </div>

        <div className="space-y-2">
          <div className="text-xs text-indigo-200 flex items-center gap-1">
            <span>💡 Did you mean:</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {smartSuggestions.map((s, idx) => (
              <div
                key={idx}
                className="p-3 bg-slate-950/80 border border-indigo-800/50 hover:border-indigo-400 rounded-xl space-y-2 transition shadow-sm group cursor-pointer"
                onClick={() => onApplySuggestion(s)}
              >
                <div className="flex items-start gap-2.5">
                  {s.posterUrl ? (
                    <img
                      src={s.posterUrl}
                      alt={s.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-14 object-cover rounded bg-slate-800 border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-14 rounded bg-indigo-950 border border-indigo-800/60 flex items-center justify-center text-indigo-400 shrink-0">
                      {s.type === 'series' ? <Tv className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-white text-xs group-hover:text-indigo-300 transition truncate">
                        {s.title}
                      </span>
                      {s.year && (
                        <span className="text-[11px] text-slate-400 font-mono">
                          ({s.year})
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap text-[9px] font-mono">
                      <span className="px-1.5 py-0.2 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/50 font-bold">
                        {Math.round(s.confidence)}% Match
                      </span>
                      <span className="px-1.5 py-0.2 rounded bg-slate-900 text-slate-300 border border-slate-700 uppercase">
                        {s.source}
                      </span>
                      {s.matchedAlias && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-700/50">
                          Alias: {s.matchedAlias}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {s.overview && (
                  <p className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
                    {s.overview}
                  </p>
                )}

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800/60 text-[10px]">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onApplySuggestion(s);
                    }}
                    className="flex-1 py-1 px-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition text-center cursor-pointer"
                  >
                    Select &ldquo;{s.title}&rdquo;
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectSuggestion(s);
                    }}
                    className="py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium transition cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )}
  </>
);
