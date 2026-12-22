import React, { useState } from 'react';

export const TranscodeCacheManager: React.FC = () => {
  const [segmentSize, setSegmentSize] = useState(4);
  const [maxCacheGb, setMaxCacheGb] = useState(50);
  const [hwPreset, setHwPreset] = useState<'nvenc' | 'vaapi' | 'quick-sync' | 'cpu'>('nvenc');
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = () => {
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  return (
    <div className="bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <span>⚙️</span> Advanced Transcoding Performance & Cache Tuning
          </h3>
          <p className="text-slate-400 text-xs mt-1">
            Configure segment durations, hardware accelerator pipelines, and tiered disk cache limits for zero-latency streaming.
          </p>
        </div>
        {isSaved && (
          <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 text-xs font-semibold rounded-lg">
            Settings Saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2">
          <label className="text-xs font-medium text-slate-300">HLS Segment Duration ({segmentSize}s)</label>
          <input
            type="range"
            min="2"
            max="10"
            value={segmentSize}
            onChange={(e) => setSegmentSize(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <span className="text-[10px] text-slate-500 block">Shorter segments improve seek speed; longer reduce overhead.</span>
        </div>

        <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2">
          <label className="text-xs font-medium text-slate-300">Max Tiered Disk Cache ({maxCacheGb} GB)</label>
          <input
            type="range"
            min="10"
            max="200"
            step="10"
            value={maxCacheGb}
            onChange={(e) => setMaxCacheGb(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <span className="text-[10px] text-slate-500 block">Automatically purges oldest transcoded chunks when full.</span>
        </div>

        <div className="bg-slate-950 border border-slate-800 p-4 rounded-xl space-y-2">
          <label className="text-xs font-medium text-slate-300">Hardware Accelerator Pipeline</label>
          <select
            value={hwPreset}
            onChange={(e) => setHwPreset(e.target.value as any)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
          >
            <option value="nvenc">NVIDIA NVENC (GPU Hardware)</option>
            <option value="vaapi">Linux VA-API (Intel / AMD)</option>
            <option value="quick-sync">Intel QuickSync Video</option>
            <option value="cpu">CPU Software Fallback (libx264)</option>
          </select>
          <span className="text-[10px] text-slate-500 block">Determines encoder priority for active stream transcode jobs.</span>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          onClick={handleSave}
          className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-xl shadow-lg shadow-indigo-600/30 transition-all"
        >
          Apply Transcode Tuning
        </button>
      </div>
    </div>
  );
};
