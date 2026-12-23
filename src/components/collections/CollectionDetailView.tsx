import React from 'react';
import {
  ArrowLeft,
  Edit3,
  FolderOpen,
  HardDrive,
  Play,
  Plus,
  Search,
  Trash2,
  X,
  CheckSquare,
  Square,
  Download,
} from 'lucide-react';
import { MediaMetadata, MediaType } from '../../types';
import { COLLECTION_FALLBACK_POSTER, UnifiedCollection } from '../../utils/collections';
import { CollectionCollageThumbnail } from './CollectionCollageThumbnail';

interface CollectionDetailViewProps {
  selectedCollection: UnifiedCollection;
  detailTypeFilter: 'all' | MediaType;
  setDetailTypeFilter: (t: 'all' | MediaType) => void;
  detailSearch: string;
  setDetailSearch: (q: string) => void;
  detailFilteredItems: MediaMetadata[];
  formatSourceLabel: (col: UnifiedCollection) => string;
  onBack: () => void;
  onOpenAddItems: () => void;
  onOpenEdit: (col: UnifiedCollection) => void;
  onDelete: (col: UnifiedCollection) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onPushToSamba?: (media: MediaMetadata) => void;
  onRemoveItem: (col: UnifiedCollection, mediaId: string) => void;
  onBulkRemoveItems?: (col: UnifiedCollection, mediaIds: string[]) => Promise<void> | void;
}

