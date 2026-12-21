import React from 'react';
import {
  Terminal,
  Search,
  Film,
  Copy,
  Check,
  Download,
  Trash2,
  AlertOctagon,
  AlertTriangle,
} from 'lucide-react';
import type { ConsoleLogEntry, ConsoleLogLevel, ConsoleLogCategory } from '../../types';

export interface ConsoleSystemLogStreamProps {
  filteredLogs: ConsoleLogEntry[];
  onlyShowFfmpegErrors: boolean;
  onToggleOnlyFfmpegErrors: () => void;
  totalFfmpegErrorsCount: number;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  selectedCategory: ConsoleLogCategory | 'all';
  onChangeCategory: (cat: ConsoleLogCategory | 'all') => void;
  selectedLevel: ConsoleLogLevel | 'all';
  onChangeLevel: (lvl: ConsoleLogLevel | 'all') => void;
  copied: boolean;
  onCopyLogs: () => void;
  onExportLogs: () => void;
  onClearLogs: () => void;
  expandedLogId: string | null;
  onToggleExpandLog: (id: string | null) => void;
  isFfmpegLog: (entry: ConsoleLogEntry | string) => boolean;
  isFfmpegErrorLine: (line: string) => boolean;
  isFfmpegWarnLine: (line: string) => boolean;
  logsEndRef: React.RefObject<HTMLDivElement | null>;
}

