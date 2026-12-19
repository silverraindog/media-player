import React from 'react';
import { RotateCw, Zap } from 'lucide-react';

export interface SambaScanProgressInfo {
  count: number;
  currentItem?: string;
  percentage: number;
  phase?: string;
  phaseDescription?: string;
  speed?: number;
}

export interface SambaSyncProgressBannerProps {
  isSyncing: boolean;
  isQuickSyncing: boolean;
  isImporting: boolean;
  isSafeScan: boolean;
  scanProgress: SambaScanProgressInfo | null;
}

export const SambaSyncProgressBanner: React.FC<SambaSyncProgressBannerProps> = ({
  isSyncing,
  isQuickSyncing,
  isImporting,
  isSafeScan,
  scanProgress,
}) => (
  <div className="bg-gradient-to-br from-slate-900/95 via-indigo-950/70 to-slate-900/95 border border-indigo-500/40 rounded-2xl p-5 shadow-2xl shadow-indigo-950/50 space-y-4 backdrop-blur-md animate-in fade-in slide-in-from-top-2 duration-200">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative p-2.5 rounded-xl bg-indigo-600/20 border border-indigo-500/30 text-indigo-400 shrink-0">
          <RotateCw className="w-5 h-5 animate-spin" />
          <span className="absolute -top-1 -right-1 flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500 border border-slate-900"></span>
          </span>
        </div>
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-white text-sm tracking-tight">
              {isQuickSyncing
                ? 'QuickSync: Traversing Top-Level Directories...'
                : isImporting
                ? 'Importing Media & Generating Artwork...'
                : isSafeScan
                ? 'Safe Scan: Fast Directory Traversal...'
                : 'Deep Scanning Samba Network Share...'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-mono text-[10px] font-semibold">
              {scanProgress?.phase === 'completed'
                ? 'Complete'
                : scanProgress?.phase === 'indexing'
                ? 'Indexing Media'
                : 'Live Discovery Active'}
            </span>
          </div>
          <div className="text-[11px] text-slate-400 truncate max-w-lg flex items-center gap-1.5 font-mono">
            <span className="text-slate-500">Discovering:</span>
            <span className="text-emerald-300 truncate" title={scanProgress?.currentItem || 'Traversing network folders...'}>
              {scanProgress?.currentItem || 'Traversing network folders...'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center sm:items-end justify-between sm:justify-end gap-4 shrink-0 font-mono">
        {scanProgress?.speed !== undefined && scanProgress.speed > 0 && (
          <div className="hidden md:flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/80 border border-indigo-500/30 text-[11px] text-indigo-300 shadow-xs">
            <Zap className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            <span>{scanProgress.speed.toLocaleString()} files/s</span>
          </div>
        )}
        <div className="text-right space-y-0.5">
          <div className="flex items-baseline gap-1.5 justify-end">
            <span className="text-lg font-black text-emerald-400 tracking-tight">
              {(scanProgress?.percentage ?? (isSyncing ? 50 : 0)).toFixed(1)}%
            </span>
            <span className="text-[10px] text-slate-500 uppercase font-semibold">Complete</span>
          </div>
          <span className="text-[11px] text-slate-400 block">
            <strong className="text-white font-bold">{scanProgress?.count.toLocaleString() ?? 0}</strong> files discovered
          </span>
        </div>
      </div>
    </div>

    <div className="space-y-1.5">
      <div className="w-full bg-slate-950 rounded-full h-3.5 overflow-hidden border border-indigo-500/30 p-0.5 relative shadow-inner shadow-black/80">
        <div
          className="bg-gradient-to-r from-indigo-500 via-teal-400 to-emerald-400 h-full rounded-full transition-all duration-300 ease-out shadow-lg shadow-emerald-500/30 relative"
          style={{
            width: `${Math.min(100, Math.max(3, scanProgress?.percentage ?? (isSyncing ? 40 : 0)))}%`,
          }}
        >
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent animate-shimmer opacity-75 rounded-full" />
          <div className="absolute right-0 top-0 bottom-0 w-2.5 bg-white rounded-full shadow-[0_0_10px_rgba(52,211,153,1)]" />
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
        <span>0% Start</span>
        <span className="text-indigo-400/80">
          {scanProgress?.phaseDescription || 'Real-time filesystem pipeline'}
        </span>
        <span>100% Synced</span>
      </div>
    </div>
  </div>
);
