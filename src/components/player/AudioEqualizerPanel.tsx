import React, { useState } from 'react';

export const AudioEqualizerPanel: React.FC = () => {
  const [eqGains, setEqGains] = useState({
    bass: 3,
    midrange: 0,
    treble: 2,
    dialogueEnhance: true,
    nightMode: false,
  });

  return (
    <div className="bg-slate-900/90 backdrop-blur-xl border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4 w-72">
      <div className="flex justify-between items-center">
        <h4 className="font-bold text-white text-sm flex items-center gap-2">
          <span>🎚️</span> Multi-Audio Equalizer
        </h4>
      </div>

      <div className="space-y-3">
        <div>
          <div className="flex justify-between text-xs text-slate-400 mb-1">
            <span>Bass (60Hz)</span>
            <span>{eqGains.bass} dB</span>
          </div>
          <input
            type="range"
            min="-10"
            max="10"
            value={eqGains.bass}
            onChange={(e) => setEqGains({ ...eqGains, bass: Number(e.target.value) })}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-slate-400 mb-1">
            <span>Dialogue / Mid (1kHz)</span>
            <span>{eqGains.midrange} dB</span>
          </div>
          <input
            type="range"
            min="-10"
            max="10"
            value={eqGains.midrange}
            onChange={(e) => setEqGains({ ...eqGains, midrange: Number(e.target.value) })}
            className="w-full accent-indigo-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-slate-400 mb-1">
            <span>Treble (8kHz)</span>
            <span>{eqGains.treble} dB</span>
          </div>
          <input
            type="range"
            min="-10"
            max="10"
            value={eqGains.treble}
            onChange={(e) => setEqGains({ ...eqGains, treble: Number(e.target.value) })}
            className="w-full accent-indigo-500"
          />
        </div>
      </div>

      <div className="pt-2 border-t border-slate-800 flex flex-col gap-2">
        <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
          <span>AI Dialogue Booster</span>
          <input
            type="checkbox"
            checked={eqGains.dialogueEnhance}
            onChange={(e) => setEqGains({ ...eqGains, dialogueEnhance: e.target.checked })}
            className="accent-indigo-600 rounded"
          />
        </label>
        <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
          <span>Night Mode Compression</span>
          <input
            type="checkbox"
            checked={eqGains.nightMode}
            onChange={(e) => setEqGains({ ...eqGains, nightMode: e.target.checked })}
            className="accent-indigo-600 rounded"
          />
        </label>
      </div>
    </div>
  );
};
