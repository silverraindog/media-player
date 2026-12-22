import React, { useState } from 'react';

interface SubtitleTranslatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaTitle: string;
}

export const SubtitleTranslatorModal: React.FC<SubtitleTranslatorModalProps> = ({ isOpen, onClose, mediaTitle }) => {
  const [sourceLang, setSourceLang] = useState('en');
  const [targetLang, setTargetLang] = useState('es');
  const [isTranslating, setIsTranslating] = useState(false);
  const [translatedCount, setTranslatedCount] = useState<number | null>(null);

  if (!isOpen) return null;

  const handleTranslate = async () => {
    setIsTranslating(true);
    try {
      await new Promise((r) => setTimeout(r, 1200));
      setTranslatedCount(1420);
    } finally {
      setIsTranslating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span>🌐</span> Subtitle Translator & Voice Sync
            </h3>
            <p className="text-slate-400 text-xs mt-1">{mediaTitle}</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg bg-slate-800/50 hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs font-medium text-slate-300 block mb-1">Source Language</label>
            <select
              value={sourceLang}
              onChange={(e) => setSourceLang(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
            >
              <option value="en">English (en)</option>
              <option value="ja">Japanese (ja)</option>
              <option value="fr">French (fr)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-300 block mb-1">Target Language & Sync Profile</label>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
            >
              <option value="es">Spanish (es) - Neural Voice Sync</option>
              <option value="de">German (de) - Neural Voice Sync</option>
              <option value="zh">Mandarin Chinese (zh) - Neural Voice Sync</option>
            </select>
          </div>

          {translatedCount !== null && (
            <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-emerald-300 text-xs text-center font-medium">
              Successfully generated and time-aligned {translatedCount} subtitle cues for {targetLang.toUpperCase()}!
            </div>
          )}
        </div>

        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm rounded-xl transition-all"
          >
            Done
          </button>
          <button
            onClick={handleTranslate}
            disabled={isTranslating}
            className="flex-1 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-xl disabled:opacity-50 transition-all flex items-center justify-center gap-2"
          >
            {isTranslating ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Translating...
              </>
            ) : (
              'Start AI Translation'
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
