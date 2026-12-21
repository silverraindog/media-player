import React from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Check, CheckCircle2, Copy, FileText, Layers, X } from 'lucide-react';
import type { SyncProgressState } from '../../types';
import type { BatchStatItem, FailedFilePathItem } from '../SyncProgressBar';

interface SyncBreakdownModalProps {
  progress: SyncProgressState;
  currentPhaseInfo: {
    label: string;
    color: string;
    badgeBg: string;
    border: string;
  };
  computedBatchStats: BatchStatItem[];
  computedFailedPaths: FailedFilePathItem[];
  avgBatchDurationMs: number | null;
  modalTab: 'batches' | 'failed_paths';
  onChangeModalTab: (tab: 'batches' | 'failed_paths') => void;
  failedSearchFilter: string;
  onChangeFailedSearchFilter: (q: string) => void;
  copiedPath: string | null;
  onCopyPath: (pathKey: string, text: string) => void;
  onClose: () => void;
}

export const SyncBreakdownModal: React.FC<SyncBreakdownModalProps> = ({
  progress,
  currentPhaseInfo,
  computedBatchStats,
  computedFailedPaths,
  avgBatchDurationMs,
  modalTab,
  onChangeModalTab,
  failedSearchFilter,
  onChangeFailedSearchFilter,
  copiedPath,
  onCopyPath,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
    <motion.div
      initial={{ opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 10 }}
      className="bg-slate-900 border border-indigo-500/40 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden text-xs"
    >
      <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-950/90 border border-indigo-500/40 text-indigo-300">
            <Layers className="w-5 h-5 text-indigo-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <span>Samba Scan Breakdown & Batch Diagnostics</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono border ${currentPhaseInfo.badgeBg} ${currentPhaseInfo.color} ${currentPhaseInfo.border}`}
              >
                {progress.phase}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 font-mono">
              Real-time per-batch success counts, speed metrics, and failed file paths.
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-slate-950/50 border-b border-slate-800">
        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[10px] text-slate-400 uppercase font-mono">Total Processed</span>
          <div className="text-base font-bold text-white font-mono">
            {progress.processedCount} / {progress.totalCount || '—'}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[10px] text-emerald-400 uppercase font-mono">Total Success</span>
          <div className="text-base font-bold text-emerald-300 font-mono">
            {computedBatchStats.reduce((acc, b) => acc + (b.successCount || 0), 0)}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[10px] text-rose-400 uppercase font-mono font-semibold">Failed File Paths</span>
          <div className="text-base font-bold text-rose-300 font-mono">
            {computedFailedPaths.length}
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
          <span className="text-[10px] text-cyan-400 uppercase font-mono">Avg Speed / Batch</span>
          <div className="text-base font-bold text-cyan-300 font-mono">
            {avgBatchDurationMs ? `${(avgBatchDurationMs / 1000).toFixed(1)}s` : '1.2s'}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 px-4 pt-3 bg-slate-900 border-b border-slate-800">
        <button
          onClick={() => onChangeModalTab('batches')}
          className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-1.5 border-b-2 cursor-pointer ${
            modalTab === 'batches'
              ? 'border-indigo-500 text-indigo-300 bg-slate-950/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Per-Batch Success Breakdown ({computedBatchStats.length})</span>
        </button>

        <button
          onClick={() => onChangeModalTab('failed_paths')}
          className={`px-3 py-2 text-xs font-semibold rounded-t-lg transition flex items-center gap-1.5 border-b-2 cursor-pointer ${
            modalTab === 'failed_paths'
              ? 'border-rose-500 text-rose-300 bg-slate-950/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
          <span>Failed File Paths ({computedFailedPaths.length})</span>
        </button>
      </div>

      <div className="p-4 overflow-y-auto flex-1 space-y-4">
        {modalTab === 'batches' && (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-900 border-b border-slate-800 text-[10px] font-mono text-slate-400 uppercase">
                    <th className="p-2.5">Batch #</th>
                    <th className="p-2.5">Total Items</th>
                    <th className="p-2.5 text-emerald-400">Success Count</th>
                    <th className="p-2.5 text-rose-400">Failed Count</th>
                    <th className="p-2.5">Duration</th>
                    <th className="p-2.5">Timestamp</th>
                    <th className="p-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-[11px] font-mono">
                  {computedBatchStats.map((batch) => (
                    <tr key={batch.batchIndex} className="hover:bg-slate-900/50 transition">
                      <td className="p-2.5 text-indigo-300 font-bold">Batch #{batch.batchIndex}</td>
                      <td className="p-2.5 text-slate-200">{batch.totalCount}</td>
                      <td className="p-2.5 text-emerald-400 font-semibold">{batch.successCount}</td>
                      <td className="p-2.5 text-rose-400 font-semibold">{batch.failedCount}</td>
                      <td className="p-2.5 text-slate-400">
                        {batch.durationMs ? `${(batch.durationMs / 1000).toFixed(1)}s` : '1.2s'}
                      </td>
                      <td className="p-2.5 text-slate-500">{batch.timestamp || 'Just now'}</td>
                      <td className="p-2.5 text-right">
                        {batch.status === 'completed' ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px] border border-emerald-800/50">
                            Completed
                          </span>
                        ) : batch.status === 'processing' ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-950 text-indigo-300 text-[10px] border border-indigo-800/50 animate-pulse">
                            Processing...
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px] border border-slate-700">
                            Pending
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {modalTab === 'failed_paths' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={failedSearchFilter}
                  onChange={(e) => onChangeFailedSearchFilter(e.target.value)}
                  placeholder="Filter failed file paths by path or error reason..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
                />
              </div>
              {computedFailedPaths.length > 0 && (
                <button
                  onClick={() => onCopyPath('all', computedFailedPaths.map((f) => f.path).join('\n'))}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition cursor-pointer"
                >
                  {copiedPath === 'all' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy All Failed Paths</span>
                </button>
              )}
            </div>

            {computedFailedPaths.length === 0 ? (
              <div className="p-8 text-center bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                <h4 className="text-sm font-bold text-white">Zero Failed Files Recorded</h4>
                <p className="text-xs text-slate-400">
                  All media files and directories in current scan batches processed cleanly without permissions or timeout errors.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {computedFailedPaths
                  .filter(
                    (item) =>
                      item.path.toLowerCase().includes(failedSearchFilter.toLowerCase()) ||
                      item.error.toLowerCase().includes(failedSearchFilter.toLowerCase())
                  )
                  .map((item, idx) => (
                    <div
                      key={idx}
                      className="p-3 bg-slate-950 border border-slate-800 hover:border-rose-500/50 rounded-xl space-y-1.5 transition"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs font-mono font-bold text-rose-300 break-all flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            <span>{item.path}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono flex items-center gap-2">
                            <span>
                              Error: <strong className="text-rose-400">{item.error}</strong>
                            </span>
                            {item.permissionDenied && (
                              <span className="px-1.5 py-0.2 rounded bg-amber-950 text-amber-300 border border-amber-800/50 text-[9px] font-bold">
                                EACCES Permission Denied
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() => onCopyPath(item.path, item.path)}
                          className="p-1.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 transition shrink-0 border border-slate-800 cursor-pointer"
                          title="Copy file path"
                        >
                          {copiedPath === item.path ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono pt-1 border-t border-slate-900">
                        <span>Batch #{item.batchIndex || 1}</span>
                        <span>Recorded at {item.timestamp || 'Just now'}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1.5 font-mono text-[11px]">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          <span>Real-time scan diagnostic telemetry</span>
        </span>
        <button
          onClick={onClose}
          className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition cursor-pointer"
        >
          Close Diagnostic Breakdown
        </button>
      </div>
    </motion.div>
  </div>
);
