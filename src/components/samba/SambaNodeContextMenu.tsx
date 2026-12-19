import React from 'react';
import { AlertTriangle, Captions, Copy, ExternalLink, Pencil, Sparkles } from 'lucide-react';
import type { SambaShareNode } from '../../types';

export interface SambaNodeContextMenuProps {
  node: SambaShareNode;
  x: number;
  y: number;
  subtitleCount?: number;
  onDeepRefresh: (node: SambaShareNode) => void;
  onToggleFlagMissing: (node: SambaShareNode) => void;
  onQuickRename: (node: SambaShareNode) => void;
  onCopyPath: (node: SambaShareNode) => void;
  onInspect: (node: SambaShareNode) => void;
}

export const SambaNodeContextMenu: React.FC<SambaNodeContextMenuProps> = ({
  node,
  x,
  y,
  subtitleCount = 0,
  onDeepRefresh,
  onToggleFlagMissing,
  onQuickRename,
  onCopyPath,
  onInspect,
}) => (
  <div
    id="samba-context-menu"
    className="fixed z-50 bg-slate-900/98 backdrop-blur-md border border-slate-700/80 rounded-xl shadow-2xl shadow-black/90 py-1.5 w-60 text-xs text-slate-200 animate-in fade-in zoom-in-95"
    style={{
      left: `${Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 250)}px`,
      top: `${Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 220)}px`,
    }}
    onClick={(e) => e.stopPropagation()}
  >
    <div className="px-3 py-1.5 border-b border-slate-800/80 text-[11px] font-mono text-slate-400 truncate">
      {node.name}
    </div>

    <div className="py-1">
      {node.type === 'folder' && (
        <>
          <button
            id="context-menu-deep-refresh-btn"
            onClick={() => onDeepRefresh(node)}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-purple-950/60 hover:text-purple-200 transition cursor-pointer text-slate-200"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <div className="flex-1">
              <span className="font-semibold block">Deep Refresh This Series</span>
              <span className="text-[10px] text-slate-400 block font-sans">
                Sequential queries: TVMaze &amp; TMDB fallbacks
              </span>
            </div>
          </button>

          <button
            id="context-menu-toggle-flag-btn"
            onClick={() => onToggleFlagMissing(node)}
            className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-amber-950/60 hover:text-amber-200 transition cursor-pointer text-slate-200"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <div className="flex-1">
              <span className="font-semibold block">
                {node.metadataStatus === 'metadata-missing'
                  ? "Clear 'metadata-missing' Flag"
                  : "Flag as 'metadata-missing'"}
              </span>
              <span className="text-[10px] text-slate-400 block font-sans">
                {node.metadataStatus === 'metadata-missing'
                  ? 'Remove from Deep Refresh queue'
                  : 'Target for sequential fallback queries'}
              </span>
            </div>
          </button>
        </>
      )}

      <button
        id="context-menu-quick-rename-btn"
        onClick={() => onQuickRename(node)}
        className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-emerald-950/60 hover:text-emerald-300 transition cursor-pointer text-slate-200"
      >
        <Pencil className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <div className="flex-1">
          <span className="font-semibold block">Quick Rename</span>
          <span className="text-[10px] text-slate-400 block font-sans">Updates Samba &amp; SQLite vault</span>
        </div>
      </button>

      <button
        id="context-menu-copy-path-btn"
        onClick={() => onCopyPath(node)}
        className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-slate-800 hover:text-white transition cursor-pointer text-slate-200"
      >
        <Copy className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
        <span>Copy Samba Share Path</span>
      </button>

      <button
        id="context-menu-inspect-btn"
        onClick={() => onInspect(node)}
        className="w-full px-3 py-2 text-left flex items-center gap-2.5 hover:bg-slate-800 hover:text-white transition cursor-pointer text-slate-200"
      >
        <ExternalLink className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span>Inspect Metadata &amp; XML</span>
      </button>

      {subtitleCount > 0 && (
        <div className="px-3 py-1.5 border-t border-slate-800/80 mt-1 flex items-center justify-between text-[10px] text-teal-300 font-mono bg-teal-950/30">
          <span className="flex items-center gap-1">
            <Captions className="w-3 h-3 text-teal-400" />
            <span>
              {subtitleCount} Subtitle Track{subtitleCount > 1 ? 's' : ''}
            </span>
          </span>
          <span className="text-[9px] text-teal-400 uppercase font-bold">Attached</span>
        </div>
      )}
    </div>
  </div>
);
