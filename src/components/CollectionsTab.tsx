import React, { useMemo, useState } from 'react';
import { generateId } from '../utils/idGenerator';
import {
  AlertTriangle,
  Edit3,
  Film,
  Layers,
  Music,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import {
  EpisodeMetadata,
  MediaCollection,
  MediaMetadata,
  MediaType,
  SambaShareNode,
  TrackMetadata,
} from '../types';
import {
  buildUnifiedCollections,
  COLLECTION_FALLBACK_POSTER,
  UnifiedCollection,
} from '../utils/collections';
import { CollectionCollageThumbnail } from './collections/CollectionCollageThumbnail';
import { CollectionDetailView } from './collections/CollectionDetailView';
import { CollectionAddItemsModal, CollectionEditorModal } from './collections/CollectionModals';
import { SmartCollectionsSection } from './collections/SmartCollectionsSection';

export interface CollectionsTabProps {
  mediaLibrary: MediaMetadata[];
  sambaTree?: SambaShareNode[];
  customCollections: MediaCollection[];
  onCreateCollection: (collection: MediaCollection) => Promise<void> | void;
  onUpdateCollection: (collection: MediaCollection) => Promise<void> | void;
  onDeleteCollection: (id: string) => Promise<void> | void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onPushToSamba?: (media: MediaMetadata) => void;
  onNavigateToSearch?: () => void;
  initialCollectionId?: string | null;
}

type OriginFilter = 'all' | 'folder' | 'custom';
type SortMode = 'count-desc' | 'name-asc' | 'movies-desc';

export const CollectionsTab: React.FC<CollectionsTabProps> = React.memo(({
  mediaLibrary,
  sambaTree,
  customCollections,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onPlayMedia,
  onOpenDetails,
  onPushToSamba,
  onNavigateToSearch,
  initialCollectionId = null,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('count-desc');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(initialCollectionId);
  const [detailTypeFilter, setDetailTypeFilter] = useState<'all' | MediaType>('all');
  const [detailSearch, setDetailSearch] = useState('');

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<UnifiedCollection | null>(null);
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPosterUrl, setFormPosterUrl] = useState('');
  const [formSelectedIds, setFormSelectedIds] = useState<Set<string>>(new Set());
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerType, setPickerType] = useState<'all' | MediaType>('all');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryAction, setRetryAction] = useState<(() => Promise<void>) | null>(null);
  const [isAddItemsOpen, setIsAddItemsOpen] = useState(false);

  const unifiedCollections = useMemo(
    () => buildUnifiedCollections(mediaLibrary, customCollections, sambaTree),
    [mediaLibrary, customCollections, sambaTree]
  );

  const selectedCollection = useMemo(
    () => unifiedCollections.find((c) => c.id === selectedCollectionId) || null,
    [unifiedCollections, selectedCollectionId]
  );

  const stats = useMemo(() => {
    const folderCount = unifiedCollections.filter(
      (c) => c.source === 'folder' || c.source === 'hybrid'
    ).length;
    const customCount = unifiedCollections.filter(
      (c) => c.source === 'custom' || c.source === 'hybrid'
    ).length;
    const totalJoinedItems = unifiedCollections.reduce((sum, c) => sum + c.items.length, 0);
    return {
      total: unifiedCollections.length,
      folderCount,
      customCount,
      totalJoinedItems,
    };
  }, [unifiedCollections]);

  const filteredCollections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = unifiedCollections.filter((col) => {
      if (originFilter === 'folder' && col.source !== 'folder' && col.source !== 'hybrid') {
        return false;
      }
      if (originFilter === 'custom' && col.source !== 'custom' && col.source !== 'hybrid') {
        return false;
      }
      if (!q) return true;
      if (col.name.toLowerCase().includes(q)) return true;
      if (col.description.toLowerCase().includes(q)) return true;
      if (col.folderPath && col.folderPath.toLowerCase().includes(q)) return true;
      return col.items.some((item) => item.title.toLowerCase().includes(q));
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'name-asc') return a.name.localeCompare(b.name);
      if (sortMode === 'movies-desc') return b.movies.length - a.movies.length || b.items.length - a.items.length;
      return b.items.length - a.items.length || a.name.localeCompare(b.name);
    });
  }, [unifiedCollections, originFilter, searchQuery, sortMode]);

  const pickerCandidates = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return (mediaLibrary || []).filter((item) => {
      if (pickerType !== 'all' && item.type !== pickerType) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.folderPath || '').toLowerCase().includes(q) ||
        (item.genres || []).some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [mediaLibrary, pickerSearch, pickerType]);

  const openCreateModal = () => {
    setEditingTarget(null);
    setFormName('');
    setFormDescription('');
    setFormPosterUrl('');
    setFormSelectedIds(new Set());
    setPickerSearch('');
    setPickerType('all');
    setFormError(null);
    setIsEditorOpen(true);
  };

  const openEditModal = (col: UnifiedCollection, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingTarget(col);
    setFormName(col.name);
    setFormDescription(col.description || '');
    setFormPosterUrl(col.posterUrl === COLLECTION_FALLBACK_POSTER ? '' : col.posterUrl || '');
    setFormSelectedIds(new Set(col.items.map((item) => item.id)));
    setPickerSearch('');
    setPickerType('all');
    setFormError(null);
    setIsEditorOpen(true);
  };

  const togglePickerItem = (id: string) => {
    setFormSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormError('Collection name is required.');
      return;
    }

    setIsSaving(true);
    setFormError(null);

    try {
      const selectedArray = Array.from(formSelectedIds);
      const firstSelectedMedia = mediaLibrary.find((m) => formSelectedIds.has(m.id));
      const resolvedPoster =
        formPosterUrl.trim() || firstSelectedMedia?.posterUrl || editingTarget?.posterUrl || undefined;

      if (editingTarget) {
        const existingCustom = customCollections.find(
          (c) =>
            c.id === editingTarget.customCollectionId ||
            c.id === editingTarget.id ||
            c.name.trim().toLowerCase() === editingTarget.name.trim().toLowerCase()
        );

        const folderInferredIds = editingTarget.items
          .filter((item) => !(existingCustom?.itemIds || []).includes(item.id))
          .map((item) => item.id);
        const excludedItemIds = folderInferredIds.filter((id) => !formSelectedIds.has(id));

        const payload: MediaCollection = {
          id: existingCustom?.id || `col-${Date.now()}`,
          name: trimmedName,
          description: formDescription.trim() || `${trimmedName} unified collection`,
          posterUrl: resolvedPoster === COLLECTION_FALLBACK_POSTER ? undefined : resolvedPoster,
          fanartUrl: editingTarget.fanartUrl,
          source: editingTarget.source === 'folder' || existingCustom?.source === 'folder' ? 'folder' : 'custom',
          folderPath: existingCustom?.folderPath || editingTarget.folderPath,
          itemIds: selectedArray,
          excludedItemIds,
          createdAt: existingCustom?.createdAt || editingTarget.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        if (existingCustom) {
          await onUpdateCollection(payload);
        } else {
          await onCreateCollection(payload);
        }
        setSelectedCollectionId(payload.id);
      } else {
        const payload: MediaCollection = {
          id: generateId('col'),
          name: trimmedName,
          description:
            formDescription.trim() || `Unified ${trimmedName} universe spanning movies, series, and music.`,
          posterUrl: resolvedPoster,
          source: 'custom',
          itemIds: selectedArray,
          excludedItemIds: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await onCreateCollection(payload);
        setSelectedCollectionId(payload.id);
      }

      setIsEditorOpen(false);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Failed to save collection.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveItemFromCollection = async (col: UnifiedCollection, mediaId: string) => {
    setActionError(null);
    const execute = async () => {
      const existingCustom = customCollections.find(
        (c) =>
          c.id === col.customCollectionId ||
          c.id === col.id ||
          c.name.trim().toLowerCase() === col.name.trim().toLowerCase()
      );

      const remainingIds = col.itemIds.filter((id) => id !== mediaId);
      const nextExcluded = Array.from(new Set([...col.excludedItemIds, mediaId]));

      const payload: MediaCollection = {
        id: existingCustom?.id || `col-${Date.now()}`,
        name: col.name,
        description: col.description,
        posterUrl: col.posterUrl === COLLECTION_FALLBACK_POSTER ? undefined : col.posterUrl,
        fanartUrl: col.fanartUrl,
        source: col.source === 'folder' ? 'folder' : 'custom',
        folderPath: col.folderPath,
        itemIds: remainingIds,
        excludedItemIds: nextExcluded,
        createdAt: existingCustom?.createdAt || col.createdAt,
        updatedAt: new Date().toISOString(),
      };

      if (existingCustom) await onUpdateCollection(payload);
      else await onCreateCollection(payload);
    };

    try {
      await execute();
      setRetryAction(null);
    } catch (err: unknown) {
      console.warn('[CollectionsTab] Failed removing item from collection:', err);
      setActionError(err instanceof Error ? err.message : 'Failed to remove item from collection.');
      setRetryAction(() => execute);
    }
  };

  const handleBulkRemoveItemsFromCollection = async (col: UnifiedCollection, mediaIds: string[]) => {
    if (mediaIds.length === 0) return;
    setActionError(null);
    const idSet = new Set(mediaIds);
    const execute = async () => {
      const existingCustom = customCollections.find(
        (c) =>
          c.id === col.customCollectionId ||
          c.id === col.id ||
          c.name.trim().toLowerCase() === col.name.trim().toLowerCase()
      );
      const remainingIds = col.itemIds.filter((id) => !idSet.has(id));
      const nextExcluded = Array.from(new Set([...col.excludedItemIds, ...mediaIds]));
      const payload: MediaCollection = {
        id: existingCustom?.id || `col-${Date.now()}`,
        name: col.name,
        description: col.description,
        posterUrl: col.posterUrl === COLLECTION_FALLBACK_POSTER ? undefined : col.posterUrl,
        fanartUrl: col.fanartUrl,
        source: col.source === 'folder' ? 'folder' : 'custom',
        folderPath: col.folderPath,
        itemIds: remainingIds,
        excludedItemIds: nextExcluded,
        createdAt: existingCustom?.createdAt || col.createdAt,
        updatedAt: new Date().toISOString(),
      };
      if (existingCustom) await onUpdateCollection(payload);
      else await onCreateCollection(payload);
    };

    try {
      await execute();
      setRetryAction(null);
    } catch (err: unknown) {
      console.warn('[CollectionsTab] Failed bulk removing items from collection:', err);
      setActionError(err instanceof Error ? err.message : 'Failed to remove selected items.');
      setRetryAction(() => execute);
    }
  };

  const handleQuickAddItemToCollection = async (col: UnifiedCollection, mediaId: string) => {
    setActionError(null);
    const execute = async () => {
      const existingCustom = customCollections.find(
        (c) =>
          c.id === col.customCollectionId ||
          c.id === col.id ||
          c.name.trim().toLowerCase() === col.name.trim().toLowerCase()
      );

      const nextIds = Array.from(new Set([...col.itemIds, mediaId]));
      const nextExcluded = col.excludedItemIds.filter((id) => id !== mediaId);

      const payload: MediaCollection = {
        id: existingCustom?.id || `col-${Date.now()}`,
        name: col.name,
        description: col.description,
        posterUrl: col.posterUrl === COLLECTION_FALLBACK_POSTER ? undefined : col.posterUrl,
        fanartUrl: col.fanartUrl,
        source: col.source === 'folder' ? 'folder' : 'custom',
        folderPath: col.folderPath,
        itemIds: nextIds,
        excludedItemIds: nextExcluded,
        createdAt: existingCustom?.createdAt || col.createdAt,
        updatedAt: new Date().toISOString(),
      };

      if (existingCustom) {
        await onUpdateCollection(payload);
      } else {
        await onCreateCollection(payload);
        setSelectedCollectionId(payload.id);
      }
    };

    try {
      await execute();
      setRetryAction(null);
    } catch (err: unknown) {
      console.warn('[CollectionsTab] Failed adding item to collection:', err);
      setActionError(err instanceof Error ? err.message : 'Failed to add item to collection.');
      setRetryAction(() => execute);
    }
  };

  const handleDelete = async (col: UnifiedCollection) => {
    setActionError(null);
    const execute = async () => {
      const targetId = col.customCollectionId || col.id;
      await onDeleteCollection(targetId);
      if (selectedCollectionId === col.id || selectedCollectionId === targetId) {
        setSelectedCollectionId(null);
      }
    };

    try {
      await execute();
      setRetryAction(null);
    } catch (err: unknown) {
      console.warn('[CollectionsTab] Failed deleting collection:', err);
      setActionError(err instanceof Error ? err.message : 'Failed to delete collection.');
      setRetryAction(() => execute);
    }
  };

  const formatSourceLabel = (col: UnifiedCollection) => {
    if (col.source === 'folder' && col.folderPath) return `Folder: ${col.folderPath}`;
    if (col.source === 'hybrid' && col.folderPath) return `Folder + Custom · ${col.folderPath}`;
    if (col.source === 'auto-franchise') return 'Auto-Matched Franchise';
    return 'Custom Collection';
  };

  const detailFilteredItems = useMemo(() => {
    if (!selectedCollection) return [];
    const q = detailSearch.trim().toLowerCase();
    return selectedCollection.items.filter((item) => {
      if (detailTypeFilter !== 'all' && item.type !== detailTypeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.overview || '').toLowerCase().includes(q) ||
        (item.genres || []).some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [selectedCollection, detailTypeFilter, detailSearch]);

  const unaddedItemsForDetail = useMemo(() => {
    if (!selectedCollection) return [];
    const memberSet = new Set(selectedCollection.items.map((i) => i.id));
    const q = pickerSearch.trim().toLowerCase();
    return mediaLibrary.filter((m) => {
      if (memberSet.has(m.id)) return false;
      if (pickerType !== 'all' && m.type !== pickerType) return false;
      if (!q) return true;
      return m.title.toLowerCase().includes(q) || (m.folderPath || '').toLowerCase().includes(q);
    });
  }, [selectedCollection, mediaLibrary, pickerSearch, pickerType]);

  return (
    <div id="collections-tab-view" className="space-y-6 pb-12">
      {actionError && (
        <div
          id="collections-retry-banner"
          role="alert"
          className="bg-rose-950/80 border border-rose-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100 shadow-lg"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="font-medium truncate">{actionError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {retryAction && (
              <button
                type="button"
                onClick={async () => {
                  setActionError(null);
                  try {
                    await retryAction();
                    setRetryAction(null);
                  } catch (err: unknown) {
                    setActionError(err instanceof Error ? err.message : 'Retry failed.');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActionError(null);
                setRetryAction(null);
              }}
              className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {selectedCollection ? (
        <CollectionDetailView
          selectedCollection={selectedCollection}
          detailTypeFilter={detailTypeFilter}
          setDetailTypeFilter={setDetailTypeFilter}
          detailSearch={detailSearch}
          setDetailSearch={setDetailSearch}
          detailFilteredItems={detailFilteredItems}
          formatSourceLabel={formatSourceLabel}
          onBack={() => {
            setSelectedCollectionId(null);
            setDetailTypeFilter('all');
            setDetailSearch('');
          }}
          onOpenAddItems={() => {
            setPickerSearch('');
            setPickerType('all');
            setIsAddItemsOpen(true);
          }}
          onOpenEdit={(col) => openEditModal(col)}
          onDelete={handleDelete}
          onPlayMedia={onPlayMedia}
          onOpenDetails={onOpenDetails}
          onPushToSamba={onPushToSamba}
          onRemoveItem={handleRemoveItemFromCollection}
          onBulkRemoveItems={handleBulkRemoveItemsFromCollection}
        />
      ) : (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs text-indigo-400 font-medium">
                  <Layers className="w-4 h-4" />
                  <span>Unified Franchises & Custom Universes</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  Collections & Universes
                </h1>
                <p className="text-sm text-slate-400 max-w-2xl">
                  Group movies, TV series, and music together into custom universes like MCU or Star Wars. Folders inside{' '}
                  <code className="text-slate-200 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 font-mono text-xs">
                    Franchises/$parentfolder/
                  </code>{' '}
                  or{' '}
                  <code className="text-slate-200 bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 font-mono text-xs">
                    collections/$parentfolder/
                  </code>{' '}
                  are automatically grouped by their parent folder name.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  id="collections-create-btn"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Collection</span>
                </button>
                {onNavigateToSearch && (
                  <button
                    onClick={onNavigateToSearch}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Browse Library</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-800 tabular-nums">
              <div className="bg-slate-950 border border-slate-800/80 rounded-lg px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Collections</div>
                <div className="text-xl font-bold text-white mt-0.5">{stats.total}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800/80 rounded-lg px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Folder-Detected</div>
                <div className="text-xl font-bold text-cyan-300 mt-0.5">{stats.folderCount}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800/80 rounded-lg px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Custom Universes</div>
                <div className="text-xl font-bold text-indigo-300 mt-0.5">{stats.customCount}</div>
              </div>
              <div className="bg-slate-950 border border-slate-800/80 rounded-lg px-4 py-3">
                <div className="text-[11px] uppercase tracking-wider text-slate-400">Joined Media Items</div>
                <div className="text-xl font-bold text-emerald-300 mt-0.5">{stats.totalJoinedItems}</div>
              </div>
            </div>
          </div>

          <SmartCollectionsSection
            mediaLibrary={mediaLibrary}
            onOpenDetails={onOpenDetails}
            onPlayMedia={onPlayMedia}
          />

          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 p-1 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All Collections' },
                  { id: 'folder', label: 'Folder-Detected' },
                  { id: 'custom', label: 'Custom Universes' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setOriginFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    originFilter === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2.5 flex-1 md:max-w-lg justify-end">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="collections-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search collections, folders, or titles..."
                  className="w-full bg-slate-900 border border-slate-800 focus:border-indigo-500 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none"
                />
              </div>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="count-desc">Most Titles</option>
                <option value="name-asc">Name A–Z</option>
                <option value="movies-desc">Movies Count</option>
              </select>
            </div>
          </div>

          {filteredCollections.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
              {filteredCollections.map((col) => {
                const originBadge =
                  col.source === 'folder'
                    ? 'Folder'
                    : col.source === 'hybrid'
                    ? 'Hybrid'
                    : col.source === 'auto-franchise'
                    ? 'Auto'
                    : 'Custom';

                return (
                  <div
                    key={col.id}
                    onClick={() => setSelectedCollectionId(col.id)}
                    className="group flex flex-col cursor-pointer focus:outline-none"
                  >
                    <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-slate-950 border border-slate-800 group-hover:border-indigo-500/70 shadow-lg transition-all duration-300 group-hover:-translate-y-0.5">
                      <CollectionCollageThumbnail
                        collection={col}
                        className="w-full h-full opacity-90 group-hover:opacity-100 group-hover:scale-[1.03] transition-all duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/50 pointer-events-none" />
                      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                        <span className="px-2 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-sm border border-slate-800/90 text-[10px] font-medium text-slate-200 truncate">
                          {originBadge}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-sm border border-slate-800/90 text-[11px] font-mono font-semibold text-indigo-300 tabular-nums shrink-0">
                          {col.items.length}
                        </span>
                      </div>
                      <div className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
                        <button
                          type="button"
                          onClick={(e) => openEditModal(col, e)}
                          title={`Edit ${col.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/90 hover:bg-indigo-600 text-slate-200 hover:text-white border border-slate-700/80 hover:border-indigo-500 text-[11px] font-medium shadow-md transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 px-0.5 space-y-1">
                      <h3 className="text-sm font-bold text-white truncate group-hover:text-indigo-300 transition-colors">
                        {col.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                        {col.movies.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Film className="w-3 h-3 text-cyan-400" />
                            <span>{col.movies.length}</span>
                          </span>
                        )}
                        {col.series.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Tv className="w-3 h-3 text-purple-400" />
                            <span>{col.series.length}</span>
                          </span>
                        )}
                        {col.music.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <Music className="w-3 h-3 text-emerald-400" />
                            <span>{col.music.length}</span>
                          </span>
                        )}
                        {col.items.length === 0 && (
                          <span className="text-slate-500">Empty collection</span>
                        )}
                      </div>
                      {col.folderPath && (
                        <p className="text-[10px] font-mono text-slate-500 truncate">
                          {col.folderPath}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto text-indigo-400">
                <Layers className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-white">No collections matched your filter</h3>
                <p className="text-xs text-slate-400">
                  Create a custom universe like MCU or Star Wars, or import folders under{' '}
                  <code className="text-slate-300">Franchises/&lt;Name&gt;/</code> or{' '}
                  <code className="text-slate-300">collections/&lt;Name&gt;/</code> to group items automatically.
                </p>
              </div>
              <button
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Collection</span>
              </button>
            </div>
          )}
        </div>
      )}

      <CollectionEditorModal
        isOpen={isEditorOpen}
        editingTarget={editingTarget}
        formName={formName}
        setFormName={setFormName}
        formDescription={formDescription}
        setFormDescription={setFormDescription}
        formPosterUrl={formPosterUrl}
        setFormPosterUrl={setFormPosterUrl}
        formSelectedIds={formSelectedIds}
        pickerSearch={pickerSearch}
        setPickerSearch={setPickerSearch}
        pickerType={pickerType}
        setPickerType={setPickerType}
        pickerCandidates={pickerCandidates}
        isSaving={isSaving}
        formError={formError}
        onToggleItem={togglePickerItem}
        onSubmit={handleSaveCollection}
        onClose={() => setIsEditorOpen(false)}
      />

      <CollectionAddItemsModal
        isOpen={isAddItemsOpen}
        selectedCollection={selectedCollection}
        pickerSearch={pickerSearch}
        setPickerSearch={setPickerSearch}
        pickerType={pickerType}
        setPickerType={setPickerType}
        candidates={unaddedItemsForDetail}
        onQuickAdd={handleQuickAddItemToCollection}
        onClose={() => setIsAddItemsOpen(false)}
      />
    </div>
  );
});
