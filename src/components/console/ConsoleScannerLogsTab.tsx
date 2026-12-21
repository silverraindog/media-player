import React from 'react';
import {
  Activity,
  Play,
  Pause,
  Trash2,
  Search,
  Terminal,
  Folder,
  FileText,
  ShieldAlert,
} from 'lucide-react';
import type { ScannerProgressLogItem } from './ConsoleScanVisualizers';

export interface ConsoleScannerLogsTabProps {
  isScannerPaused: boolean;
  onTogglePause: () => void;
  onClear: () => void;
  scannerFilterQuery: string;
  onChangeFilterQuery: (q: string) => void;
  totalScannedCounter: number;
  accessBarrierCount: number;
  filteredScannerLogs: ScannerProgressLogItem[];
  onInspectBarrier: (errorMessage: string) => void;
  scannerLogsEndRef: React.RefObject<HTMLDivElement | null>;
}

export const ConsoleScannerLogsTab: React.FC<ConsoleScannerLogsTabProps> = ({
  isScannerPaused,
  onTogglePause,
  onClear,
  scannerFilterQuery,
  onChangeFilterQuery,
  totalScannedCounter,
  accessBarrierCount,
  filteredScannerLogs,
  onInspectBarrier,
  scannerLogsEndRef,
}) => {
  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <span>Rust Backend [Scanner] Progress Stream</span>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </h4>
            <p className="text-xs text-slate-400">
              Live file-by-file traversal records emitted by{' '}
              <code className="text-cyan-300 font-mono">perform_fast_scan</code> and{' '}
              <code className="text-cyan-300 font-mono">scan_and_import_volumes</code>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePause}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
              isScannerPaused
                ? 'bg-amber-600/20 text-amber-300 border border-amber-500/30'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
            }`}
          >
            {isScannerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{isScannerPaused ? 'Resume Stream' : 'Pause Stream'}</span>
          </button>

          <button
            type="button"
            onClick={onClear}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Filter scanner logs by path or error..."
            value={scannerFilterQuery}
            onChange={(e) => onChangeFilterQuery(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span>
            Total Discovered: <strong className="text-white font-mono">{totalScannedCounter}</strong>
          </span>
          <span className="text-slate-600">|</span>
          <span>
            Barriers:{' '}
            <strong className={accessBarrierCount > 0 ? 'text-rose-400 font-mono' : 'text-slate-400 font-mono'}>
              {accessBarrierCount}
            </strong>
          </span>
        </div>
      </div>

      <div className="bg-slate-950 rounded-xl border border-slate-800/90 overflow-hidden font-mono text-xs">
        <div className="bg-slate-900/80 px-4 py-2 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-semibold">
          <span className="w-16">Item #</span>
          <span className="w-24">Time</span>
          <span className="flex-1">Traversed Path</span>
          <span className="w-28 text-right">Status / Error Code</span>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-900/60 p-1">
          {filteredScannerLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-500 space-y-2">
              <Terminal className="w-8 h-8 mx-auto opacity-30" />
              <p>No scanner progress events recorded yet.</p>
              <p className="text-[11px] text-slate-600">
                Click "Trigger Sync" or scan your Samba share to watch real-time file traversal.
              </p>
            </div>
          ) : (
            filteredScannerLogs.map((item) => (
              <div
                key={item.id}
                className={`px-3 py-2 flex items-center gap-3 transition hover:bg-slate-900/50 ${
                  item.status === 'permission_denied' || item.status === 'access_barrier'
                    ? 'bg-rose-950/30 text-rose-200'
                    : 'text-slate-300'
                }`}
              >
                <span className="w-16 text-[10px] text-slate-500 font-mono shrink-0">
                  #{item.itemNumber}
                </span>
                <span className="w-24 text-[10px] text-slate-500 shrink-0">{item.timestamp}</span>
                <div className="flex-1 flex items-center gap-2 truncate">
                  {item.isDir ? (
                    <Folder className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate" title={item.rawPath}>
                    {item.sanitizedPath || item.rawPath}
                  </span>
                </div>

                <div className="shrink-0 text-right">
                  {item.systemErrorCode ? (
                    <button
                      type="button"
                      onClick={() => onInspectBarrier(`${item.systemErrorCode} at ${item.rawPath}`)}
                      className="px-2 py-0.5 rounded bg-rose-950 border border-rose-700 text-rose-300 text-[10px] font-bold hover:bg-rose-900 transition flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldAlert className="w-3 h-3 text-rose-400" />
                      <span>{item.systemErrorCode}</span>
                    </button>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/40 text-emerald-400 text-[10px]">
                      OK
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={scannerLogsEndRef} />
        </div>
      </div>
    </div>
  );
};
