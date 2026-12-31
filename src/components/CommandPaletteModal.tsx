import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Search,
  Play,
  Info,
  FileCode2,
  Compass,
  Zap,
  Film,
  Tv,
  Music,
  X,
  CornerDownLeft,
  ShieldCheck,
  FolderKanban,
  Disc3,
} from 'lucide-react';
import { AppTab, MediaCollection, MediaMetadata, TrackMetadata } from '../types';
import {
  filterCommandPaletteItems,
  CommandPaletteActionEntry,
  CommandPaletteTabEntry,
  CommandPaletteTrackEntry,
} from '../utils/commandPaletteSearch';
import { buildUnifiedCollections } from '../utils/collections';
import { apiCall } from '../lib/api';
import { usePersonalCurationMap } from '../utils/personalCurationStore';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaLibrary: MediaMetadata[];
  customCollections?: MediaCollection[];
  onNavigateTab: (tab: AppTab) => void;
  onPlayMedia: (media: MediaMetadata) => void;
  onPlayTrack?: (album: MediaMetadata, track: TrackMetadata) => void;
  onOpenCollection?: (col: MediaCollection) => void;
  onOpenDetails: (media: MediaMetadata) => void;
  onOpenInNfoStudio: (media: MediaMetadata) => void;
  onScanSamba: () => void;
  onQuickSync: () => void;
  onTriggerLocalImport: () => void;
  onOpenManualMatch: () => void;
  onOpenApiDebugger: () => void;
  onExportLibraryBackup: () => void;
  showToast: (msg: string) => void;
}

