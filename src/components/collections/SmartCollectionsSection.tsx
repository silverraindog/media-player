import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Plus,
  Trash2,
  Play,
  Film,
  Tv,
  Music,
  X,
  SlidersHorizontal,
  ChevronRight,
  Database,
} from 'lucide-react';
import { EpisodeMetadata, MediaMetadata, MediaType, SmartPlaylist, TrackMetadata } from '../../types';
import {
  SmartCollectionDefinition,
  SmartCollectionRule,
  SMART_COLLECTION_PRESETS,
  evaluateSmartCollection,
  formatSmartRuleSummary,
  loadSmartCollections,
  saveSmartCollections,
  toSmartPlaylistPayload,
  fromSmartPlaylistRecord,
  clearLegacySmartCollections,
} from '../../utils/smartCollectionRules';
import { generateId } from '../../utils/idGenerator';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';
import { resolveBackendUrl } from '../../lib/api';

interface SmartCollectionsSectionProps {
  mediaLibrary: MediaMetadata[];
  onOpenDetails: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata, episode?: EpisodeMetadata, track?: TrackMetadata) => void;
}

export const SmartCollectionsSection: React.FC<SmartCollectionsSectionProps> = ({
  mediaLibrary,
  onOpenDetails,
  onPlayMedia,
}) => {
  const [smartCollections, setSmartCollections] = useState<SmartCollectionDefinition[]>(() =>
    loadSmartCollections()
  );
  const [isSyncedDb, setIsSyncedDb] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isCreatorOpen, setIsCreatorOpen] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mediaType, setMediaType] = useState<'all' | MediaType>('all');
  const [genre, setGenre] = useState('');
  const [minRating, setMinRating] = useState('');
  const [yearMin, setYearMin] = useState('');
  const [yearMax, setYearMax] = useState('');
  const [keyword, setKeyword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(resolveBackendUrl('/api/playlists'));
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data?.success || !Array.isArray(data.playlists)) return;
        const fromDb = (data.playlists as SmartPlaylist[])
          .map((pl) => fromSmartPlaylistRecord(pl))
          .filter((entry): entry is SmartCollectionDefinition => entry !== null);

        const legacy = loadSmartCollections();
        if (legacy.length > 0) {
          const existingIds = new Set(fromDb.map((d) => d.id));
          const toMigrate = legacy.filter((l) => !existingIds.has(l.id));
          for (const item of toMigrate) {
            await fetch(resolveBackendUrl('/api/playlists'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(toSmartPlaylistPayload(item)),
            }).catch(() => {});
          }
          clearLegacySmartCollections();
          const merged = [...toMigrate, ...fromDb];
          if (!cancelled) {
            setSmartCollections(merged);
            setIsSyncedDb(true);
          }
        } else if (!cancelled) {
          setSmartCollections(fromDb);
          setIsSyncedDb(true);
        }
      } catch {
        // Keep localStorage cache silently when backend is unreachable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistCreate = (created: SmartCollectionDefinition, next: SmartCollectionDefinition[]) => {
    setSmartCollections(next);
    saveSmartCollections(next);
    fetch(resolveBackendUrl('/api/playlists'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(toSmartPlaylistPayload(created)),
    })
      .then((res) => {
        if (res.ok) setIsSyncedDb(true);
      })
      .catch(() => {});
  };

  const persistDelete = (id: string, next: SmartCollectionDefinition[]) => {
    setSmartCollections(next);
    saveSmartCollections(next);
    fetch(resolveBackendUrl(`/api/playlists/${encodeURIComponent(id)}`), {
      method: 'DELETE',
    }).catch(() => {});
  };

  const evaluated = useMemo(
    () =>
      smartCollections.map((def) => ({
        def,
        matches: evaluateSmartCollection(mediaLibrary, def.rule),
      })),
    [smartCollections, mediaLibrary]
  );

  const activeEntry = useMemo(
    () => evaluated.find((entry) => entry.def.id === activeId) || null,
    [evaluated, activeId]
  );

  const draftRule: SmartCollectionRule = useMemo(() => {
    const parsedMinRating = minRating.trim() ? Number(minRating) : undefined;
    const parsedYearMin = yearMin.trim() ? Number(yearMin) : undefined;
    const parsedYearMax = yearMax.trim() ? Number(yearMax) : undefined;
    return {
      mediaType,
      genre: genre.trim() || undefined,
      minRating: Number.isFinite(parsedMinRating) ? parsedMinRating : undefined,
      yearMin: Number.isFinite(parsedYearMin) ? parsedYearMin : undefined,
      yearMax: Number.isFinite(parsedYearMax) ? parsedYearMax : undefined,
      keyword: keyword.trim() || undefined,
    };
  }, [mediaType, genre, minRating, yearMin, yearMax, keyword]);

  const liveMatchCount = useMemo(
    () => evaluateSmartCollection(mediaLibrary, draftRule).length,
    [mediaLibrary, draftRule]
  );

  const handleAddPreset = (preset: (typeof SMART_COLLECTION_PRESETS)[number]) => {
    const exists = smartCollections.some(
      (c) => c.name.trim().toLowerCase() === preset.name.trim().toLowerCase()
    );
    if (exists) {
      const existing = smartCollections.find(
        (c) => c.name.trim().toLowerCase() === preset.name.trim().toLowerCase()
      );
      if (existing) setActiveId(existing.id);
      return;
    }
    const created: SmartCollectionDefinition = {
      id: generateId('smart-col'),
      name: preset.name,
      description: preset.description,
      rule: preset.rule,
      createdAt: new Date().toISOString(),
    };
    persistCreate(created, [created, ...smartCollections]);
    setActiveId(created.id);
  };

  const resetForm = () => {
    setName('');
    setDescription('');
    setMediaType('all');
    setGenre('');
    setMinRating('');
    setYearMin('');
    setYearMax('');
    setKeyword('');
    setFormError(null);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Smart collection name is required.');
      return;
    }
    const created: SmartCollectionDefinition = {
      id: generateId('smart-col'),
      name: trimmed,
      description: description.trim() || formatSmartRuleSummary(draftRule),
      rule: draftRule,
      createdAt: new Date().toISOString(),
    };
    persistCreate(created, [created, ...smartCollections]);
    setActiveId(created.id);
    resetForm();
    setIsCreatorOpen(false);
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = smartCollections.filter((c) => c.id !== id);
    persistDelete(id, next);
    if (activeId === id) setActiveId(null);
  };

  return (
    <div
      id="smart-collections-section"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            <span>Dynamic Smart Collections</span>
            <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[10px] font-mono tabular-nums">
              {smartCollections.length}
            </span>
            {isSyncedDb && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[10px] font-medium">
                <Database className="w-2.5 h-2.5" />
                SQLite Synced
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Rule-based collections that update automatically as your library grows.
          </p>
        </div>

        <button
          type="button"
          id="btn-new-smart-collection"
          onClick={() => {
            resetForm();
            setIsCreatorOpen((prev) => !prev);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition cursor-pointer shrink-0 self-start sm:self-auto"
        >
          {isCreatorOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{isCreatorOpen ? 'Close Builder' : 'New Smart Rule'}</span>
        </button>
      </div>

      {/* Quick Starter Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-slate-500 font-medium">Quick Presets:</span>
        {SMART_COLLECTION_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            onClick={() => handleAddPreset(preset)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-[11px] text-slate-300 hover:text-cyan-200 transition cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-cyan-400" />
            <span>{preset.name}</span>
          </button>
        ))}
      </div>

      {/* Creator Form */}
      {isCreatorOpen && (
        <form
          onSubmit={handleCreate}
          className="bg-slate-950 border border-cyan-500/30 rounded-xl p-4 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Rule Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Top 90s Thrillers"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Media Type</label>
              <select
                value={mediaType}
                onChange={(e) => setMediaType(e.target.value as 'all' | MediaType)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
              >
                <option value="all">All Types</option>
                <option value="movie">Movies Only</option>
                <option value="series">TV Series Only</option>
                <option value="album">Music Albums Only</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Genre Contains</label>
              <input
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g., Sci-Fi"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Min Rating</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="10"
                value={minRating}
                onChange={(e) => setMinRating(e.target.value)}
                placeholder="8.0"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Year From</label>
              <input
                type="number"
                value={yearMin}
                onChange={(e) => setYearMin(e.target.value)}
                placeholder="2015"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Year To</label>
              <input
                type="number"
                value={yearMax}
                onChange={(e) => setYearMax(e.target.value)}
                placeholder="2026"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1 font-medium">Keyword / Tag</label>
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="e.g., 4K, HDR, Nolan"
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          {formError && <p className="text-rose-400 text-[11px] font-medium">{formError}</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-cyan-300 font-mono tabular-nums">
              Live preview: {liveMatchCount} matching {liveMatchCount === 1 ? 'item' : 'items'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsCreatorOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold cursor-pointer"
              >
                Save Smart Collection
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Saved Smart Collections List */}
      {evaluated.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {evaluated.map(({ def, matches }) => {
            const isActive = activeId === def.id;
            return (
              <div
                key={def.id}
                onClick={() => setActiveId(isActive ? null : def.id)}
                className={`group rounded-xl border p-3.5 transition cursor-pointer flex items-center justify-between gap-3 ${
                  isActive
                    ? 'bg-cyan-950/30 border-cyan-500/60 shadow-lg shadow-cyan-500/10'
                    : 'bg-slate-950 border-slate-800 hover:border-cyan-500/40'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white truncate">{def.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-mono font-semibold tabular-nums shrink-0">
                      {matches.length}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    {formatSmartRuleSummary(def.rule)}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => handleDelete(def.id, e)}
                    aria-label={`Delete ${def.name}`}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform ${
                      isActive ? 'rotate-90 text-cyan-400' : 'group-hover:text-slate-300'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Smart Collection Items Preview */}
      {activeEntry && (
        <div className="pt-3 border-t border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-cyan-300 flex items-center gap-2">
              <span>{activeEntry.def.name}</span>
              <span className="text-slate-400 font-normal">
                ({activeEntry.matches.length} matching items)
              </span>
            </h4>
            <button
              type="button"
              onClick={() => setActiveId(null)}
              className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
            >
              Collapse
            </button>
          </div>

          {activeEntry.matches.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center bg-slate-950/60 border border-slate-800 rounded-lg">
              No items in your current library match this rule yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {activeEntry.matches.slice(0, 12).map((item) => (
                <div
                  key={item.id}
                  onClick={() => onOpenDetails(item)}
                  className="bg-slate-950 border border-slate-800 hover:border-cyan-500/50 rounded-xl p-2.5 flex items-center gap-3 cursor-pointer transition group"
                >
                  <img
                    src={item.posterUrl || buildLocalPosterDataUri(item.title, item.type)}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-11 h-16 rounded-lg object-cover shrink-0 bg-slate-900 border border-slate-800"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-semibold text-white truncate group-hover:text-cyan-300 transition">
                      {item.title}
                    </div>
                    <div className="flex items-center gap-2 text-[10px] text-slate-400">
                      <span className="inline-flex items-center gap-0.5 capitalize">
                        {item.type === 'movie' ? (
                          <Film className="w-3 h-3 text-cyan-400" />
                        ) : item.type === 'series' ? (
                          <Tv className="w-3 h-3 text-purple-400" />
                        ) : (
                          <Music className="w-3 h-3 text-emerald-400" />
                        )}
                        {item.type}
                      </span>
                      {item.year && <span className="font-mono">{item.year}</span>}
                      {typeof item.rating === 'number' && (
                        <span className="text-amber-400 font-semibold">{item.rating.toFixed(1)}</span>
                      )}
                    </div>
                    {onPlayMedia && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayMedia(item);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-600/80 hover:bg-indigo-500 text-white text-[10px] font-semibold cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5 fill-white" />
                        <span>Play</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          {activeEntry.matches.length > 12 && (
            <p className="text-[11px] text-slate-500 text-right">
              Showing first 12 of {activeEntry.matches.length} matches.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
