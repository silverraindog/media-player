import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Languages, FileText, CheckCircle2, Loader2, Sparkles, Search, AlertCircle, X, ShieldCheck } from 'lucide-react';
import { MediaMetadata, SambaShareNode } from '../types';
import { matchMediaSubtitlesOnDisk, MediaSubtitleScanResult } from '../utils/subtitleScanner';

interface BulkSubtitlesModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaLibrary: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  watchedItemsMap: Record<string, { isCompleted: boolean; progress: number }>;
  onSubtitlesFetched?: () => void;
}

export const BulkSubtitlesModal: React.FC<BulkSubtitlesModalProps> = ({
  isOpen,
  onClose,
  mediaLibrary,
  sambaTree = [],
  watchedItemsMap,
  onSubtitlesFetched,
}) => {
  const [scanStep, setScanStep] = useState<'idle' | 'scanning' | 'complete'>('idle');
  const [progressCount, setProgressCount] = useState(0);
  const [scanResults, setScanResults] = useState<MediaSubtitleScanResult[]>([]);

  if (!isOpen) return null;

  const unwatchedItems = mediaLibrary.filter((media) => {
    const watchInfo = watchedItemsMap[media.id] || watchedItemsMap[media.title.toLowerCase()];
    return !watchInfo?.isCompleted;
  });

  const handleStartSubtitleAudit = async () => {
    setScanStep('scanning');
    setProgressCount(0);
    setScanResults([]);

    const chunkSize = 25;
    const accumulated: MediaSubtitleScanResult[] = [];
    for (let i = 0; i < unwatchedItems.length; i += chunkSize) {
      const slice = unwatchedItems.slice(i, i + chunkSize);
      const batchResults = matchMediaSubtitlesOnDisk(slice, sambaTree);
      accumulated.push(...batchResults);
      setProgressCount(Math.min(i + chunkSize, unwatchedItems.length));
      setScanResults([...accumulated]);
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }

    setScanStep('complete');
    if (onSubtitlesFetched) {
      onSubtitlesFetched();
    }
  };

  const foundItems = scanResults.filter((r) => r.status === 'found');
  const missingItems = scanResults.filter((r) => r.status === 'missing');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="w-full max-w-2xl bg-slate-900 border border-indigo-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950/80 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shadow-inner">
              <Languages className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>Local Subtitle Scanner</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                  Unwatched Media
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Inspect indexed share folders for `.srt`, `.vtt`, `.ass`, and `.sub` sidecar files on disk
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Summary Box */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col items-center text-center">
              <span className="text-2xl font-black text-white">{mediaLibrary.length}</span>
              <span className="text-xs text-slate-400 mt-1">Total Library Items</span>
            </div>
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex flex-col items-center text-center">
              <span className="text-2xl font-black text-emerald-300">{unwatchedItems.length}</span>
              <span className="text-xs text-emerald-400/80 mt-1">Unwatched Target Queue</span>
            </div>
            <div className="p-4 rounded-xl bg-indigo-950/40 border border-indigo-500/30 flex flex-col items-center text-center">
              <span className="text-2xl font-black text-indigo-300">
                {sambaTree.length > 0 ? 'Share Tree' : '—'}
              </span>
              <span className="text-xs text-indigo-400/80 mt-1">
                {sambaTree.length > 0 ? 'Local Disk Index Ready' : 'No Share Tree Loaded'}
              </span>
            </div>
          </div>

          {/* Scan Action / Progress View */}
          {scanStep === 'idle' && (
            <div className="p-6 rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950/30 to-slate-950 border border-indigo-500/30 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center mx-auto text-indigo-400 shadow-lg">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Ready to Scan Unwatched Library</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto mt-1">
                  Checks <strong className="text-white">{unwatchedItems.length}</strong> unwatched items against your scanned Samba/local directory tree for real `.srt`, `.vtt`, `.ass`, `.ssa`, or `.sub` files and flags titles missing subtitles.
                </p>
              </div>
              <button
                id="btn-start-bulk-subtitles"
                onClick={handleStartSubtitleAudit}
                disabled={unwatchedItems.length === 0}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition cursor-pointer inline-flex items-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>Scan Disk Subtitles ({unwatchedItems.length} items)</span>
              </button>
            </div>
          )}

          {scanStep === 'scanning' && (
            <div className="p-6 rounded-2xl bg-slate-950 border border-indigo-500/40 text-center space-y-4">
              <Loader2 className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-white">Scanning Local Share Directories for Subtitle Tracks...</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Checked {progressCount} of {unwatchedItems.length} unwatched media items
                </p>
              </div>
              <div className="w-full bg-slate-900 rounded-full h-2.5 overflow-hidden border border-slate-800 max-w-md mx-auto">
                <div
                  className="bg-gradient-to-r from-indigo-500 to-purple-500 h-2.5 rounded-full transition-all duration-200"
                  style={{ width: `${unwatchedItems.length > 0 ? (progressCount / unwatchedItems.length) * 100 : 100}%` }}
                ></div>
              </div>
            </div>
          )}

          {scanStep === 'complete' && (
            <div className="space-y-4">
              <div className={`p-4 rounded-xl border flex items-center gap-3 ${foundItems.length > 0 ? 'bg-emerald-950/60 border-emerald-500/40' : 'bg-amber-950/50 border-amber-500/30'}`}>
                {foundItems.length > 0 ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                ) : (
                  <AlertCircle className="w-6 h-6 text-amber-400 shrink-0" />
                )}
                <div>
                  <h4 className="text-xs font-bold text-white">
                    Disk Subtitle Audit Complete
                  </h4>
                  <p className="text-[11px] text-slate-300">
                    Found local subtitle files for <strong className="text-emerald-300">{foundItems.length}</strong> unwatched item{foundItems.length === 1 ? '' : 's'}; <strong className="text-amber-300">{missingItems.length}</strong> missing sidecar subtitles.
                  </p>
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {scanResults.slice(0, 60).map((res) => (
                  <div key={res.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className={`w-4 h-4 shrink-0 ${res.status === 'found' ? 'text-teal-400' : 'text-slate-500'}`} />
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{res.title}</div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          {res.matchedFiles.length > 0
                            ? res.matchedFiles.map((f) => f.name).join(', ')
                            : 'No .srt / .vtt / .ass / .sub file found in share tree'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono shrink-0 ${
                        res.status === 'found'
                          ? 'bg-teal-950/80 text-teal-300 border-teal-800/60'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      {res.languageSummary}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setScanStep('idle')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
                >
                  Run Another Scan
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-950/80 border-t border-slate-800 text-xs text-slate-400">
          <div className="flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Reads actual subtitle sidecar files from your indexed share tree</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition cursor-pointer"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
};
