import React from 'react';
import {
  Film,
  Play,
  Pause,
  RefreshCw,
  Trash2,
  AlertOctagon,
  AlertTriangle,
  Layers,
  Zap,
  Search,
} from 'lucide-react';

export interface ConsoleFfmpegMonitorTabProps {
  ffmpegLogs: string[];
  filteredFfmpegStreamLogs: string[];
  totalFfmpegErrorsCount: number;
  ffmpegActiveSessions: number;
  isFfmpegLoading: boolean;
  isFfmpegAutoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onRefreshLogs: () => void;
  onClearFfmpegLogs: () => void;
  transcodeQueue: any[];
  queueLoading: boolean;
  onRefreshQueue: () => void;
  onPrioritizeTask: (sessionId: string) => void;
  onCancelTask: (sessionId: string) => void;
  ffmpegSearchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  ffmpegViewMode: 'all' | 'errors' | 'warnings';
  onChangeViewMode: (mode: 'all' | 'errors' | 'warnings') => void;
  isFfmpegErrorLine: (line: string) => boolean;
  isFfmpegWarnLine: (line: string) => boolean;
  ffmpegLogsEndRef: React.RefObject<HTMLDivElement | null>;
}

export const ConsoleFfmpegMonitorTab: React.FC<ConsoleFfmpegMonitorTabProps> = ({
  ffmpegLogs,
  filteredFfmpegStreamLogs,
  totalFfmpegErrorsCount,
  ffmpegActiveSessions,
  isFfmpegLoading,
  isFfmpegAutoRefresh,
  onToggleAutoRefresh,
  onRefreshLogs,
  onClearFfmpegLogs,
  transcodeQueue,
  queueLoading,
  onRefreshQueue,
  onPrioritizeTask,
  onCancelTask,
  ffmpegSearchQuery,
  onChangeSearchQuery,
  ffmpegViewMode,
  onChangeViewMode,
  isFfmpegErrorLine,
  isFfmpegWarnLine,
  ffmpegLogsEndRef,
}) => {
  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400">
            <Film className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <span>FFmpeg Transcode Session &amp; Error Monitor</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  totalFfmpegErrorsCount > 0 ? 'bg-rose-500 animate-ping' : 'bg-emerald-500 animate-pulse'
                }`}
              />
            </h4>
            <p className="text-xs text-slate-400">
              Real-time inspection of on-the-fly HLS transcoding, video codec pipelines, and hardware acceleration errors
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleAutoRefresh}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              !isFfmpegAutoRefresh
                ? 'bg-amber-600/20 text-amber-300 border border-amber-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            {!isFfmpegAutoRefresh ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isFfmpegAutoRefresh ? 'Auto-Polling Active' : 'Auto-Polling Paused'}</span>
          </button>

          <button
            type="button"
            onClick={onRefreshLogs}
            disabled={isFfmpegLoading}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFfmpegLoading ? 'animate-spin text-rose-400' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={onClearFfmpegLogs}
            title="Wipe FFmpeg stderr log ring buffer for troubleshooting failed transcode sessions"
            className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-rose-950/50 cursor-pointer active:scale-95"
          >
            <Trash2 className="w-3.5 h-3.5 text-white" />
            <span>Clear Logs</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 space-y-1">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
            Captured Stderr Lines
          </span>
          <div className="text-lg font-bold text-white font-mono">{ffmpegLogs.length}</div>
          <p className="text-[10px] text-slate-500">Ring buffer capacity: 500 lines</p>
        </div>

        <div
          className={`p-3 rounded-xl border space-y-1 ${
            totalFfmpegErrorsCount > 0
              ? 'bg-rose-950/40 border-rose-600/60 ring-1 ring-rose-500/20'
              : 'bg-slate-950/70 border-slate-800/80'
          }`}
        >
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider flex items-center justify-between">
            <span>FFmpeg Errors</span>
            {totalFfmpegErrorsCount > 0 && <AlertOctagon className="w-3.5 h-3.5 text-rose-400 animate-bounce" />}
          </span>
          <div
            className={`text-lg font-bold font-mono ${
              totalFfmpegErrorsCount > 0 ? 'text-rose-400 font-extrabold' : 'text-slate-400'
            }`}
          >
            {totalFfmpegErrorsCount}
          </div>
          <p className="text-[10px] text-slate-500">
            {totalFfmpegErrorsCount > 0 ? 'Transcode failures detected' : 'Zero transcode errors recorded'}
          </p>
        </div>

        <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 space-y-1">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
            Active HLS Sessions
          </span>
          <div className="text-lg font-bold text-cyan-400 font-mono">{ffmpegActiveSessions}</div>
          <p className="text-[10px] text-slate-500">Concurrent live transcodes</p>
        </div>

        <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-3 space-y-1">
          <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
            Engine Status
          </span>
          <div
            className={`text-xs font-bold font-mono mt-1 ${
              totalFfmpegErrorsCount > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {totalFfmpegErrorsCount > 0 ? 'ATTENTION REQUIRED' : 'PIPELINE HEALTHY'}
          </div>
          <p className="text-[10px] text-slate-500">HLS MPEG-TS segmentation</p>
        </div>
      </div>

      {totalFfmpegErrorsCount > 0 && (
        <div className="bg-rose-950/60 border border-rose-500/60 rounded-xl p-4 shadow-lg flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <h5 className="text-xs font-bold text-rose-200 uppercase tracking-wider">
                Transcode Session Errors Highlighted Below
              </h5>
              <p className="text-xs text-rose-100 mt-0.5">
                FFmpeg encountered decoder/encoder stalls, non-monotonic timestamps, or invalid frames during streaming. Use &quot;Clear Logs&quot; below to purge prior errors before testing a revised stream session.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearFfmpegLogs}
            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Reset &amp; Clear Logs</span>
          </button>
        </div>
      )}

      <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 shadow-xl space-y-3">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Layers className="w-4 h-4" />
            </div>
            <h5 className="text-xs font-bold text-white uppercase tracking-wider">
              Transcode Queue &amp; Active Tasks ({transcodeQueue.length})
            </h5>
          </div>
          <button
            type="button"
            onClick={onRefreshQueue}
            disabled={queueLoading}
            className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${queueLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        <div className="space-y-2.5">
          {transcodeQueue.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs font-mono">
              No active FFmpeg transcode tasks in queue. Start video playback to initiate on-the-fly HLS transcoding.
            </div>
          ) : (
            transcodeQueue.map((task) => {
              const isHighPriority = task.priority === 'high';
              return (
                <div
                  key={task.sessionId}
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                    isHighPriority
                      ? 'bg-amber-950/30 border-amber-500/50 ring-1 ring-amber-500/20'
                      : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-xs truncate max-w-md" title={task.fileName}>
                        🎬 {task.fileName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                          isHighPriority
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-indigo-950 text-indigo-300 border border-indigo-800/60'
                        }`}
                      >
                        {isHighPriority ? '⚡ High Priority' : 'Normal'}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-400 border border-slate-800 text-[10px] font-mono">
                        {task.preset}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-400 font-mono truncate" title={task.filePath}>
                      {task.filePath}
                    </div>

                    <div className="space-y-1 pt-1">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-300">
                          Progress: <strong className="text-emerald-400">{task.progressPercent}%</strong>
                        </span>
                        <span className="text-slate-500">
                          Segments: {task.segmentCount} ({task.encodedSeconds}s /{' '}
                          {task.totalDuration ? `${Math.round(task.totalDuration)}s` : 'Live'})
                        </span>
                      </div>
                      <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isHighPriority
                              ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                              : 'bg-gradient-to-r from-indigo-500 to-cyan-500'
                          }`}
                          style={{ width: `${task.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                    {!isHighPriority && (
                      <button
                        type="button"
                        onClick={() => onPrioritizeTask(task.sessionId)}
                        className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                        title="Boost task scheduling priority"
                      >
                        <Zap className="w-3.5 h-3.5 text-amber-400" />
                        <span>Prioritize</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCancelTask(task.sessionId)}
                      className="px-3 py-1.5 bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-700/80 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm"
                      title="Terminate transcode process and delete segment files"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search FFmpeg logs by keyword, codec, segment, or error..."
            value={ffmpegSearchQuery}
            onChange={(e) => onChangeSearchQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => onChangeViewMode('all')}
            className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
              ffmpegViewMode === 'all'
                ? 'bg-indigo-600 text-white font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All Output ({ffmpegLogs.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('errors')}
            className={`px-3 py-1 rounded-lg font-medium transition flex items-center gap-1 cursor-pointer ${
              ffmpegViewMode === 'errors'
                ? 'bg-rose-600 text-white font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <AlertOctagon className="w-3 h-3 text-rose-400" />
            <span>Errors Only ({totalFfmpegErrorsCount})</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('warnings')}
            className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
              ffmpegViewMode === 'warnings'
                ? 'bg-amber-600 text-white font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Warnings &amp; Errors
          </button>
        </div>
      </div>

      <div className="bg-slate-950 rounded-xl border border-slate-800/90 overflow-hidden font-mono text-xs">
        <div className="bg-slate-900/80 px-4 py-2 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-semibold">
          <span className="w-12 text-right pr-2">#</span>
          <span className="flex-1">FFmpeg Process Stderr / Event Log Stream</span>
          <span className="w-28 text-right">Severity</span>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-900/60 p-2 space-y-1">
          {filteredFfmpegStreamLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-500 space-y-2">
              <Film className="w-8 h-8 mx-auto opacity-30 text-rose-400" />
              <p>No FFmpeg logs captured matching the current filter.</p>
              <p className="text-[11px] text-slate-600">
                Play a video in the HLSPlayer to spawn FFmpeg transcoding or adjust your filter above.
              </p>
            </div>
          ) : (
            filteredFfmpegStreamLogs.map((line, idx) => {
              const isErr = isFfmpegErrorLine(line);
              const isWarn = isFfmpegWarnLine(line);
              return (
                <div
                  key={`ffmpeg-line-${idx}`}
                  className={`px-3 py-1.5 rounded-lg flex items-start gap-3 transition ${
                    isErr
                      ? 'bg-rose-950/70 border border-rose-600/70 text-rose-100 shadow-sm'
                      : isWarn
                        ? 'bg-amber-950/40 border border-amber-600/40 text-amber-200'
                        : 'text-slate-300 hover:bg-slate-900/50'
                  }`}
                >
                  <span className="w-10 text-[10px] text-slate-600 font-mono shrink-0 text-right select-none pt-0.5">
                    #{idx + 1}
                  </span>

                  <div className="flex-1 font-mono text-xs break-all leading-relaxed flex items-start gap-2">
                    {isErr && <AlertOctagon className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />}
                    {isWarn && !isErr && (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    )}
                    <span>{line}</span>
                  </div>

                  <div className="shrink-0 text-right">
                    {isErr ? (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold text-[9px] uppercase tracking-wider shadow-sm">
                        ERROR
                      </span>
                    ) : isWarn ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold text-[9px] uppercase">
                        WARN
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px] uppercase">
                        INFO
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={ffmpegLogsEndRef} />
        </div>
      </div>
    </div>
  );
};
