import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';

interface AppShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_SECTIONS = [
  {
    title: 'Global Navigation & Tools',
    items: [
      { keys: ['⌘/Ctrl', 'K'], label: 'Open Command Palette (search titles, tags & actions)' },
      { keys: ['?'], label: 'Open / close this Keyboard Shortcuts reference' },
      { keys: ['⌘/Ctrl', 'R'], label: 'Scan configured Samba share' },
      { keys: ['⌘/Ctrl', 'D'], label: 'Open API Debugger & Network Inspector' },
    ],
  },
  {
    title: 'Quick Workspace Tabs',
    items: [
      { keys: ['⌘/Ctrl', '1'], label: 'All Library items' },
      { keys: ['⌘/Ctrl', '2'], label: 'TV Series view' },
      { keys: ['⌘/Ctrl', '3'], label: 'Movies view' },
      { keys: ['⌘/Ctrl', '4'], label: 'Music Albums view' },
      { keys: ['⌘/Ctrl', '5'], label: 'Samba Share Browser' },
      { keys: ['⌘/Ctrl', '6'], label: 'SQLite Vault & Progress' },
      { keys: ['⌘/Ctrl', '7'], label: 'Library Stats & Health' },
    ],
  },
  {
    title: 'Media Player Controls',
    items: [
      { keys: ['Space', 'K'], label: 'Play / Pause media' },
      { keys: ['←', '→'], label: 'Seek backward / forward (or use custom skip bar)' },
      { keys: ['↑', '↓'], label: 'Increase / decrease volume' },
      { keys: ['M'], label: 'Mute / unmute audio' },
      { keys: ['[', ']'], label: 'Decrease / increase playback speed' },
      { keys: ['N', 'P'], label: 'Play Next / Previous episode or track' },
      { keys: ['Esc'], label: 'Close open modal or player overlay' },
    ],
  },
];

export const AppShortcutsModal: React.FC<AppShortcutsModalProps> = ({ isOpen, onClose }) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-6 shadow-2xl text-slate-100 space-y-5 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Keyboard Shortcuts</h3>
              <p className="text-xs text-slate-400">
                Quick keys across SambaVault workspace tabs and media playback
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            aria-label="Close keyboard shortcuts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SHORTCUT_SECTIONS.map((section) => (
            <div
              key={section.title}
              className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 space-y-2.5 last:md:col-span-2"
            >
              <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-300">
                {section.title}
              </h4>
              <div className="divide-y divide-slate-800/80">
                {section.items.map((item) => (
                  <div
                    key={item.label}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-300">{item.label}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k) => (
                        <kbd
                          key={k}
                          className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[11px] text-slate-200 whitespace-nowrap"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px] text-slate-400">
          <span>Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-slate-200">?</kbd> anytime outside text fields to toggle this guide.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