export const CollectionDetailView: React.FC<CollectionDetailViewProps> = ({
  selectedCollection,
  detailTypeFilter,
  setDetailTypeFilter,
  detailSearch,
  setDetailSearch,
  detailFilteredItems,
  formatSourceLabel,
  onBack,
  onOpenAddItems,
  onOpenEdit,
  onDelete,
  onPlayMedia,
  onOpenDetails,
  onPushToSamba,
  onRemoveItem,
  onBulkRemoveItems,
}) => {
  const [smartFilter, setSmartFilter] = React.useState<'all' | 'top-rated' | 'missing-poster'>('all');
  const [isSelectMode, setIsSelectMode] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  const smartFilteredItems = React.useMemo(() => {
    if (smartFilter === 'top-rated') {
      return detailFilteredItems.filter((m) => (m.rating || 0) >= 8);
    }
    if (smartFilter === 'missing-poster') {
      return detailFilteredItems.filter((m) => !m.posterUrl || m.posterUrl.startsWith('data:image/svg+xml'));
    }
    return detailFilteredItems;
  }, [detailFilteredItems, smartFilter]);

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportSelected = () => {
    const chosen = smartFilteredItems.filter((m) => selectedIds.has(m.id));
    if (chosen.length === 0) return;
    const blob = new Blob([JSON.stringify(chosen, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedCollection.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-selection.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkRemove = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    if (onBulkRemoveItems) {
      await onBulkRemoveItems(selectedCollection, ids);
    } else {
      for (const id of ids) {
        onRemoveItem(selectedCollection, id);
      }
    }
    setSelectedIds(new Set());
    setIsSelectMode(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          id="collections-back-btn"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-800 px-3 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>All Collections</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="collection-detail-add-items-btn"
            onClick={onOpenAddItems}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Media Items</span>
          </button>

          <button
            id="collection-detail-edit-btn"
            onClick={() => onOpenEdit(selectedCollection)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
            <span>Edit</span>
          </button>

          {(selectedCollection.customCollectionId || selectedCollection.source === 'custom' || selectedCollection.source === 'hybrid') && (
            <button
              id="collection-detail-delete-btn"
              onClick={() => onDelete(selectedCollection)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-500/30 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{selectedCollection.source === 'hybrid' ? 'Reset Custom Edits' : 'Delete Collection'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="relative rounded-xl overflow-hidden bg-slate-900 border border-slate-800">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-4 relative h-52 md:h-auto min-h-[14rem] bg-slate-950 overflow-hidden">
            <CollectionCollageThumbnail
              collection={selectedCollection}
              className="w-full h-full opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r from-slate-900/90 via-slate-900/25 to-transparent pointer-events-none" />
          </div>

          <div className="md:col-span-8 p-6 flex flex-col justify-between space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
                <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
                <span>{formatSourceLabel(selectedCollection)}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {selectedCollection.name}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
                {selectedCollection.description}
              </p>
            </div>

            <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center gap-6 text-xs tabular-nums">
              <div>
                <span className="text-slate-400">Total Titles </span>
                <span className="text-white font-semibold">{selectedCollection.items.length}</span>
              </div>
              <div>
                <span className="text-slate-400">Movies </span>
                <span className="text-cyan-300 font-semibold">{selectedCollection.movies.length}</span>
              </div>
              <div>
                <span className="text-slate-400">Series </span>
                <span className="text-purple-300 font-semibold">{selectedCollection.series.length}</span>
              </div>
              <div>
                <span className="text-slate-400">Music </span>
                <span className="text-emerald-300 font-semibold">{selectedCollection.music.length}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              { id: 'all', label: 'All Titles', count: selectedCollection.items.length },
              { id: 'movie', label: 'Movies', count: selectedCollection.movies.length },
              { id: 'series', label: 'TV Series', count: selectedCollection.series.length },
              { id: 'album', label: 'Music', count: selectedCollection.music.length },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setDetailTypeFilter(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                detailTypeFilter === t.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
              }`}
            >
              {t.label} ({t.count})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap justify-end">
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 p-0.5 rounded-lg text-[11px]">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'top-rated', label: '8.0+ Rated' },
                { id: 'missing-poster', label: 'Missing Poster' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSmartFilter(preset.id)}
                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                  smartFilter === preset.id ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setIsSelectMode((prev) => !prev);
              setSelectedIds(new Set());
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              isSelectMode
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{isSelectMode ? 'Done' : 'Bulk Select'}</span>
          </button>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={detailSearch}
              onChange={(e) => setDetailSearch(e.target.value)}
              placeholder="Filter titles in collection..."
              className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {isSelectMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-indigo-500/40 rounded-xl px-4 py-2.5 text-xs">
          <div className="flex items-center gap-3 tabular-nums">
            <span className="font-semibold text-white">{selectedIds.size} selected</span>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(smartFilteredItems.map((m) => m.id)))}
              className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
            >
              Select All ({smartFilteredItems.length})
            </button>
            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={handleExportSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0}
              onClick={() => void handleBulkRemove()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove Selected</span>
            </button>
          </div>
        </div>
      )}

      {smartFilteredItems.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {smartFilteredItems.map((media) => {
            const isChecked = selectedIds.has(media.id);
            return (
            <div
              key={media.id}
              onClick={() => (isSelectMode ? toggleSelectItem(media.id) : onOpenDetails(media))}
              className={`bg-slate-900 border rounded-xl overflow-hidden flex flex-col justify-between transition-colors cursor-pointer group ${
                isSelectMode && isChecked
                  ? 'border-indigo-500 ring-1 ring-indigo-500/40'
                  : 'border-slate-800 hover:border-indigo-500/60'
              }`}
            >
              <div className="flex gap-3.5 p-4 relative">
                {isSelectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectItem(media.id);
                    }}
                    className="absolute top-2.5 right-2.5 text-indigo-400 cursor-pointer"
                    aria-label={isChecked ? 'Deselect item' : 'Select item'}
                  >
                    {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-500" />}
                  </button>
                )}
                <img
                  src={media.posterUrl || COLLECTION_FALLBACK_POSTER}
                  alt={media.title}
                  onError={(e) => {
                    e.currentTarget.src = COLLECTION_FALLBACK_POSTER;
                  }}
                  className="w-16 h-24 rounded-lg object-cover bg-slate-950 shrink-0 border border-slate-800"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                    <span className="uppercase tracking-wider font-semibold text-indigo-300">
                      {media.type === 'series' ? 'TV Series' : media.type === 'album' ? 'Music' : 'Movie'}
                    </span>
                    <span>
                      {media.year} · ★ {typeof media.rating === 'number' ? media.rating.toFixed(1) : '8.0'}
                    </span>
                  </div>
                  <h4 className="text-sm font-semibold text-white group-hover:text-indigo-300 truncate transition-colors">
                    {media.title}
                  </h4>
                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {media.overview || 'No synopsis available.'}
                  </p>
                  {(media.folderPath || media.recommendedFolderStructure) && (
                    <p className="text-[11px] font-mono text-slate-500 truncate pt-0.5">
                      {media.folderPath || media.recommendedFolderStructure}
                    </p>
                  )}
                </div>
              </div>

              <div className="px-4 py-2.5 bg-slate-950/60 border-t border-slate-800/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {onPlayMedia && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayMedia(media);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Play className="w-3 h-3 fill-white" />
                      <span>Play</span>
                    </button>
                  )}
                  {onPushToSamba && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onPushToSamba(media);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <HardDrive className="w-3 h-3 text-emerald-400" />
                      <span>Push</span>
                    </button>
                  )}
                </div>

                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveItem(selectedCollection, media.id);
                  }}
                  title="Remove from collection"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            No matching titles in {selectedCollection.name}.
          </p>
          <p className="text-xs text-slate-400">
            Add movies, series, or music albums to unify them inside this collection.
          </p>
          <button
            onClick={onOpenAddItems}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Media Items</span>
          </button>
        </div>
      )}
    </div>
  );
};
