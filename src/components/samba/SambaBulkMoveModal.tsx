import React, { useMemo } from 'react';
import { CheckCircle2, Folder, FolderInput, X } from 'lucide-react';
import { SambaShareNode } from '../../types';

export interface SambaBulkMoveModalProps {
  isOpen: boolean;
  selectedCount: number;
  selectedNodeIds: Set<string>;
  tree: SambaShareNode[];
  targetFolder: SambaShareNode | null;
  onSelectTarget: (folder: SambaShareNode | null) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const SambaBulkMoveModal: React.FC<SambaBulkMoveModalProps> = ({
  isOpen,
  selectedCount,
  selectedNodeIds,
  tree,
  targetFolder,
  onSelectTarget,
  onClose,
  onConfirm,
}) => {
  const folderList = useMemo(() => {
    const folders: SambaShareNode[] = [];
    const collectFolders = (nodes: SambaShareNode[]) => {
      nodes.forEach((n) => {
        if (n.type === 'folder' && !selectedNodeIds.has(n.id)) {
          folders.push(n);
          if (n.children) collectFolders(n.children);
        }
      });
    };
    collectFolders(tree);
    return folders;
  }, [tree, selectedNodeIds]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 max-w-lg w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <FolderInput className="w-5 h-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Move {selectedCount} Selected Item(s)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-300">
          Select a target destination folder within the Samba share:
        </p>

        <div className="max-h-60 overflow-y-auto space-y-1 bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs">
          {folderList.length === 0 ? (
            <div className="text-slate-500 italic py-3 text-center">No target folders available.</div>
          ) : (
            folderList.map((fNode) => {
              const isSelectedTarget = targetFolder?.id === fNode.id;
              return (
                <div
                  key={fNode.id}
                  onClick={() => onSelectTarget(fNode)}
                  className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition ${
                    isSelectedTarget
                      ? 'bg-indigo-600/40 text-white border border-indigo-500/50 font-semibold'
                      : 'hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="font-mono truncate">{fNode.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-mono truncate max-w-[150px]">
                    {fNode.path}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {targetFolder && (
          <div className="p-2.5 bg-indigo-950/60 border border-indigo-500/30 rounded-xl text-xs text-indigo-200 font-mono flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Target: <strong>{targetFolder.name}</strong> ({targetFolder.path})
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectTarget(null);
            }}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!targetFolder}
            onClick={onConfirm}
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 text-white text-xs font-semibold shadow-lg transition cursor-pointer disabled:opacity-50"
          >
            Confirm Move
          </button>
        </div>
      </div>
    </div>
  );
};
