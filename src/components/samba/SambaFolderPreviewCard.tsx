import React from 'react';
import { FolderOpen } from 'lucide-react';
import type { SambaShareNode } from '../../types';
import { SambaFileIcon } from './SambaFileIcon';

export interface SambaFolderPreviewCardProps {
  node: SambaShareNode;
  x: number;
  y: number;
  previewFiles: Array<{ name: string; ext?: string | null; size?: string | null }>;
  totalFiles: number;
}

export const SambaFolderPreviewCard: React.FC<SambaFolderPreviewCardProps> = ({
  node,
  x,
  y,
  previewFiles,
  totalFiles,
}) => (
  <div
    id="samba-folder-preview-card"
    className="fixed z-50 pointer-events-none transition-all duration-150 animate-in fade-in zoom-in-95"
    style={{
      left: `${Math.min(x + 16, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 360)}px`,
      top: `${Math.min(y + 10, (typeof window !== 'undefined' ? window.innerHeight : 800) - 260)}px`,
    }}
  >
    <div className="bg-slate-900/95 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-2xl shadow-black/80 p-3.5 max-w-sm min-w-[280px] space-y-2.5">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <FolderOpen className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-white truncate font-mono">{node.name}</span>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-cyan-950 text-cyan-300 text-[10px] font-mono border border-cyan-800/40 shrink-0">
          Preview (First 5)
        </span>
      </div>

      {previewFiles.length === 0 ? (
        <div className="py-2.5 text-center text-slate-500 text-[11px] italic">
          Folder is empty or contains no direct files
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="space-y-1">
            {previewFiles.map((file, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-950/70 border border-slate-800/60 text-[11px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <SambaFileIcon fileName={file.name} />
                  <span className="font-mono text-slate-200 truncate max-w-[190px]">{file.name}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
                  {file.ext && <span className="text-slate-400 uppercase">.{file.ext}</span>}
                  {file.size && <span className="text-slate-500">{file.size}</span>}
                </div>
              </div>
            ))}
          </div>

          <div className="pt-1.5 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>
              {totalFiles > 5 ? `+${totalFiles - 5} more file${totalFiles - 5 > 1 ? 's' : ''}` : 'All files shown'}
            </span>
            <span className="text-cyan-400">
              {totalFiles} file{totalFiles !== 1 ? 's' : ''} total
            </span>
          </div>
        </div>
      )}
    </div>
  </div>
);
