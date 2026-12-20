import React from 'react';
import {
  FolderTree,
  Star,
  AlertTriangle,
  Check,
  FolderOpen,
  Plus,
  XCircle,
  Compass,
  ArrowUp,
  ArrowDown,
  Play,
  Copy,
  Trash2,
  FolderPlus,
} from 'lucide-react';
import { SambaConfig, CustomMountPath } from '../../types';

interface CustomMountPathsSectionProps {
  sambaConfig: SambaConfig;
  customPaths: CustomMountPath[];
  autoDiscoveryFailed: boolean;
  actionSuccessMsg: string | null;
  newPathInput: string;
  setNewPathInput: (val: string) => void;
  newAliasInput: string;
  setNewAliasInput: (val: string) => void;
  formError: string | null;
  setFormError: (val: string | null) => void;
  copiedKey: string | null;
  onAddCustomPath: (e?: React.FormEvent) => void;
  onApplyPreset: (presetPath: string, presetAlias: string) => void;
  onTogglePath: (id: string) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onSetPrimary: (path: string) => void;
  onDeletePath: (id: string, pathName: string) => void;
  onCopy: (text: string, key: string) => void;
  onSyncPath?: (path: string) => void;
}

export const CustomMountPathsSection: React.FC<CustomMountPathsSectionProps> = ({
  sambaConfig,
  customPaths,
  autoDiscoveryFailed,
  actionSuccessMsg,
  newPathInput,
  setNewPathInput,
  newAliasInput,
  setNewAliasInput,
  formError,
  setFormError,
  copiedKey,
  onAddCustomPath,
  onApplyPreset,
  onTogglePath,
  onMoveUp,
  onMoveDown,
  onSetPrimary,
  onDeletePath,
  onCopy,
  onSyncPath,
}) => {
  return (
    <div className="bg-slate-900/90 border border-blue-500/30 rounded-xl p-6 shadow-xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
            <FolderTree className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">Custom Mount Paths</h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30 font-mono">
                {customPaths.length} Registered
              </span>
              {customPaths.some((p) => p.enabled) && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <Star className="w-3 h-3 fill-emerald-400" />
                  Prioritized during Sync Scan
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Register additional local directory paths manually if auto-discovery for Samba shares fails or when using non-standard mount paths. Saved in <code className="text-blue-300 font-mono">SambaConfig</code> and prioritized first during library sync scans.
            </p>
          </div>
        </div>
      </div>

      {autoDiscoveryFailed && (
        <div className="p-3.5 bg-amber-950/40 border border-amber-500/40 rounded-xl flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-300">
              Auto-Discovery for Samba Shares in Standard System Volumes Returned No Drives
            </p>
            <p className="text-amber-200/90 leading-relaxed">
              If your Samba volume is mounted in a custom path (such as <code className="bg-amber-950/80 px-1 py-0.5 rounded font-mono">/mnt/...</code>, <code className="bg-amber-950/80 px-1 py-0.5 rounded font-mono">/media/...</code>, external drives, or non-standard mount points), register it below. Any registered and enabled custom path will be scanned with highest priority.
            </p>
          </div>
        </div>
      )}

      {actionSuccessMsg && (
        <div className="p-3 bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-xs rounded-lg flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      <form onSubmit={onAddCustomPath} className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
        <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
          Register New Directory Path
        </span>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Local Directory Path (Required)
            </label>
            <div className="relative">
              <FolderOpen className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="e.g. /Volumes/Media or /mnt/media or D:\Shared\Media"
                value={newPathInput}
                onChange={(e) => {
                  setNewPathInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full bg-slate-900 border border-slate-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 font-mono"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-medium text-slate-400 mb-1">
              Alias / Display Label (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Primary NAS or Backup Share"
              value={newAliasInput}
              onChange={(e) => setNewAliasInput(e.target.value)}
              className="w-full bg-slate-900 border border-slate-700 focus:border-blue-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Register Path</span>
            </button>
          </div>
        </div>

        {formError && (
          <p className="text-xs text-rose-400 flex items-center gap-1 mt-1">
            <XCircle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{formError}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <Compass className="w-3 h-3 text-slate-400" /> Quick Presets:
          </span>
          <button
            type="button"
            onClick={() => onApplyPreset(`/Volumes/${sambaConfig.share || 'media'}`, 'Finder /Volumes Mount')}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 rounded text-[11px] font-mono transition-colors cursor-pointer"
          >
            /Volumes/{sambaConfig.share || 'media'}
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset(`/mnt/${sambaConfig.share || 'media'}`, 'Linux CIFS Mount')}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 rounded text-[11px] font-mono transition-colors cursor-pointer"
          >
            /mnt/{sambaConfig.share || 'media'}
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset('/Volumes/Media', 'macOS Default Media')}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 rounded text-[11px] font-mono transition-colors cursor-pointer"
          >
            /Volumes/Media
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset('/media/storage', 'Linux Media Storage')}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 rounded text-[11px] font-mono transition-colors cursor-pointer"
          >
            /media/storage
          </button>
          <button
            type="button"
            onClick={() => onApplyPreset('Z:\\media', 'Windows Z: Drive')}
            className="px-2 py-0.5 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/60 rounded text-[11px] font-mono transition-colors cursor-pointer"
          >
            Z:\media
          </button>
        </div>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-semibold text-slate-200 uppercase tracking-wider">
            Configured Mount Paths & Priority Order
          </span>
          <span className="text-[11px] text-slate-500">
            Higher priority paths are scanned first during library sync
          </span>
        </div>

        {customPaths.length > 0 ? (
          <div className="space-y-2.5">
            {customPaths.map((item, idx) => {
              const isPrimary = sambaConfig.mountPath === item.path;
              return (
                <div
                  key={item.id || idx}
                  className={`p-3.5 rounded-xl border transition-all ${
                    item.enabled
                      ? isPrimary
                        ? 'bg-blue-950/30 border-blue-500/50 shadow-md shadow-blue-950/20'
                        : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                      : 'bg-slate-950/40 border-slate-900 opacity-60'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start sm:items-center space-x-3 min-w-0 flex-1">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono text-xs font-bold flex-shrink-0 ${
                          idx === 0 && item.enabled
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-slate-800 text-slate-300 border border-slate-700'
                        }`}
                        title={`Priority #${idx + 1}`}
                      >
                        #{idx + 1}
                      </div>

                      <label className="flex items-center cursor-pointer" title={item.enabled ? 'Enabled in sync scan' : 'Disabled (skipped during sync)'}>
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={() => onTogglePath(item.id)}
                          className="rounded border-slate-700 text-blue-600 focus:ring-blue-500 bg-slate-900 cursor-pointer"
                        />
                      </label>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-xs text-white">
                            {item.alias || 'Custom Share'}
                          </span>
                          {idx === 0 && item.enabled && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-semibold">
                              Highest Priority
                            </span>
                          )}
                          {isPrimary && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800 font-semibold">
                              Active Mount
                            </span>
                          )}
                          {!item.enabled && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                              Disabled
                            </span>
                          )}
                        </div>
                        <code className="text-xs font-mono text-blue-300 block truncate mt-0.5 select-all">
                          {item.path}
                        </code>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-center flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => onMoveUp(idx)}
                        disabled={idx === 0}
                        title="Increase Priority (Move Up)"
                        className="p-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-slate-900 text-slate-300 rounded border border-slate-700/60 transition-colors cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveDown(idx)}
                        disabled={idx === customPaths.length - 1}
                        title="Decrease Priority (Move Down)"
                        className="p-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-slate-900 text-slate-300 rounded border border-slate-700/60 transition-colors cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      {!isPrimary && (
                        <button
                          type="button"
                          onClick={() => onSetPrimary(item.path)}
                          title="Set as Active MountPath in SambaConfig"
                          className="px-2 py-1 bg-slate-900 hover:bg-blue-600 hover:text-white text-slate-300 text-[11px] rounded border border-slate-700/60 transition-colors cursor-pointer"
                        >
                          Set Active
                        </button>
                      )}

                      {onSyncPath && (
                        <button
                          type="button"
                          onClick={() => onSyncPath(item.path)}
                          title="Scan this custom directory immediately"
                          className="px-2 py-1 bg-emerald-950/60 hover:bg-emerald-700 text-emerald-300 hover:text-white text-[11px] font-medium rounded border border-emerald-500/40 transition-colors flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Scan</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onCopy(item.path, `path-${idx}`)}
                        title="Copy path"
                        className="p-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded border border-slate-700/60 transition-colors cursor-pointer"
                      >
                        {copiedKey === `path-${idx}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeletePath(item.id, item.alias || item.path)}
                        title="Delete from custom mount paths"
                        className="p-1.5 bg-slate-900 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 rounded border border-slate-700/60 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-6 px-4 bg-slate-950/40 rounded-xl border border-dashed border-slate-800 text-xs text-slate-500 space-y-2">
            <FolderPlus className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-slate-400 font-medium">No custom mount paths registered yet.</p>
            <p className="text-[11px] text-slate-500 max-w-md mx-auto">
              If auto-discovery does not locate your Samba drive in <code className="text-slate-400 font-mono">/Volumes</code>, enter your mount path above or click one of the quick preset chips to prioritize it during library scans.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
