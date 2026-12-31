import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, X, SkipForward } from 'lucide-react';

interface UpNextCountdownOverlayProps {
  visible: boolean;
  label: string;
  secondsRemaining: number;
  totalSeconds?: number;
  onPlayNow: () => void;
  onCancel: () => void;
}

export const UpNextCountdownOverlay: React.FC<UpNextCountdownOverlayProps> = ({
  visible,
  label,
  secondsRemaining,
  totalSeconds = 10,
  onPlayNow,
  onCancel,
}) => {
  const pct = Math.max(0, Math.min(100, ((totalSeconds - secondsRemaining) / Math.max(1, totalSeconds)) * 100));

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="up-next-countdown"
          initial={{ opacity: 0, y: 18, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 14, scale: 0.95 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="absolute right-4 bottom-16 z-40 w-80 max-w-[calc(100%-2rem)] bg-slate-950/95 border border-indigo-500/40 rounded-2xl shadow-2xl overflow-hidden backdrop-blur-md"
        >
          <div className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Up Next in {secondsRemaining}s</span>
                </div>
                <p className="text-xs font-semibold text-white truncate mt-1" title={label}>
                  {label}
                </p>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel auto-play"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onPlayNow}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer shadow-md shadow-indigo-600/30"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                <span>Play Now</span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="h-1 w-full bg-slate-800">
            <motion.div
              className="h-full bg-indigo-500"
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.4, ease: 'linear' }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
