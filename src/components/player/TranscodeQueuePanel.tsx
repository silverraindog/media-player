import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Activity, ArrowUpCircle, RefreshCw, X, Cpu, Trash2 } from 'lucide-react';
import { resolveBackendUrl } from '../../lib/api';

export interface TranscodeQueueItem {
  sessionId: string;
  mediaId: string;
  fileName: string;
  filePath: string;
  preset: string;
  hwaccel: string;
  priority: string;
  segmentCount: number;
  encodedSeconds: number;
  totalDuration: number;
  progressPercent: number;
  createdAt: number;
  status: string;
}

export interface FfmpegDiagnosticsInfo {
  available: boolean;
  ffmpegPath?: string;
  ffprobePath?: string;
  version?: string;
  hwAccels?: string[];
  error?: string;
}

interface TranscodeQueuePanelProps {
  compact?: boolean;
  onClose?: () => void;
}

export const TranscodeQueuePanel: React.FC<TranscodeQueuePanelProps> = ({ compact = false, onClose }) => {
  const prefersReducedMotion = useReducedMotion();
  const [queue, setQueue] = useState<TranscodeQueueItem[]>([]);
  const [ffmpegDiag, setFfmpegDiag] = useState<FfmpegDiagnosticsInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [queueRes, diagRes] = await Promise.all([
        fetch(resolveBackendUrl('/api/media/transcode/queue')),
        fetch(resolveBackendUrl('/api/media/diagnostics/ffmpeg')),
      ]);
      if (queueRes.ok) {
        const qData = await queueRes.json();
        setQueue(Array.isArray(qData.queue) ? qData.queue : []);
      } else {
        throw new Error(`Queue check returned HTTP ${queueRes.status}`);
      }
      if (diagRes.ok) {
        const dData = await diagRes.json();
        setFfmpegDiag(dData as FfmpegDiagnosticsInfo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach transcode service');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus(false);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void loadStatus(true);
    }, 4000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  const handlePrioritize = async (sessionId: string) => {
    setBusySessionId(sessionId);
    try {
      const res = await fetch(
        resolveBackendUrl(`/api/media/transcode/queue/${encodeURIComponent(sessionId)}/prioritize`),
        { method: 'POST' }
      );
      if (!res.ok) throw new Error(`Prioritize failed (HTTP ${res.status})`);
      await loadStatus(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to prioritize job');
    } finally {
      setBusySessionId(null);
    }
  };

  const handleCancel = async (sessionId: string) => {
    setBusySessionId(sessionId);
    try {
      const res = await fetch(
        resolveBackendUrl(`/api/media/transcode/queue/${encodeURIComponent(sessionId)}/cancel`),
        { method: 'POST' }
      );
      if (!res.ok) throw new Error(`Cancel failed (HTTP ${res.status})`);
      await loadStatus(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel job');
    } finally {
      setBusySessionId(null);
    }
  };

  return (
    <div
      className={
        compact
          ? 'bg-slate-950/95 backdrop-blur-2xl border border-cyan-500/35 rounded-2xl shadow-2xl p-4 w-80 max-w-[92vw] text-slate-100 space-y-3'
          : 'bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4 text-slate-100'
      }
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <h4 className="font-bold text-sm">Transcode Queue &amp; FFmpeg</h4>
        </div>
        <div className="flex items-center gap-1.5">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
            onClick={() => void loadStatus(false)}
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
            title="Refresh queue status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
          </motion.button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title="Close drawer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {ffmpegDiag && (
        <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-2 font-mono">
          <span className="flex items-center gap-1.5 text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
            <span>FFmpeg</span>
          </span>
          <span className={ffmpegDiag.available ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
            {ffmpegDiag.available ? 'Available' : 'Unavailable'}
          </span>
        </div>
      )}

      {error && (
        <div className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-700/40 rounded-lg px-2.5 py-2">
          {error}
        </div>
      )}

      <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
        <AnimatePresence initial={false}>
          {queue.length === 0 ? (
            <motion.p
              key="queue-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-xs text-slate-500 bg-slate-950/60 border border-slate-800/80 rounded-xl px-3 py-3 text-center"
            >
              No active HLS transcode sessions.
            </motion.p>
          ) : (
            queue.map((item) => {
              const isBusy = busySessionId === item.sessionId;
              return (
                <motion.div
                  key={item.sessionId}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{item.fileName}</p>
                      <p className="text-[10px] font-mono text-slate-400">
                        {item.preset} • {item.hwaccel} • {item.segmentCount} segs
                      </p>
                    </div>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-mono uppercase shrink-0 ${
                        item.priority === 'high'
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>

                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-indigo-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(2, item.progressPercent))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono text-slate-400">
                      {item.progressPercent}% • {item.status}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {item.priority !== 'high' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePrioritize(item.sessionId)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-600/20 hover:bg-amber-600/35 text-amber-300 border border-amber-500/30 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <ArrowUpCircle className="w-3 h-3" />
                          <span>Boost</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCancel(item.sessionId)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600/20 hover:bg-rose-600/35 text-rose-300 border border-rose-500/30 disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
