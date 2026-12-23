import React from 'react';
import { Activity, AlertCircle, Film as FilmIcon } from 'lucide-react';
import { ApiLogEntry } from '../../utils/apiDebuggerService';

export interface DebuggerRequestListProps {
  filteredLogs: ApiLogEntry[];
  selectedLogId: string | null;
  onSelectLog: (id: string) => void;
  searchQuery: string;
  onRunDiagnostic: () => void;
}

export const DebuggerRequestList: React.FC<DebuggerRequestListProps> = ({
  filteredLogs,
  selectedLogId,
  onSelectLog,
  searchQuery,
  onRunDiagnostic,
}) => {
  return (
    <div className="w-full sm:w-5/12 lg:w-4/12 border-r border-slate-800 flex flex-col bg-slate-900/50">
      <div className="px-3 py-2 bg-slate-950/60 border-b border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex justify-between items-center">
        <span>Captured Requests ({filteredLogs.length})</span>
        <span className="text-slate-500 lowercase font-normal">click to inspect</span>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs flex flex-col items-center">
            <Activity className="w-8 h-8 mb-2 opacity-30 text-indigo-400" />
            <p className="font-semibold text-slate-400">No requests captured</p>
            <p className="mt-1 text-slate-500">
              {searchQuery
                ? 'No requests match your search criteria.'
                : 'Interact with media search or click "Test \'24\' Resolution".'}
            </p>
            <button
              onClick={onRunDiagnostic}
              className="mt-3 px-3 py-1 bg-indigo-600/80 hover:bg-indigo-600 text-white rounded text-xs transition-colors cursor-pointer"
            >
              Run '24' Series Diagnostic Now
            </button>
          </div>
        ) : (
          filteredLogs.map((log) => {
            const isSelected = selectedLogId === log.id;
            const isStatus2xx = log.status >= 200 && log.status < 300 && log.responseType !== 'html';
            const isHtmlFallback = log.errorType === 'redirect_html_fallback';
            const is404 = log.status === 404;
            const is5xx = log.status >= 500;

            return (
              <div
                key={log.id}
                id={`log-entry-${log.id}`}
                onClick={() => onSelectLog(log.id)}
                className={`px-3 py-2.5 cursor-pointer text-xs transition-colors relative ${
                  isSelected
                    ? 'bg-indigo-950/40 border-l-4 border-indigo-500'
                    : 'hover:bg-slate-800/50 border-l-4 border-transparent'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <div className="flex items-center space-x-1.5">
                    {/* Method Badge */}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                        log.method === 'GET'
                          ? 'bg-blue-500/20 text-blue-300'
                          : log.method === 'POST'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-purple-500/20 text-purple-300'
                      }`}
                    >
                      {log.method}
                    </span>

                    {/* Status Badge */}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold flex items-center gap-0.5 ${
                        isStatus2xx
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : isHtmlFallback
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : is404
                          ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                          : is5xx
                          ? 'bg-rose-600/30 text-rose-300 font-bold'
                          : 'bg-slate-700 text-slate-300'
                      }`}
                    >
                      {log.status === 0 ? 'FAIL' : log.status}
                      {isHtmlFallback && ' [HTML]'}
                    </span>

                    {/* Response type badge */}
                    <span className="text-[10px] text-slate-500 font-mono">
                      {log.responseType}
                    </span>
                  </div>

                  {/* Duration & Timestamp */}
                  <div className="flex items-center space-x-1.5 text-[10px] text-slate-500 font-mono shrink-0">
                    <span className={log.durationMs > 1000 ? 'text-amber-400' : ''}>
                      {log.durationMs}ms
                    </span>
                    <span>•</span>
                    <span>{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                  </div>
                </div>

                {/* URL path preview */}
                <div className="font-mono text-[11px] text-slate-300 truncate" title={log.url}>
                  {log.url.replace(/^https?:\/\/[^/]+/, '') || log.url}
                </div>

                {/* Target / Error preview info pills */}
                <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                  {log.queryTarget && (
                    <span className="px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-300 text-[10px] font-mono truncate max-w-[200px]">
                      Target: "{log.queryTarget}"
                    </span>
                  )}

                  {log.isFailed && (
                    <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 text-[10px] font-semibold flex items-center gap-1">
                      <AlertCircle className="w-2.5 h-2.5" />
                      {log.errorType === 'redirect_html_fallback'
                        ? 'HTML SPA Fallback'
                        : log.status === 404
                        ? '404 Not Found'
                        : log.status >= 500
                        ? '500 Server Error'
                        : log.errorMessage || 'Failed'}
                    </span>
                  )}

                  {log.category === 'metadata-secondary' && !log.isFailed && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                      TVMaze Resolved
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
