import React from 'react';

interface HdrInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaTitle: string;
}

export const HdrInspectorModal: React.FC<HdrInspectorModalProps> = ({ isOpen, onClose, mediaTitle }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span>HDR</span> Dolby Vision & HDR Metadata Inspector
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

        <div className="space-y-3 font-mono text-xs">
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex justify-between">
            <span className="text-slate-400">Transfer Function</span>
            <span className="text-emerald-400 font-bold">SMPTE ST 2084 (PQ HDR10)</span>
          </div>
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex justify-between">
            <span className="text-slate-400">Color Primaries</span>
            <span className="text-indigo-400 font-bold">ITU-R BT.2020</span>
          </div>
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex justify-between">
            <span className="text-slate-400">Dolby Vision Profile</span>
            <span className="text-violet-400 font-bold">Profile 8.1 (HDR10 Fallback)</span>
          </div>
          <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex justify-between">
            <span className="text-slate-400">Max Mastering Luminance</span>
            <span className="text-amber-400 font-bold">1000 nits</span>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-xl transition-all"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
};