export const ConsoleSystemLogStream: React.FC<ConsoleSystemLogStreamProps> = ({
  filteredLogs,
  onlyShowFfmpegErrors,
  onToggleOnlyFfmpegErrors,
  totalFfmpegErrorsCount,
  searchQuery,
  onChangeSearchQuery,
  selectedCategory,
  onChangeCategory,
  selectedLevel,
  onChangeLevel,
  copied,
  onCopyLogs,
  onExportLogs,
  onClearLogs,
  expandedLogId,
  onToggleExpandLog,
  isFfmpegLog,
  isFfmpegErrorLine,
  isFfmpegWarnLine,
  logsEndRef,
}) => {
  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-slate-400" />
          <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
            System Log Stream ({filteredLogs.length})
          </h4>
          {onlyShowFfmpegErrors && (
            <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-600 text-[10px] font-mono font-bold flex items-center gap-1">
              <Film className="w-3 h-3 text-rose-400" />
              FFmpeg Errors Filter Active
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
            <input
              type="text"
              placeholder="Search logs..."
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1 text-xs text-slate-200 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={onToggleOnlyFfmpegErrors}
            title="Filter exclusively for FFmpeg transcode failures and decoding errors"
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              onlyShowFfmpegErrors
                ? 'bg-rose-600 text-white shadow-sm ring-1 ring-rose-400'
                : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>FFmpeg Errors</span>
            {totalFfmpegErrorsCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                  onlyShowFfmpegErrors
                    ? 'bg-white text-rose-700 font-bold'
                    : 'bg-rose-950 text-rose-300 border border-rose-800'
                }`}
              >
                {totalFfmpegErrorsCount}
              </span>
            )}
          </button>

          <select
            value={selectedCategory}
            onChange={(e) => onChangeCategory(e.target.value as ConsoleLogCategory | 'all')}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-300 focus:outline-none"
          >
            <option value="all">All Categories</option>
            <option value="Transcode">Transcode (FFmpeg)</option>
            <option value="Sync">Sync</option>
            <option value="Samba">Samba</option>
            <option value="Mount">Mount</option>
            <option value="Database">Database</option>
            <option value="Scanner">Scanner</option>
            <option value="System">System</option>
          </select>

          <select
            value={selectedLevel}
            onChange={(e) => onChangeLevel(e.target.value as ConsoleLogLevel | 'all')}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-300 focus:outline-none"
          >
            <option value="all">All Levels</option>
            <option value="error">Error</option>
            <option value="warn">Warn</option>
            <option value="info">Info</option>
            <option value="debug">Debug</option>
          </select>

          <button
            type="button"
            onClick={onCopyLogs}
            title="Copy filtered logs"
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={onExportLogs}
            title="Export logs JSON"
            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClearLogs}
            title="Clear all console logs and wipe FFmpeg transcode buffers for troubleshooting failed sessions"
            className="px-3 py-1 bg-rose-950/70 hover:bg-rose-900 border border-rose-700/80 text-rose-300 hover:text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      <div className="bg-slate-950 rounded-xl border border-slate-800/80 p-3 font-mono text-xs max-h-[300px] overflow-y-auto space-y-1.5">
        {filteredLogs.length === 0 ? (
          <div className="text-slate-600 text-center py-8 space-y-1">
            <Terminal className="w-6 h-6 mx-auto opacity-30 text-slate-500" />
            <p>No log messages found matching the selected filter.</p>
            {onlyShowFfmpegErrors && (
              <p className="text-[11px] text-slate-500">
                Zero FFmpeg errors recorded. If a playback transcode failed, start playback or toggle filter off.
              </p>
            )}
          </div>
        ) : (
          filteredLogs.map((log) => {
            const isFfmpeg = isFfmpegLog(log);
            const isFfmpegErr = isFfmpeg && (log.level === 'error' || isFfmpegErrorLine(log.message));
            const isFfmpegWarn =
              isFfmpeg && !isFfmpegErr && (log.level === 'warn' || isFfmpegWarnLine(log.message));
            const isErr = log.level === 'error' || isFfmpegErr;
            const isWarn = log.level === 'warn' || isFfmpegWarn;
            const isExpanded = expandedLogId === log.id;

            return (
              <div
                key={log.id}
                className={`rounded-lg transition ${
                  isFfmpegErr
                    ? 'bg-rose-950/70 border border-rose-600/70 border-l-4 border-l-rose-500 p-2 text-rose-100 shadow-md my-1'
                    : isFfmpegWarn
                      ? 'bg-amber-950/40 border border-amber-600/50 border-l-4 border-l-amber-500 p-1.5 text-amber-200 my-0.5'
                      : isErr
                        ? 'bg-rose-950/40 border border-rose-800/40 p-1 text-rose-300'
                        : isWarn
                          ? 'bg-amber-950/20 p-1 text-amber-300'
                          : 'py-0.5 px-1 text-slate-300 hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-start gap-2 leading-relaxed">
                  <span className="text-slate-500 shrink-0 text-[10px] pt-0.5">{log.timestamp}</span>

                  {isFfmpegErr ? (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider shrink-0 bg-rose-600 text-white flex items-center gap-1 shadow-sm">
                      <AlertOctagon className="w-3 h-3" />
                      FFMPEG ERROR
                    </span>
                  ) : isFfmpegWarn ? (
                    <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider shrink-0 bg-amber-500 text-slate-950 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      FFMPEG WARN
                    </span>
                  ) : (
                    <span
                      className={`text-[9px] px-1 rounded font-bold uppercase shrink-0 ${
                        isErr
                          ? 'bg-rose-950 text-rose-300'
                          : isWarn
                            ? 'bg-amber-950 text-amber-300'
                            : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {log.level}
                    </span>
                  )}

                  <span className="text-[10px] text-indigo-400 shrink-0 font-bold">[{log.category}]</span>
                  <span className={`break-all flex-1 ${isFfmpegErr ? 'font-semibold' : ''}`}>
                    {log.message}
                  </span>

                  {log.details && (
                    <button
                      type="button"
                      onClick={() => onToggleExpandLog(isExpanded ? null : log.id)}
                      className="text-[10px] text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-slate-800/60 shrink-0 cursor-pointer"
                    >
                      {isExpanded ? 'Hide' : 'Details'}
                    </button>
                  )}
                </div>

                {isExpanded && log.details && (
                  <div className="mt-2 p-2 bg-slate-950 rounded border border-slate-800 text-[11px] text-slate-300 font-mono overflow-x-auto">
                    <pre>
                      {typeof log.details === 'string'
                        ? log.details
                        : JSON.stringify(log.details, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={logsEndRef} />
      </div>
    </div>
  );
};