type FlatPaletteRow =
  | { kind: 'action'; item: CommandPaletteActionEntry }
  | { kind: 'tab'; item: CommandPaletteTabEntry }
  | { kind: 'collection'; item: MediaCollection }
  | { kind: 'track'; item: CommandPaletteTrackEntry }
  | { kind: 'media'; item: MediaMetadata };

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  mediaLibrary,
  customCollections,
  onNavigateTab,
  onPlayMedia,
  onPlayTrack,
  onOpenCollection,
  onOpenDetails,
  onOpenInNfoStudio,
  onScanSamba,
  onQuickSync,
  onTriggerLocalImport,
  onOpenManualMatch,
  onOpenApiDebugger,
  onExportLibraryBackup,
  showToast,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isRunningIntegrity, setIsRunningIntegrity] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isOpen]);

  const searchableCollections = useMemo<MediaCollection[]>(() => {
    const unified = buildUnifiedCollections(mediaLibrary, customCollections || []);
    return unified.map((col) => ({
      id: col.customCollectionId || col.id,
      name: col.name,
      description: col.description,
      posterUrl: col.posterUrl,
      fanartUrl: col.fanartUrl,
      source: col.source === 'folder' ? 'folder' : 'custom',
      folderPath: col.folderPath,
      itemIds: col.itemIds,
      excludedItemIds: col.excludedItemIds,
      createdAt: col.createdAt,
      updatedAt: col.updatedAt,
    }));
  }, [mediaLibrary, customCollections]);

  const curationMap = usePersonalCurationMap();

  const filtered = useMemo(
    () =>
      filterCommandPaletteItems({
        query,
        mediaLibrary,
        collections: searchableCollections,
        curationMap,
        maxActions: query.trim() ? 6 : 4,
        maxTabs: query.trim() ? 6 : 4,
        maxCollections: query.trim() ? 5 : 3,
        maxTracks: query.trim() ? 8 : 4,
        maxMedia: query.trim() ? 8 : 6,
      }),
    [query, mediaLibrary, searchableCollections, curationMap]
  );

  const flatRows: FlatPaletteRow[] = useMemo(() => {
    const rows: FlatPaletteRow[] = [];
    for (const item of filtered.actions) rows.push({ kind: 'action', item });
    for (const item of filtered.tabs) rows.push({ kind: 'tab', item });
    for (const item of filtered.collections) rows.push({ kind: 'collection', item });
    for (const item of filtered.tracks) rows.push({ kind: 'track', item });
    for (const item of filtered.media) rows.push({ kind: 'media', item });
    return rows;
  }, [filtered]);

  useEffect(() => {
    if (selectedIndex >= flatRows.length) {
      setSelectedIndex(Math.max(0, flatRows.length - 1));
    }
  }, [flatRows.length, selectedIndex]);

  const executeActionById = useCallback(
    async (actionId: string) => {
      switch (actionId) {
        case 'action-scan-samba':
          onClose();
          onScanSamba();
          break;
        case 'action-quick-sync':
          onClose();
          onQuickSync();
          break;
        case 'action-import-local':
          onClose();
          onTriggerLocalImport();
          break;
        case 'action-open-audit':
          onClose();
          onNavigateTab('dedup');
          break;
        case 'action-open-debugger':
          onClose();
          onOpenApiDebugger();
          break;
        case 'action-manual-match':
          onClose();
          onOpenManualMatch();
          break;
        case 'action-export-backup':
          onClose();
          onExportLibraryBackup();
          break;
        case 'action-integrity-check': {
          setIsRunningIntegrity(true);
          try {
            const res = await apiCall<{ success?: boolean; summary?: { totalTables?: number; healthyTables?: number }; status?: string }>(
              '/api/db/integrity-check'
            );
            const healthy = res?.summary?.healthyTables;
            const total = res?.summary?.totalTables;
            if (typeof healthy === 'number' && typeof total === 'number') {
              showToast(`SQLite integrity check: ${healthy}/${total} tables verified.`);
            } else {
              showToast('SQLite integrity check completed.');
            }
          } catch (err) {
            showToast(err instanceof Error ? `Integrity check failed: ${err.message}` : 'Integrity check failed');
          } finally {
            setIsRunningIntegrity(false);
            onClose();
          }
          break;
        }
        default:
          onClose();
      }
    },
    [
      onClose,
      onScanSamba,
      onQuickSync,
      onTriggerLocalImport,
      onNavigateTab,
      onOpenApiDebugger,
      onOpenManualMatch,
      onExportLibraryBackup,
      showToast,
    ]
  );

  const activateRow = useCallback(
    (row: FlatPaletteRow | undefined) => {
      if (!row) return;
      if (row.kind === 'action') {
        void executeActionById(row.item.id);
      } else if (row.kind === 'tab') {
        onNavigateTab(row.item.tab);
        onClose();
      } else if (row.kind === 'collection') {
        onOpenCollection?.(row.item);
        onNavigateTab('collections');
        onClose();
      } else if (row.kind === 'track') {
        if (onPlayTrack) {
          onPlayTrack(row.item.album, row.item.track);
        } else {
          onPlayMedia(row.item.album);
        }
        onClose();
      } else {
        onPlayMedia(row.item);
        onClose();
      }
    },
    [executeActionById, onNavigateTab, onOpenCollection, onPlayTrack, onPlayMedia, onClose]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatRows.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatRows.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatRows.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatRows.length) % flatRows.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      activateRow(flatRows[selectedIndex]);
    }
  };

  let rowCursor = 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="cmd-palette-backdrop"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-[70] flex items-start justify-center bg-black/75 backdrop-blur-sm pt-[10vh] px-4"
        >
          <motion.div
            key="cmd-palette-panel"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Command Palette"
            className="w-full max-w-2xl bg-slate-900 border border-slate-700/80 rounded-xl shadow-2xl overflow-hidden text-slate-100"
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-800 bg-slate-950/60">
              <Search className="w-4 h-4 text-indigo-400 shrink-0" />
              <input
                ref={inputRef}
                id="command-palette-input"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Jump to media, tracks, collections, tabs, or run an action..."
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSelectedIndex(0);
                    inputRef.current?.focus();
                  }}
                  className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
                  aria-label="Clear query"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-slate-950 border border-slate-700 rounded text-slate-400">
                ESC
              </kbd>
            </div>

            {/* Results */}
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-800/70">
              {flatRows.length === 0 ? (
                <div className="px-6 py-10 text-center space-y-1.5">
                  <p className="text-sm font-medium text-slate-300">No matching commands or media</p>
                  <p className="text-xs text-slate-500">
                    Try a title, genre, tab name, or action like &quot;audit&quot; or &quot;scan&quot;.
                  </p>
                </div>
              ) : (
                <>
                  {filtered.actions.length > 0 && (
                    <div className="p-2">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Quick Actions
                      </div>
                      <div className="space-y-0.5">
                        {filtered.actions.map((action) => {
                          const idx = rowCursor++;
                          const isSelected = idx === selectedIndex;
                          const isIntegrity = action.id === 'action-integrity-check';
                          return (
                            <button
                              key={action.id}
                              type="button"
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => void executeActionById(action.id)}
                              className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                                isSelected ? 'bg-indigo-600/20 text-white border border-indigo-500/40' : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isIntegrity ? (
                                  <ShieldCheck className={`w-4 h-4 shrink-0 ${isRunningIntegrity ? 'text-emerald-400 animate-spin' : 'text-emerald-400'}`} />
                                ) : (
                                  <Zap className="w-4 h-4 text-amber-400 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">{action.label}</div>
                                  <div className="text-[11px] text-slate-400 truncate">{action.description}</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {action.shortcut && (
                                  <kbd className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-300">
                                    {action.shortcut}
                                  </kbd>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filtered.tabs.length > 0 && (
                    <div className="p-2">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Navigation
                      </div>
                      <div className="space-y-0.5">
                        {filtered.tabs.map((tab) => {
                          const idx = rowCursor++;
                          const isSelected = idx === selectedIndex;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                onNavigateTab(tab.tab);
                                onClose();
                              }}
                              className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                                isSelected ? 'bg-indigo-600/20 text-white border border-indigo-500/40' : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">{tab.label}</div>
                                  <div className="text-[11px] text-slate-400 truncate">{tab.description}</div>
                                </div>
                              </div>
                              {tab.shortcut && (
                                <kbd className="px-1.5 py-0.5 text-[10px] font-mono tabular-nums bg-slate-950 border border-slate-700 rounded text-slate-300 shrink-0">
                                  {tab.shortcut}
                                </kbd>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filtered.collections.length > 0 && (
                    <div className="p-2">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                        <span>Collections ({searchableCollections.length})</span>
                        <span className="font-mono normal-case text-slate-600">Enter to open</span>
                      </div>
                      <div className="space-y-0.5">
                        {filtered.collections.map((col) => {
                          const idx = rowCursor++;
                          const isSelected = idx === selectedIndex;
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                onOpenCollection?.(col);
                                onNavigateTab('collections');
                                onClose();
                              }}
                              className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <FolderKanban className="w-4 h-4 text-violet-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">{col.name}</div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {col.source === 'folder' ? 'Folder Collection' : 'Curated Collection'}
                                    {col.folderPath ? ` · ${col.folderPath}` : ''}
                                  </div>
                                </div>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                {col.itemIds.length} item{col.itemIds.length === 1 ? '' : 's'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filtered.tracks.length > 0 && (
                    <div className="p-2">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                        <span>Album Tracks</span>
                        <span className="font-mono normal-case text-slate-600">Enter to play track</span>
                      </div>
                      <div className="space-y-0.5">
                        {filtered.tracks.map((entry) => {
                          const idx = rowCursor++;
                          const isSelected = idx === selectedIndex;
                          const artistLabel = entry.track.artist || entry.album.artists?.[0] || entry.album.title;
                          return (
                            <div
                              key={entry.id}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                if (onPlayTrack) {
                                  onPlayTrack(entry.album, entry.track);
                                } else {
                                  onPlayMedia(entry.album);
                                }
                                onClose();
                              }}
                              className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Disc3 className="w-4 h-4 text-emerald-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                                    <span className="font-mono tabular-nums text-emerald-300/90 text-[11px] shrink-0">
                                      #{entry.track.trackNumber}
                                    </span>
                                    <span className="truncate">{entry.track.title}</span>
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {entry.album.title}
                                    {artistLabel && artistLabel !== entry.album.title ? ` · ${artistLabel}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {entry.track.duration && (
                                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                    {entry.track.duration}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onPlayTrack) {
                                      onPlayTrack(entry.album, entry.track);
                                    } else {
                                      onPlayMedia(entry.album);
                                    }
                                    onClose();
                                  }}
                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                  title="Play track"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>Play</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {filtered.media.length > 0 && (
                    <div className="p-2">
                      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                        <span>Media Vault ({mediaLibrary.length} indexed)</span>
                        <span className="font-mono normal-case text-slate-600">Enter to play</span>
                      </div>
                      <div className="space-y-0.5">
                        {filtered.media.map((media) => {
                          const idx = rowCursor++;
                          const isSelected = idx === selectedIndex;
                          const TypeIcon = media.type === 'movie' ? Film : media.type === 'album' ? Music : Tv;
                          const curation = curationMap[media.id];
                          return (
                            <div
                              key={media.id}
                              onMouseEnter={() => setSelectedIndex(idx)}
                              onClick={() => {
                                onPlayMedia(media);
                                onClose();
                              }}
                              className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                                isSelected ? 'bg-indigo-600/20 text-white border border-indigo-500/40' : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <TypeIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate flex items-center gap-2">
                                    <span className="truncate">{media.title}</span>
                                    {media.year ? (
                                      <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                                        {media.year}
                                      </span>
                                    ) : null}
                                    {curation && curation.userRating > 0 && (
                                      <span className="text-[10px] font-mono tabular-nums text-amber-300 shrink-0">
                                        My {curation.userRating}/10
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-400 truncate">
                                    {media.type.toUpperCase()}
                                    {media.genres?.length ? ` · ${media.genres.slice(0, 3).join(', ')}` : ''}
                                    {curation?.customTags?.length ? ` · Tags: ${curation.customTags.slice(0, 3).join(', ')}` : ''}
                                  </div>
                                </div>
                              </div>
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPlayMedia(media);
                                    onClose();
                                  }}
                                  className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                                  title="Play media"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>Play</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenDetails(media);
                                    onClose();
                                  }}
                                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                                  title="Open details"
                                >
                                  <Info className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenInNfoStudio(media);
                                    onClose();
                                  }}
                                  className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                                  title="Open in NFO Studio"
                                >
                                  <FileCode2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 font-mono bg-slate-900 border border-slate-700 rounded text-[10px]">↑↓</kbd>
                  <span>Navigate</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <CornerDownLeft className="w-3 h-3" />
                  <span>Execute</span>
                </span>
              </div>
              <span className="font-mono text-slate-500 tabular-nums">
                {flatRows.length} result{flatRows.length === 1 ? '' : 's'}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
