import React, { useState } from 'react';

interface PiPStreamControllerProps {
  streamUrl: string;
  title: string;
  onClose: () => void;
}

export const PiPStreamController: React.FC<PiPStreamControllerProps> = ({ streamUrl, title, onClose }) => {
  const [isPipActive, setIsPipActive] = useState(false);
  const [audioOnlyMode, setAudioOnlyMode] = useState(false);

  const togglePiP = async () => {
    setIsPipActive(!isPipActive);
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 bg-slate-950/95 backdrop-blur-xl border border-indigo-500/40 rounded-2xl shadow-2xl p-4 w-80 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="text-xs font-semibold text-white truncate max-w-[180px]">{title}</span>
        </div>
        <button
          onClick={onClose}
          className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded bg-slate-900"
        >
          Close
        </button>
      </div>

      <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center">
        <video
          src={streamUrl}
          autoPlay
          muted={audioOnlyMode}
          controls
          className="w-full h-full object-cover"
        />
      </div>

      <div className="flex items-center justify-between text-xs">
        <button
          onClick={() => setAudioOnlyMode(!audioOnlyMode)}
          className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
            audioOnlyMode ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {audioOnlyMode ? 'Audio Stream Only' : 'AV Stream'}
        </button>
        <span className="text-indigo-400 font-mono">PiP Active</span>
      </div>
    </div>
  );
};
