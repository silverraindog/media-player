import React from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import { MediaMetadata, MediaType } from '../../types';
import { COLLECTION_FALLBACK_POSTER, UnifiedCollection } from '../../utils/collections';

const QUICK_UNIVERSE_PRESETS = ['MCU', 'Star Wars', 'Dune', 'Star Trek', 'Alien', 'Middle-earth'];

interface CollectionEditorModalProps {
  isOpen: boolean;
  editingTarget: UnifiedCollection | null;
  formName: string;
  setFormName: (v: string) => void;
  formDescription: string;
  setFormDescription: (v: string) => void;
  formPosterUrl: string;
  setFormPosterUrl: (v: string) => void;
  formSelectedIds: Set<string>;
  pickerSearch: string;
  setPickerSearch: (v: string) => void;
  pickerType: 'all' | MediaType;
  setPickerType: (t: 'all' | MediaType) => void;
  pickerCandidates: MediaMetadata[];
  isSaving: boolean;
  formError: string | null;
  onToggleItem: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const CollectionEditorModal: React.FC<CollectionEditorModalProps> = ({
  isOpen,
  editingTarget,
  formName,
  setFormName,
  formDescription,
  setFormDescription,
  formPosterUrl,
  setFormPosterUrl,
  formSelectedIds,
  pickerSearch,
  setPickerSearch,
  pickerType,
  setPickerType,
  pickerCandidates,
  isSaving,
  formError,
  onToggleItem,
  onSubmit,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            {editingTarget ? `Edit Collection: ${editingTarget.name}` : 'Create Custom Collection'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
              {formError}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-200">
              Collection / Universe Name
            </label>
            <input
              id="collection-name-input"
              type="text"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g., MCU, Star Wars, Dune"
              className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:outline-none"
            />
            {!editingTarget && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="text-slate-500 mr-1">Quick presets:</span>
                {QUICK_UNIVERSE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setFormName(preset)}
                    className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-200">Description</label>
              <input
                type="text"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Optional universe summary..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-200">Poster Image URL</label>
              <input
                type="text"
                value={formPosterUrl}
                onChange={(e) => setFormPosterUrl(e.target.value)}
                placeholder="Optional custom cover URL..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200 tabular-nums">
                Select Media Items ({formSelectedIds.size} selected)
              </span>
              <div className="flex items-center gap-1.5">
                {(['all', 'movie', 'series', 'album'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPickerType(t)}
                    className={`px-2 py-1 rounded text-[11px] font-medium cursor-pointer ${
                      pickerType === t
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                    }`}
                  >
                    {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : t === 'series' ? 'Series' : 'Music'}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search library items to include..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
              />
            </div>

            <div className="max-h-56 overflow-y-auto border border-slate-800 rounded-lg divide-y divide-slate-800/70 bg-slate-950">
              {pickerCandidates.length > 0 ? (
                pickerCandidates.map((item) => {
                  const checked = formSelectedIds.has(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-center gap-3 px-3 py-2 hover:bg-slate-900/70 cursor-pointer text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleItem(item.id)}
                        className="rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
                      />
                      <img
                        src={item.posterUrl || COLLECTION_FALLBACK_POSTER}
                        alt={item.title}
                        onError={(e) => {
                          e.currentTarget.src = COLLECTION_FALLBACK_POSTER;
                        }}
                        className="w-8 h-10 object-cover rounded bg-slate-900 shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-slate-100 truncate">{item.title}</div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">
                          {item.type === 'series' ? 'TV Series' : item.type === 'album' ? 'Music' : 'Movie'} · {item.year}
                          {item.folderPath ? ` · ${item.folderPath}` : ''}
                        </div>
                      </div>
                      {checked && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                    </label>
                  );
                })
              ) : (
                <div className="p-4 text-center text-xs text-slate-500">
                  No library items match your search.
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              id="collection-save-btn"
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {isSaving ? 'Saving...' : editingTarget ? 'Save Changes' : 'Create Collection'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CollectionAddItemsModalProps {
  isOpen: boolean;
  selectedCollection: UnifiedCollection | null;
  pickerSearch: string;
  setPickerSearch: (v: string) => void;
  pickerType: 'all' | MediaType;
  setPickerType: (t: 'all' | MediaType) => void;
  candidates: MediaMetadata[];
  onQuickAdd: (col: UnifiedCollection, mediaId: string) => void;
  onClose: () => void;
}

export const CollectionAddItemsModal: React.FC<CollectionAddItemsModalProps> = ({
  isOpen,
  selectedCollection,
  pickerSearch,
  setPickerSearch,
  pickerType,
  setPickerType,
  candidates,
  onQuickAdd,
  onClose,
}) => {
  if (!isOpen || !selectedCollection) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">
            Add Titles to {selectedCollection.name}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={pickerSearch}
              onChange={(e) => setPickerSearch(e.target.value)}
              placeholder="Search movies, series, or albums to add..."
              className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'movie', 'series', 'album'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setPickerType(t)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                  pickerType === t
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                }`}
              >
                {t === 'all' ? 'All' : t === 'movie' ? 'Movies' : t === 'series' ? 'Series' : 'Music'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
          {candidates.length > 0 ? (
            candidates.map((item) => (
              <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-950/60">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.posterUrl || COLLECTION_FALLBACK_POSTER}
                    alt={item.title}
                    onError={(e) => {
                      e.currentTarget.src = COLLECTION_FALLBACK_POSTER;
                    }}
                    className="w-9 h-12 object-cover rounded bg-slate-950 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {item.type === 'series' ? 'TV Series' : item.type === 'album' ? 'Music' : 'Movie'} · {item.year}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => onQuickAdd(selectedCollection, item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
              </div>
            ))
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              All matching library items are already in this collection.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
