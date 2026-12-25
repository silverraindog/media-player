import React, { useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Keyboard, X } from 'lucide-react';

interface MediaPlayerShortcutsOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  hasNextUp: boolean;
  hasPrevious?: boolean;
}

interface ShortcutRow {
  keys: string[];
  label: string;
}

const PLAYBACK_SHORTCUTS: ShortcutRow[] = [
  { keys: ['Space', 'K'], label: 'Play or pause playback' },
  { keys: ['←', '→'], label: 'Seek backward / forward 5 seconds' },
  { keys: ['M'], label: 'Mute or unmute audio' },
];

export const MediaPlayerShortcutsOverlay: React.FC<MediaPlayerShortcutsOverlayProps> = ({
  isOpen,
  onClose,
  hasNextUp,
  hasPrevious = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose]);

  const navigationShortcuts: ShortcutRow[] = [
    ...(hasPrevious ? [{ keys: ['P'], label: 'Play previous episode or track in queue' }] : []),
    ...(hasNextUp ? [{ keys: ['N'], label: 'Play next episode, track, or item in queue' }] : []),
    { keys: ['?'], label: 'Toggle this keyboard shortcuts reference' },
    { keys: ['Esc'], label: 'Close shortcuts overlay or player' },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="player-shortcuts-backdrop"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          onClick={onClose}
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <motion.div
            key="player-shortcuts-card"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Player Keyboard Shortcuts"
            className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden text-slate-100"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/60">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">Player Keyboard Shortcuts</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close shortcuts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-5">
              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                  Playback
                </h4>
                <div className="space-y-2">
                  {PLAYBACK_SHORTCUTS.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-800/60 last:border-b-0"
                    >
                      <span className="text-xs text-slate-300">{row.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {row.keys.map((k) => (
                          <kbd
                            key={k}
                            className="px-2 py-0.5 text-[11px] font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-200"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                  Queue & Overlays
                </h4>
                <div className="space-y-2">
                  {navigationShortcuts.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-800/60 last:border-b-0"
                    >
                      <span className="text-xs text-slate-300">{row.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {row.keys.map((k) => (
                          <kbd
                            key={k}
                            className="px-2 py-0.5 text-[11px] font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-200"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-4 py-2.5 bg-slate-950/70 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
              <span>Press ? anytime during playback</span>
              <span className="font-mono text-slate-500">ESC to dismiss</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
