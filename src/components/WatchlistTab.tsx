import React, { useState, useEffect, useMemo } from 'react';
import { buildLocalPosterDataUri } from '../utils/artworkFallback';
import {
  Bookmark,
  Play,
  Eye,
  Trash2,
  HardDrive,
  Search,
  Film,
  Tv,
  Music,
  Star,
  Calendar,
  Layers,
  ArrowRight,
  RefreshCw,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  X,
  CheckSquare,
  Square,
  Download,
  FolderPlus,
} from 'lucide-react';
import { MediaCollection, MediaMetadata, MediaType, WatchlistItem, SambaConfig } from '../types';

interface WatchlistTabProps {
  onPlayMedia: (media: MediaMetadata) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onPushToSamba?: (media: MediaMetadata) => void;
  onNavigateToSearch?: () => void;
  sambaConfig?: SambaConfig;
  allMediaLibrary?: MediaMetadata[];
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  onWatchlistCountChange?: (count: number) => void;
  customCollections?: MediaCollection[];
  onAddItemsToCollection?: (collectionId: string, items: MediaMetadata[]) => Promise<void> | void;
  onShowToast?: (msg: string) => void;
}

export const WatchlistTab: React.FC<WatchlistTabProps> = React.memo(({
  onPlayMedia,
  onOpenDetails,
  onPushToSamba,
  onNavigateToSearch,
  sambaConfig,
  allMediaLibrary = [],
  onOpenInNfoStudio,
  onWatchlistCountChange,
  customCollections = [],
  onAddItemsToCollection,
  onShowToast,
}) => {
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [counts, setCounts] = useState({ all: 0, series: 0, movie: 0, album: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | MediaType>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<
    'added_at' | 'rating-desc' | 'rating-asc' | 'year-desc' | 'year-asc' | 'title-asc' | 'title-desc'
  >('added_at');
  const [pushedIds, setPushedIds] = useState<Record<string, boolean>>({});
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [smartPreset, setSmartPreset] = useState<'all' | 'top-rated' | 'recent-week' | 'vault-linked'>('all');
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedMediaIds, setSelectedMediaIds] = useState<Set<string>>(new Set());
  const [targetCollectionId, setTargetCollectionId] = useState<string>('');
  const [isBulkWorking, setIsBulkWorking] = useState(false);

  const hasActiveFilters =
    selectedType !== 'all' ||
    searchQuery.trim().length > 0 ||
    minRating > 0 ||
    sortBy !== 'added_at' ||
    smartPreset !== 'all';

  const fetchWatchlist = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (selectedType !== 'all') params.set('type', selectedType);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (minRating > 0) params.set('minRating', String(minRating));
      if (sortBy !== 'added_at') params.set('sort', sortBy);

      const queryString = params.toString();
      const url = queryString ? `/api/db/watchlist?${queryString}` : '/api/db/watchlist';
      const res = await fetch(url);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !Array.isArray(data.watchlist)) {
        throw new Error(data?.error || data?.message || `Failed to load watchlist (HTTP ${res.status}).`);
      }
      setWatchlist(data.watchlist);

      if (!queryString) {
        const list = data.watchlist as WatchlistItem[];
        setCounts({
          all: list.length,
          series: list.filter((w) => w.media_type === 'series').length,
          movie: list.filter((w) => w.media_type === 'movie').length,
          album: list.filter((w) => w.media_type === 'album').length,
        });
        if (onWatchlistCountChange) {
          onWatchlistCountChange(list.length);
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load watchlist from SQLite.';
      console.error('Failed to load watchlist from SQLite:', err);
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchWatchlist();
    }, searchQuery.trim() ? 150 : 0);
    return () => clearTimeout(timer);
  }, [selectedType, minRating, sortBy, searchQuery]);

  const handleRemove = async (mediaId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRemovingId(mediaId);
    setError(null);
    try {
      const res = await fetch(`/api/db/watchlist/${encodeURIComponent(mediaId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || data?.message || `Failed to remove item (HTTP ${res.status}).`);
      }
      const removed = watchlist.find((item) => item.media_id === mediaId);
      setWatchlist((prev) => prev.filter((item) => item.media_id !== mediaId));
      setCounts((prev) => {
        const next = {
          all: Math.max(0, prev.all - 1),
          series: removed?.media_type === 'series' ? Math.max(0, prev.series - 1) : prev.series,
          movie: removed?.media_type === 'movie' ? Math.max(0, prev.movie - 1) : prev.movie,
          album: removed?.media_type === 'album' ? Math.max(0, prev.album - 1) : prev.album,
        };
        if (onWatchlistCountChange) {
          onWatchlistCountChange(next.all);
        }
        return next;
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to remove item from watchlist.';
      console.error('Failed to remove from watchlist:', err);
      setError(message);
    } finally {
      setRemovingId(null);
    }
  };

  // Resolve full MediaMetadata object or reconstruct from watchlist row
  const resolveMediaObject = (item: WatchlistItem): MediaMetadata => {
    const existing = allMediaLibrary.find(
      (m) => m.id === item.media_id || m.title.toLowerCase() === item.title.toLowerCase()
    );
    if (existing) return existing;

    let parsedGenres: string[] = [];
    try {
      if (item.genres) {
        parsedGenres = JSON.parse(item.genres);
      }
    } catch {
      parsedGenres = item.genres ? item.genres.split(',').map((g) => g.trim()) : [];
    }

    return {
      id: item.media_id,
      title: item.title,
      type: item.media_type,
      year: item.year || 2024,
      rating: item.rating || 8.5,
      posterUrl: item.poster_url || buildLocalPosterDataUri(item.title, item.media_type),
      overview: item.synopsis || 'Saved to Watchlist',
      genres: parsedGenres.length > 0 ? parsedGenres : ['Drama'],
      recommendedFolderStructure: item.media_type === 'series'
        ? `TV Shows/${item.title} (${item.year || 2024})/Season 01/`
        : `Movies/${item.title} (${item.year || 2024})/`,
      recommendedFilenames: [
        item.media_type === 'series' ? 'tvshow.nfo' : item.media_type === 'movie' ? 'movie.nfo' : 'album.nfo',
        'poster.jpg',
      ],
      source: 'sqlite-watchlist',
    };
  };

  const handlePush = (item: WatchlistItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const media = resolveMediaObject(item);
    if (onPushToSamba) {
      onPushToSamba(media);
    }
    setPushedIds((prev) => ({ ...prev, [item.media_id]: true }));
    setTimeout(() => {
      setPushedIds((prev) => ({ ...prev, [item.media_id]: false }));
    }, 3000);
  };

  const handlePlay = (item: WatchlistItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const media = resolveMediaObject(item);
    onPlayMedia(media);
  };

  const handleCardClick = (item: WatchlistItem) => {
    if (isSelectMode) {
      setSelectedMediaIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.media_id)) next.delete(item.media_id);
        else next.add(item.media_id);
        return next;
      });
      return;
    }
    const media = resolveMediaObject(item);
    onOpenDetails(media);
  };

  const filteredItems = useMemo(() => {
    if (smartPreset === 'all') return watchlist;
    if (smartPreset === 'top-rated') {
      return watchlist.filter((item) => (item.rating || 0) >= 8);
    }
    if (smartPreset === 'recent-week') {
      const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      return watchlist.filter((item) => {
        const ts = item.added_at ? new Date(item.added_at).getTime() : 0;
        return Number.isFinite(ts) && ts >= weekAgoMs;
      });
    }
    if (smartPreset === 'vault-linked') {
      const libIds = new Set(allMediaLibrary.map((m) => m.id));
      return watchlist.filter((item) => libIds.has(item.media_id));
    }
    return watchlist;
  }, [watchlist, smartPreset, allMediaLibrary]);

  const handleBulkRemoveSelected = async () => {
    if (selectedMediaIds.size === 0) return;
    setIsBulkWorking(true);
    setError(null);
    const idsToDelete = Array.from(selectedMediaIds);
    const deletedSet = new Set<string>();
    try {
      for (const mediaId of idsToDelete) {
        const res = await fetch(`/api/db/watchlist/${encodeURIComponent(mediaId)}`, { method: 'DELETE' });
        if (res.ok) deletedSet.add(mediaId);
      }
      if (deletedSet.size > 0) {
        const nextList = watchlist.filter((w) => !deletedSet.has(w.media_id));
        setWatchlist(nextList);
        const nextCounts = {
          all: Math.max(0, counts.all - deletedSet.size),
          series: nextList.filter((w) => w.media_type === 'series').length,
          movie: nextList.filter((w) => w.media_type === 'movie').length,
          album: nextList.filter((w) => w.media_type === 'album').length,
        };
        setCounts(nextCounts);
        onWatchlistCountChange?.(nextCounts.all);
        onShowToast?.(`Removed ${deletedSet.size} item(s) from Watchlist.`);
      }
      setSelectedMediaIds(new Set());
      setIsSelectMode(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bulk remove failed.');
    } finally {
      setIsBulkWorking(false);
    }
  };

  const handleBulkAddToCollection = async () => {
    if (selectedMediaIds.size === 0 || !targetCollectionId || !onAddItemsToCollection) return;
    const selectedObjects = filteredItems
      .filter((item) => selectedMediaIds.has(item.media_id))
      .map(resolveMediaObject);
    if (selectedObjects.length === 0) return;
    setIsBulkWorking(true);
    try {
      await onAddItemsToCollection(targetCollectionId, selectedObjects);
      onShowToast?.(`Added ${selectedObjects.length} watchlist item(s) to collection.`);
      setSelectedMediaIds(new Set());
      setIsSelectMode(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed adding selected items to collection.');
    } finally {
      setIsBulkWorking(false);
    }
  };

  const handleBulkExportJson = () => {
    const selectedObjects = filteredItems
      .filter((item) => selectedMediaIds.has(item.media_id))
      .map(resolveMediaObject);
    if (selectedObjects.length === 0) return;
    const blob = new Blob([JSON.stringify(selectedObjects, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sambavault-watchlist-selection-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast?.(`Exported ${selectedObjects.length} watchlist item(s) as JSON.`);
  };

  const seriesCount = counts.series;
  const moviesCount = counts.movie;
  const albumsCount = counts.album;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-amber-950/30 to-slate-900 border border-amber-500/20 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold mb-2">
              <Bookmark className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span>SQLite Watchlist Vault</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight flex items-center gap-3">
              <span>My Watchlist</span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-sm font-mono font-bold">
                {counts.all} {counts.all === 1 ? 'item' : 'items'}
              </span>
            </h1>
            <p className="mt-1 text-sm text-slate-300">
              Personal bookmarked titles saved permanently in SQLite. Stream them, view details, or push to Samba share anytime.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btn-refresh-watchlist"
              onClick={fetchWatchlist}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              id="btn-browse-library-watchlist"
              onClick={onNavigateToSearch}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-lg shadow-amber-600/25 transition cursor-pointer"
            >
              <span>Browse Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Inline Error Banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs shadow-lg"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className="leading-relaxed break-words">{error}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchWatchlist}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white font-semibold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="p-1.5 rounded-lg hover:bg-rose-900/60 text-rose-300 hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {/* Type Tabs */}
        <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs overflow-x-auto shrink-0">
          <button
            onClick={() => setSelectedType('all')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'all'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>All ({counts.all})</span>
          </button>
          <button
            onClick={() => setSelectedType('series')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'series'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Tv className="w-3.5 h-3.5" />
            <span>Series ({seriesCount})</span>
          </button>
          <button
            onClick={() => setSelectedType('movie')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'movie'
                ? 'bg-cyan-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Movies ({moviesCount})</span>
          </button>
          <button
            onClick={() => setSelectedType('album')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer whitespace-nowrap ${
              selectedType === 'album'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>Music ({albumsCount})</span>
          </button>
        </div>

        {/* Rating, Sort, and Search Controls */}
        <div className="flex flex-wrap items-center gap-2 flex-1 sm:justify-end">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search within your watchlist..."
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <select
            aria-label="Minimum rating filter"
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value={0}>Any Rating</option>
            <option value={6}>6.0+ Rating</option>
            <option value={7}>7.0+ Rating</option>
            <option value={8}>8.0+ Rating</option>
            <option value={9}>9.0+ Rating</option>
          </select>

          <select
            aria-label="Sort watchlist"
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as
                  | 'added_at'
                  | 'rating-desc'
                  | 'rating-asc'
                  | 'year-desc'
                  | 'year-asc'
                  | 'title-asc'
                  | 'title-desc'
              )
            }
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 cursor-pointer"
          >
            <option value="added_at">Recently Added</option>
            <option value="rating-desc">Highest Rated</option>
            <option value="rating-asc">Lowest Rated</option>
            <option value="year-desc">Newest Year</option>
            <option value="year-asc">Oldest Year</option>
            <option value="title-asc">Title (A–Z)</option>
            <option value="title-desc">Title (Z–A)</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setIsSelectMode((prev) => !prev);
              setSelectedMediaIds(new Set());
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              isSelectMode
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{isSelectMode ? 'Done' : 'Bulk Select'}</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSelectedType('all');
                setSearchQuery('');
                setMinRating(0);
                setSortBy('added_at');
                setSmartPreset('all');
              }}
              className="flex items-center gap-1 px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Smart Filters & Bulk Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-900/70 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-500 font-medium mr-1">Smart Filters:</span>
          {(
            [
              { id: 'all', label: 'All Saved' },
              { id: 'top-rated', label: '8.0+ Rated' },
              { id: 'recent-week', label: 'Added This Week' },
              { id: 'vault-linked', label: 'Linked in Vault' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setSmartPreset(preset.id)}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                smartPreset === preset.id
                  ? 'bg-amber-600/25 text-amber-300 border border-amber-500/40'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {isSelectMode && (
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="text-slate-300 font-semibold">{selectedMediaIds.size} selected</span>
            <button
              type="button"
              onClick={() => setSelectedMediaIds(new Set(filteredItems.map((i) => i.media_id)))}
              className="text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
            >
              Select All ({filteredItems.length})
            </button>
            {selectedMediaIds.size > 0 && (
              <button
                type="button"
                onClick={() => setSelectedMediaIds(new Set())}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
            {onAddItemsToCollection && customCollections.length > 0 && (
              <div className="flex items-center gap-1">
                <select
                  aria-label="Choose collection for bulk add"
                  value={targetCollectionId}
                  onChange={(e) => setTargetCollectionId(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-200"
                >
                  <option value="">Add to Collection...</option>
                  {customCollections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!targetCollectionId || selectedMediaIds.size === 0 || isBulkWorking}
                  onClick={() => void handleBulkAddToCollection()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
            )}
            <button
              type="button"
              disabled={selectedMediaIds.size === 0}
              onClick={handleBulkExportJson}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <button
              type="button"
              disabled={selectedMediaIds.size === 0 || isBulkWorking}
              onClick={() => void handleBulkRemoveSelected()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          </div>
        )}
      </div>

      {/* Watchlist Grid */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {filteredItems.map((item) => {
            const isPushed = Boolean(pushedIds[item.media_id]);
            const isRemoving = removingId === item.media_id;
            const isSelected = selectedMediaIds.has(item.media_id);
            let genresList: string[] = [];
            try {
              if (item.genres) genresList = JSON.parse(item.genres);
            } catch {
              genresList = item.genres ? item.genres.split(',') : [];
            }

            return (
              <div
                key={item.id || item.media_id}
                id={`watchlist-card-${item.media_id}`}
                onClick={() => handleCardClick(item)}
                className={`group relative bg-slate-900 border rounded-2xl overflow-hidden transition-all duration-300 flex flex-col cursor-pointer ${
                  isSelectMode && isSelected
                    ? 'border-amber-500 ring-1 ring-amber-500/50 shadow-xl shadow-amber-500/10'
                    : 'border-slate-800 hover:border-amber-500/60 hover:shadow-xl hover:shadow-amber-500/10'
                }`}
              >
                {/* Poster & Quick Action Overlay */}
                <div className="relative aspect-[2/3] w-full bg-slate-950 overflow-hidden">
                  {isSelectMode && (
                    <div className="absolute top-2.5 left-2.5 z-20 p-1 rounded-md bg-slate-950/85 border border-slate-700 text-amber-400">
                      {isSelected ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4 text-slate-400" />}
                    </div>
                  )}
                  <img
                    src={item.poster_url || buildLocalPosterDataUri(item.title, item.media_type)}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />

                  {/* Gradient Overlay */}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-black/40 opacity-80 group-hover:opacity-90 transition-opacity" />

                  {/* Top Badges */}
                  <div className={`absolute top-2.5 right-2.5 flex items-center justify-between pointer-events-none ${isSelectMode ? 'left-11' : 'left-2.5'}`}>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider backdrop-blur-md shadow-sm ${
                        item.media_type === 'series'
                          ? 'bg-purple-900/80 text-purple-200 border border-purple-700/50'
                          : item.media_type === 'movie'
                          ? 'bg-cyan-900/80 text-cyan-200 border border-cyan-700/50'
                          : 'bg-emerald-900/80 text-emerald-200 border border-emerald-700/50'
                      }`}
                    >
                      {item.media_type === 'series' ? 'TV Series' : item.media_type === 'movie' ? 'Movie' : 'Album'}
                    </span>

                    {/* Remove from watchlist button */}
                    <button
                      type="button"
                      onClick={(e) => handleRemove(item.media_id, e)}
                      disabled={isRemoving}
                      title="Remove from Watchlist"
                      className="pointer-events-auto p-1.5 rounded-full bg-black/60 hover:bg-rose-900/80 text-amber-400 hover:text-rose-200 border border-white/10 transition cursor-pointer backdrop-blur-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Center Play Button on Hover */}
                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => handlePlay(item, e)}
                      className="w-12 h-12 rounded-full bg-amber-600/90 hover:bg-amber-500 text-white flex items-center justify-center shadow-2xl transition-transform hover:scale-110 cursor-pointer"
                      title="Play Media"
                    >
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </button>
                  </div>

                  {/* Bottom Rating & Year Badge inside poster */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-xs text-white">
                    {item.rating && (
                      <span className="flex items-center gap-1 font-bold text-amber-400 text-xs drop-shadow-md">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        <span>{item.rating}</span>
                      </span>
                    )}
                    {item.year && (
                      <span className="text-[11px] text-slate-300 font-mono font-medium drop-shadow-md">
                        {item.year}
                      </span>
                    )}
                  </div>
                </div>

                {/* Content Section */}
                <div className="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-white group-hover:text-amber-400 transition-colors line-clamp-1">
                      {item.title}
                    </h3>
                    {item.synopsis && (
                      <p className="text-[11px] text-slate-400 line-clamp-2 mt-1 leading-relaxed">
                        {item.synopsis}
                      </p>
                    )}
                  </div>

                  {/* Genres Tags */}
                  {genresList.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {genresList.slice(0, 2).map((g) => (
                        <span
                          key={g}
                          className="px-1.5 py-0.5 rounded bg-slate-800/80 text-[10px] text-slate-300 border border-slate-700/50"
                        >
                          {g.trim()}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1 text-[11px]">
                    <span className="text-slate-500 font-mono text-[10px] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-500" />
                      <span>{item.added_at ? new Date(item.added_at).toLocaleDateString() : 'Saved'}</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => handlePlay(item, e)}
                        className="px-2 py-1 rounded-lg bg-indigo-600/80 hover:bg-indigo-600 text-white text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
                        title="Stream Now"
                      >
                        <Play className="w-3 h-3 fill-white" />
                        <span>Play</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handlePush(item, e)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                          isPushed
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700'
                        }`}
                        title="Push to Samba Share"
                      >
                        {isPushed ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-white" />
                            <span>Pushed</span>
                          </>
                        ) : (
                          <>
                            <HardDrive className="w-3 h-3 text-emerald-400" />
                            <span>SMB</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Empty Watchlist State */
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center space-y-4 shadow-xl">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
            <Bookmark className="w-8 h-8 fill-amber-400/30" />
          </div>
          <h3 className="text-lg font-bold text-white">Your Watchlist is Empty</h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            Mark movies, TV shows, and albums by clicking the bookmark button on any card in the Media Search library. They will be saved permanently in your SQLite database here.
          </p>
          <div className="pt-2">
            <button
              id="btn-empty-watchlist-explore"
              onClick={onNavigateToSearch}
              className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-lg shadow-amber-600/30 transition cursor-pointer inline-flex items-center gap-2"
            >
              <Search className="w-4 h-4" />
              <span>Explore All Media Library</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
