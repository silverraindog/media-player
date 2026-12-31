import React, { useState } from 'react';
import { Bookmark, Plus, X } from 'lucide-react';
import {
  BUILT_IN_FILTER_PRESETS,
  type LibraryFilterPreset,
} from '../../utils/mediaCurationHelpers';

interface SavedFilterPresetsBarProps {
  customPresets: LibraryFilterPreset[];
  activePresetId: string | null;
  isAnyFilterActive: boolean;
  onApplyPreset: (preset: LibraryFilterPreset) => void;
  onSaveCurrentPreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

export const SavedFilterPresetsBar: React.FC<SavedFilterPresetsBarProps> = ({
  customPresets,
  activePresetId,
  isAnyFilterActive,
  onApplyPreset,
  onSaveCurrentPreset,
  onDeletePreset,
}) => {
  const [isCreating, setIsCreating] = useState(false);
  const [draftName, setDraftName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (!cleaned) return;
    onSaveCurrentPreset(cleaned);
    setDraftName('');
    setIsCreating(false);
  };

  const allPresets = [...BUILT_IN_FILTER_PRESETS, ...customPresets];

  return (
    <div className="flex flex-wrap items-center gap-2 bg-slate-900/60 border border-slate-800/80 rounded-xl px-3 py-2">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
        <Bookmark className="w-3.5 h-3.5 text-indigo-400" />
        <span>Views:</span>
      </span>

      {allPresets.map((preset) => {
        const isActive = activePresetId === preset.id;
        return (
          <div
            key={preset.id}
            className={`inline-flex items-center rounded-md border text-[11px] font-medium transition-colors ${
              isActive
                ? 'bg-indigo-600/25 border-indigo-500/60 text-indigo-200'
                : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            <button
              type="button"
              onClick={() => onApplyPreset(preset)}
              className="px-2.5 py-1 cursor-pointer"
            >
              {preset.name}
            </button>
            {!preset.builtIn && (
              <button
                type="button"
                onClick={() => onDeletePreset(preset.id)}
                aria-label={`Delete preset ${preset.name}`}
                className="pr-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        );
      })}

      {isCreating ? (
        <form onSubmit={handleSubmit} className="inline-flex items-center gap-1.5 ml-auto">
          <input
            type="text"
            autoFocus
            maxLength={36}
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Preset name…"
            className="w-36 bg-slate-950 border border-indigo-500/60 rounded-md px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draftName.trim()}
            className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setIsCreating(false);
              setDraftName('');
            }}
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setIsCreating(true)}
          disabled={!isAnyFilterActive}
          title={
            isAnyFilterActive
              ? 'Save current filters as a reusable preset'
              : 'Apply any filter or sort to save a custom view'
          }
          className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-dashed border-slate-700 text-[11px] text-slate-400 hover:text-indigo-300 hover:border-indigo-500/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>Save View</span>
        </button>
      )}
    </div>
  );
};
