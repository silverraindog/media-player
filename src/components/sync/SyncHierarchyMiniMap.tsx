import React from 'react';
import { Compass } from 'lucide-react';

interface HierarchyMiniMapProps {
  currentPath: string;
  processedCount: number;
  totalCount: number;
  phase: string;
}

export const SyncHierarchyMiniMap: React.FC<HierarchyMiniMapProps> = ({
  currentPath,
  processedCount,
  totalCount,
  phase,
}) => {
  const cleanPath = (currentPath || '').replace(/\\/g, '/');
  const segments = cleanPath.split('/').filter(Boolean);

  const rootName = segments[0] || 'Samba Share Root';
  const categoryName = segments.length > 1 ? segments[1] : 'Scanning Top-Level...';
  const titleName = segments.length > 2 ? segments[2] : 'Discovering Folders...';
  const fileName = segments.length > 3 ? segments[segments.length - 1] : '';

  const progressRatio =
    totalCount > 0
      ? Math.min(100, Math.round((processedCount / totalCount) * 100))
      : phase === 'completed'
      ? 100
      : 25;

  return (
    <div className="bg-slate-950/85 border border-indigo-500/30 rounded-xl p-3 shadow-inner space-y-2">
      <div className="flex items-center justify-between text-[11px] font-mono text-indigo-300">
        <span className="flex items-center gap-1.5 font-bold">
          <Compass className="w-3.5 h-3.5 text-indigo-400 animate-spin" />
          <span>Samba Folder Hierarchy Indexing Mini-Map</span>
        </span>
        <span className="text-cyan-300 font-semibold">{progressRatio}% Indexed</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
        <div
          className={`p-2 rounded-lg border flex flex-col gap-1 transition ${
            segments.length >= 1
              ? 'bg-indigo-950/50 border-indigo-500/50 text-white'
              : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span className="text-[9px] font-mono text-indigo-400 uppercase tracking-wide">1. Share Root</span>
          <span className="font-mono font-semibold truncate" title={rootName}>
            {rootName}
          </span>
          <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
            <div
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${Math.min(100, progressRatio * 1.5)}%` }}
            />
          </div>
        </div>

        <div
          className={`p-2 rounded-lg border flex flex-col gap-1 transition ${
            segments.length >= 2
              ? 'bg-blue-950/50 border-blue-500/50 text-white'
              : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span className="text-[9px] font-mono text-blue-400 uppercase tracking-wide">2. Category Tier</span>
          <span className="font-mono font-semibold truncate" title={categoryName}>
            {categoryName}
          </span>
          <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{ width: `${progressRatio > 20 ? Math.min(100, (progressRatio - 20) * 1.8) : 5}%` }}
            />
          </div>
        </div>

        <div
          className={`p-2 rounded-lg border flex flex-col gap-1 transition ${
            segments.length >= 3
              ? 'bg-cyan-950/50 border-cyan-500/50 text-white'
              : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span className="text-[9px] font-mono text-cyan-400 uppercase tracking-wide">3. Media Title</span>
          <span className="font-mono font-semibold truncate" title={titleName}>
            {titleName}
          </span>
          <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
            <div
              className="h-full bg-cyan-500 transition-all duration-300"
              style={{ width: `${progressRatio > 50 ? Math.min(100, (progressRatio - 50) * 2) : 10}%` }}
            />
          </div>
        </div>

        <div
          className={`p-2 rounded-lg border flex flex-col gap-1 transition ${
            fileName
              ? 'bg-emerald-950/50 border-emerald-500/50 text-white'
              : 'bg-slate-900 border-slate-800 text-slate-400'
          }`}
        >
          <span className="text-[9px] font-mono text-emerald-400 uppercase tracking-wide">4. Traversing File</span>
          <span className="font-mono font-semibold truncate" title={fileName || 'Scanning...'}>
            {fileName || 'Traversing...'}
          </span>
          <div className="w-full h-1 bg-slate-800 rounded-full overflow-hidden mt-0.5">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressRatio}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
