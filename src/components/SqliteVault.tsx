import React, { useState, useEffect, useMemo } from 'react';
import { buildLocalPosterDataUri } from '../utils/artworkFallback';
import { ConfirmDialog } from './ConfirmDialog';
import {
  Database,
  Bookmark,
  Play,
  CheckCircle2,
  Clock,
  Tv,
  Film,
  Music,
  Trash2,
  Edit3,
  Save,
  Plus,
  Search,
  Sparkles,
  Terminal,
  RefreshCw,
  Sliders,
  ChevronRight,
  FolderOpen,
  ArrowRight,
  HardDrive,
  BarChart2,
  AlertTriangle,
  AlertCircle,
  X,
  ShieldAlert,
} from 'lucide-react';
import {
  SqliteMediaItem,
  SeriesWatchProgress,
  SqliteStats,
  MediaMetadata,
} from '../types';
import { sqliteBatchWriter, SqliteQueueStatus } from '../services/sqliteBatchWriter';
import { localDbFallback } from '../utils/localDatabaseFallback';

interface SqliteVaultProps {
  onOpenDetails: (media: MediaMetadata) => void;
  onRefreshTrigger?: () => void;
  onNavigateToStats?: () => void;
}

export const SqliteVault: React.FC<SqliteVaultProps> = ({ onOpenDetails, onRefreshTrigger, onNavigateToStats }) => {
  const [activeSubTab, setActiveSubTab] = useState<'progress' | 'database' | 'query'>('progress');
  const [mediaItems, setMediaItems] = useState<SqliteMediaItem[]>([]);
  const [watchProgressList, setWatchProgressList] = useState<SeriesWatchProgress[]>([]);
  const [dbStats, setDbStats] = useState<SqliteStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [batchStatus, setBatchStatus] = useState<SqliteQueueStatus>(sqliteBatchWriter.getStatus());

  // Genre filtering state
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedMediaType, setSelectedMediaType] = useState<'all' | 'movie' | 'series' | 'album'>('all');

  useEffect(() => {
    const unsub = sqliteBatchWriter.subscribe((status) => {
      setBatchStatus(status);
    });
    return unsub;
  }, []);

  // Editing state for synopsis
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingSynopsis, setEditingSynopsis] = useState('');

  // Custom SQL console state
  const [customSql, setCustomSql] = useState(
    'SELECT title, synopsis, year, rating FROM media_items;'
  );
  const [queryResult, setQueryResult] = useState<{ columns: string[]; values: any[][] } | null>(
    null
  );
  const [queryError, setQueryError] = useState<string | null>(null);
  const [isExecutingSql, setIsExecutingSql] = useState(false);

  // Quick episode update modal or inline drawer
  const [selectedProgressToEdit, setSelectedProgressToEdit] =
    useState<SeriesWatchProgress | null>(null);
  const [editSeason, setEditSeason] = useState(1);
  const [editEpisode, setEditEpisode] = useState(1);
  const [editEpisodeTitle, setEditEpisodeTitle] = useState('');
  const [editMinutes, setEditMinutes] = useState(0);
  const [editTotalMinutes, setEditTotalMinutes] = useState(50);
  const [editNotes, setEditNotes] = useState('');

  // Database Reset and Confirm Delete Modal State
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [isResettingDb, setIsResettingDb] = useState(false);
  const [resetStatusAlert, setResetStatusAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const handleConfirmResetDatabase = async () => {
    if (confirmDeleteText.trim() !== 'DELETE') return;
    setIsResettingDb(true);
    setResetStatusAlert(null);

    try {
      // 1. Lock writes to stop pending flush timers or enqueue attempts
      sqliteBatchWriter.lockWrites();

      // 2. Clear frontend fallback database cache
      localDbFallback.clearAll();

      // 3. Send native IPC reset if running in Tauri desktop environment
      const isTauri = typeof window !== 'undefined' && '__TAURI_IPC__' in window;
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/tauri');
          await invoke('reset_database');
          await invoke('save_vault_state', { stateJson: JSON.stringify({ mediaLibrary: [], sambaTree: [] }) }).catch((saveErr) => {
            console.warn('[SqliteVault] Failed clearing Tauri vault state after reset:', saveErr);
          });
        } catch (tauriErr) {
          console.warn('[SqliteVault] Tauri reset invoke error:', tauriErr);
        }
      }

      // 4. Call backend dedicated DELETE endpoint to physically drop tables, close connection, and unlink files
      let response = await fetch('/api/db/reset', {
        method: 'DELETE',
      });
      if (!response.ok) {
        response = await fetch('/api/db/reset', { method: 'POST' });
      }

      const resData = await response.json().catch(() => null);
      if (!response.ok || (resData && resData.success === false)) {
        throw new Error(resData?.message || 'Backend failed to process database file unlinking.');
      }

      // 5. Clear browser localStorage keys AFTER backend confirms physical file unlinking
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem('sambavault_db_reset', 'true');
        const knownKeys = [
          'sambavault_media_library_v2',
          'sambavault_persistent_vault_state',
          'samba_vault_tree',
          'samba_vault_last_scan_summary',
          'samba_vault_last_scan_errors',
          'media_vault_watchlist_cache',
          'sambavault_sqlite_persistent_cache',
          'sambavault_sqlite_persistent_cache_v2',
          'sambavault_saved_state',
          'samba_vault_mount_mappings',
          'samba_path_debug_logs',
          'sambavault_offline_queue',
          'sambavault_media_filters',
        ];
        knownKeys.forEach((k) => {
          try {
            localStorage.removeItem(k);
          } catch (err) {
            console.warn('[SqliteVault] Failed removing localStorage key:', k, err);
          }
        });
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('samba') || key.startsWith('media_vault') || key.startsWith('sqlite'))) {
            try {
              localStorage.removeItem(key);
            } catch (err) {
              console.warn('[SqliteVault] Failed removing dynamic localStorage key:', key, err);
            }
          }
        }
      }

      // 6. Clear all IndexedDB databases across the application
      if (typeof window !== 'undefined' && window.indexedDB) {
        try {
          if ((window.indexedDB as any).databases) {
            const dbs = await (window.indexedDB as any).databases();
            if (Array.isArray(dbs)) {
              for (const db of dbs) {
                if (db.name) {
                  try {
                    window.indexedDB.deleteDatabase(db.name);
                  } catch (dbErr) {
                    console.warn('[SqliteVault] Failed deleting IndexedDB:', db.name, dbErr);
                  }
                }
              }
            }
          } else {
            ['sambavault_db', 'media_vault_db', 'sqljs', 'sqlite3', 'media_vault_cache'].forEach((dbName) => {
              try {
                window.indexedDB.deleteDatabase(dbName);
              } catch (dbErr) {
                console.warn('[SqliteVault] Failed deleting IndexedDB:', dbName, dbErr);
              }
            });
          }
        } catch (idbErr) {
          console.warn('[SqliteVault] IndexedDB deletion error:', idbErr);
        }
      }

      // 7. Update component state and provide confirmation
      setMediaItems([]);
      setWatchProgressList([]);
      setDbStats({
        dbFilePath: 'media_vault.sqlite',
        fileSizeBytes: 0,
        totalMediaItems: 0,
        totalSeriesTracked: 0,
        totalWatchedHistory: 0,
      });
      setResetStatusAlert({
        type: 'success',
        message: 'SQLite database files dropped and persistent storage unlinked successfully.',
      });
      setIsResetModalOpen(false);
      setConfirmDeleteText('');

      if (onRefreshTrigger) {
        onRefreshTrigger();
      }

      // 8. Execute window reload ONLY AFTER backend confirms deletion
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (err: any) {
      console.error('[SqliteVault] Reset database failed:', err);
      sqliteBatchWriter.unlockWrites();
      setResetStatusAlert({
        type: 'error',
        message: err?.message || 'Failed to wipe SQLite database.',
      });
    } finally {
      setIsResettingDb(false);
    }
  };

  const fetchDatabaseData = async () => {
    setIsLoading(true);
    setLoadError(null);
    const failures: string[] = [];
    try {
      const [mediaRes, progRes, statsRes] = await Promise.all([
        fetch('/api/db/media'),
        fetch('/api/db/progress'),
        fetch('/api/db/stats'),
      ]);

      if (mediaRes.ok) {
        const mediaData = await mediaRes.json().catch(() => ({ success: false }));
        if (mediaData.success && Array.isArray(mediaData.items)) {
          setMediaItems(mediaData.items);
        } else {
          failures.push('titles');
        }
      } else {
        failures.push('titles');
      }

      if (progRes.ok) {
        const progData = await progRes.json().catch(() => ({ success: false }));
        if (progData.success && Array.isArray(progData.progress)) {
          setWatchProgressList(progData.progress);
        } else {
          failures.push('watch progress');
        }
      } else {
        failures.push('watch progress');
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json().catch(() => ({ success: false }));
        if (statsData.success && statsData.stats) {
          setDbStats(statsData.stats);
        } else {
          failures.push('database stats');
        }
      } else {
        failures.push('database stats');
      }

      if (failures.length > 0) {
        setLoadError(`Failed to load ${failures.join(', ')} from the local SQLite database.`);
      }
    } catch (err: any) {
      console.error('Error fetching SQLite data:', err);
      setLoadError(err?.message || 'Failed to connect to the local SQLite database.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDatabaseData();
  }, []);

  const handleUpdateSynopsis = async (item: SqliteMediaItem) => {
    try {
      const res = await fetch('/api/db/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...item,
          synopsis: editingSynopsis,
        }),
      });
      if (res.ok) {
        setEditingItemId(null);
        fetchDatabaseData();
      } else {
        setLoadError('Failed to save synopsis update to SQLite.');
      }
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Failed to save synopsis update to SQLite.');
    }
  };

  const handleDeleteItem = (id: string) => {
    setPendingDeleteId(id);
  };

  const handleConfirmDeleteItem = async () => {
    if (!pendingDeleteId) return;
    setIsDeletingItem(true);
    try {
      const res = await fetch(`/api/db/media/${encodeURIComponent(pendingDeleteId)}`, { method: 'DELETE' });
      if (res.ok) {
        fetchDatabaseData();
      } else {
        setLoadError('Failed to delete record from SQLite.');
      }
      setPendingDeleteId(null);
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Failed to delete record from SQLite.');
    } finally {
      setIsDeletingItem(false);
    }
  };

  const handleOpenProgressEditor = (prog: SeriesWatchProgress) => {
    setSelectedProgressToEdit(prog);
    setEditSeason(prog.season_number);
    setEditEpisode(prog.episode_number);
    setEditEpisodeTitle(prog.episode_title);
    setEditMinutes(Math.floor(prog.playback_position_seconds / 60));
    setEditTotalMinutes(Math.floor((prog.total_duration_seconds || 3000) / 60));
    setEditNotes(prog.notes || '');
  };

  const handleSaveProgress = async () => {
    if (!selectedProgressToEdit) return;
    try {
      const totalSec = editTotalMinutes * 60;
      const currentSec = editMinutes * 60;
      const percent = totalSec > 0 ? (currentSec / totalSec) * 100 : 0;

      const res = await fetch('/api/db/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          series_id: selectedProgressToEdit.series_id,
          series_title: selectedProgressToEdit.series_title,
          season_number: editSeason,
          episode_number: editEpisode,
          episode_title: editEpisodeTitle || `Episode ${editEpisode}`,
          playback_position_seconds: currentSec,
          total_duration_seconds: totalSec,
          progress_percentage: Math.min(100, Math.max(0, percent)),
          is_completed: percent >= 95,
          notes: editNotes,
        }),
      });

      if (res.ok) {
        setSelectedProgressToEdit(null);
        fetchDatabaseData();
      } else {
        setLoadError('Failed to save watch progress update to SQLite.');
      }
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Failed to save watch progress update to SQLite.');
    }
  };

  const handleAdvanceNextEpisode = async (prog: SeriesWatchProgress) => {
    try {
      const nextEp = prog.episode_number + 1;
      const res = await fetch('/api/db/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          series_id: prog.series_id,
          series_title: prog.series_title,
          season_number: prog.season_number,
          episode_number: nextEp,
          episode_title: `Episode ${nextEp}`,
          playback_position_seconds: 0,
          total_duration_seconds: 3000,
          progress_percentage: 0,
          is_completed: false,
          notes: `Started Episode ${nextEp}`,
        }),
      });
      if (res.ok) {
        fetchDatabaseData();
      } else {
        setLoadError('Failed to advance episode progress in SQLite.');
      }
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Failed to advance episode progress in SQLite.');
    }
  };

  const handleRunCustomSql = async () => {
    setIsExecutingSql(true);
    setQueryError(null);
    try {
      const res = await fetch('/api/db/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: customSql }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.result) {
        setQueryResult(data.result);
      } else {
        setQueryError(data.message || data.error || 'Query error');
      }
    } catch (err: any) {
      setQueryError(err?.message || 'Execution error');
    } finally {
      setIsExecutingSql(false);
    }
  };

  // Extract all available genres with item counts
  const availableGenres = useMemo(() => {
    const genreMap = new Map<string, number>();
    mediaItems.forEach((m) => {
      let genres: string[] = [];
      try {
        const rawGenres = m.genres;
        if (typeof rawGenres === 'string') {
          if (rawGenres.startsWith('[') || rawGenres.startsWith('{')) {
            genres = JSON.parse(rawGenres);
          } else {
            genres = rawGenres.split(',').map((g: string) => g.trim()).filter(Boolean);
          }
        } else if (Array.isArray(rawGenres)) {
          genres = rawGenres;
        }
      } catch {
        if (typeof m.genres === 'string') genres = m.genres.split(',').map((g: string) => g.trim()).filter(Boolean);
      }
      genres.forEach((g) => {
        const trimmed = g.trim();
        if (trimmed) {
          genreMap.set(trimmed, (genreMap.get(trimmed) || 0) + 1);
        }
      });
    });
    return Array.from(genreMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [mediaItems]);

  const filteredMedia = useMemo(() => {
    return mediaItems.filter((item) => {
      // Type filter
      if (selectedMediaType !== 'all' && item.media_type !== selectedMediaType) return false;

      // Genre filter
      if (selectedGenres.length > 0) {
        let itemGenres: string[] = [];
        try {
          if (item.genres) itemGenres = JSON.parse(item.genres);
        } catch {
          if (item.genres) itemGenres = (item.genres || '').split(',').map((g: string) => g.trim()).filter(Boolean);
        }
        const hasMatch = itemGenres.some(g => selectedGenres.includes(g));
        if (!hasMatch) return false;
      }

      // Search filter
      const q = searchFilter.toLowerCase();
      if (!q) return true;
      const title = (item.title || '').toLowerCase();
      const synopsis = (item.synopsis || '').toLowerCase();
      return (
        title.includes(q) ||
        synopsis.includes(q)
      );
    });
  }, [mediaItems, searchFilter, selectedGenres, selectedMediaType]);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium mb-3">
              <Database className="w-3.5 h-3.5 text-indigo-400" />
              <span>Embedded SQLite Database Engine</span>
            </div>
            <h2 className="text-2xl font-bold text-white tracking-tight">
              SQLite Title, Synopsis & Series Progress Vault
            </h2>
            <p className="mt-1 text-sm text-slate-300 max-w-3xl leading-relaxed">
              Stores all media titles, synopses, and exact series watch positions in a persistent, embedded SQLite database (`media_vault.sqlite`). Track where you left off in TV shows, update progress timestamps, and query raw tables.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onNavigateToStats && (
              <button
                id="btn-goto-library-stats"
                onClick={onNavigateToStats}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow transition"
              >
                <BarChart2 className="w-3.5 h-3.5" />
                <span>Library Stats (Recharts)</span>
              </button>
            )}

            <button
              id="btn-refresh-sqlite"
              onClick={fetchDatabaseData}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition shadow"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-indigo-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh SQLite</span>
            </button>

            <button
              id="btn-reset-sqlite"
              onClick={() => {
                setConfirmDeleteText('');
                setIsResetModalOpen(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 text-rose-200 text-xs font-semibold border border-rose-800/60 transition shadow cursor-pointer"
              title="Reset SQLite Database & Clear Caches"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-400" />
              <span>Reset Database</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div
            id="sqlite-vault-retry-banner"
            role="alert"
            className="mt-4 bg-rose-950/80 border border-rose-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100 shadow-lg"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="font-medium truncate">{loadError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void fetchDatabaseData();
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => setLoadError(null)}
                className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
                title="Dismiss error"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {resetStatusAlert && (
          <div className={`mt-4 p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
            resetStatusAlert.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
          }`}>
            <div className="flex items-center gap-2">
              {resetStatusAlert.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{resetStatusAlert.message}</span>
            </div>
            <button
              onClick={() => setResetStatusAlert(null)}
              className="p-1 hover:bg-white/10 rounded"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

      {/* Database Quick Stats Bar */}
      {dbStats ? (
        <div className="mt-4 pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-slate-400 text-[11px] block">SQLite File:</span>
            <span className="text-slate-200 truncate block">media_vault.sqlite</span>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-slate-400 text-[11px] block">Saved Titles:</span>
            <span className="text-indigo-300 font-bold">{dbStats.totalMediaItems || 0} Media Records</span>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-slate-400 text-[11px] block">Active Series Tracked:</span>
            <span className="text-emerald-300 font-bold">{dbStats.totalSeriesTracked || 0} In-Progress</span>
          </div>
          <div className="bg-slate-950/60 p-2.5 rounded-xl border border-slate-800">
            <span className="text-slate-400 text-[11px] block">Watched Episodes:</span>
            <span className="text-purple-300 font-bold">{dbStats.totalWatchedHistory || 0} Completed</span>
          </div>
        </div>
      ) : (
        <div className="mt-4 pt-4 border-t border-slate-800/80 text-center">
          <span className="text-[10px] text-slate-500 font-mono italic">Waiting for SQLite stats engine...</span>
        </div>
      )}

        {/* 30s Persistent Caching & Batch Buffer Indicator */}
        <div className="mt-3 pt-3 border-t border-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs bg-slate-950/40 p-3 rounded-xl border border-indigo-900/30">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </div>
            <div>
              <span className="font-semibold text-slate-200">Zero-I/O Persistent Cache Active</span>
              <span className="text-slate-400 ml-2">
                ({batchStatus.cacheSize} items in cache &middot; {batchStatus.pendingCount} queued for next 30s batch)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-slate-400 font-mono text-[11px]">
              Next auto-flush in: <strong className="text-indigo-400">{batchStatus.secondsUntilNextFlush}s</strong>
            </span>
            <button
              onClick={async () => {
                await sqliteBatchWriter.flushNow();
                fetchDatabaseData();
              }}
              disabled={batchStatus.isFlushing || batchStatus.pendingCount === 0}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                batchStatus.pendingCount > 0
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              <RefreshCw className={`w-3 h-3 ${batchStatus.isFlushing ? 'animate-spin' : ''}`} />
              <span>{batchStatus.isFlushing ? 'Flushing...' : 'Flush Queue Now'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sub navigation tabs */}
      <div className="flex border-b border-slate-800 space-x-2">
        <button
          id="tab-sub-progress"
          onClick={() => setActiveSubTab('progress')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeSubTab === 'progress'
              ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Bookmark className="w-4 h-4" />
          <span>Where You Left Off (Series Tracker)</span>
          <span className="px-1.5 py-0.5 rounded-full bg-indigo-900/60 text-indigo-300 text-[10px]">
            {watchProgressList.length}
          </span>
        </button>

        <button
          id="tab-sub-database"
          onClick={() => setActiveSubTab('database')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeSubTab === 'database'
              ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>SQLite Titles & Synopses Table</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[10px]">
            {mediaItems.length}
          </span>
        </button>

        <button
          id="tab-sub-query"
          onClick={() => setActiveSubTab('query')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition ${
            activeSubTab === 'query'
              ? 'border-indigo-500 text-indigo-400 bg-indigo-500/10'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>SQL Query Console</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 1. WHERE YOU LEFT OFF (SERIES WATCH PROGRESS) */}
      {/* ========================================================================= */}
      {activeSubTab === 'progress' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Play className="w-4 h-4 text-emerald-400" />
              <span>Series In-Progress & Resume Queue</span>
            </h3>
            <span className="text-xs text-slate-400">
              Stored in SQLite table <code className="text-indigo-300 bg-slate-900 px-1 py-0.5 rounded font-mono">series_watch_progress</code>
            </span>
          </div>

          {watchProgressList.length === 0 ? (
            <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
              <Tv className="w-12 h-12 text-slate-600 mx-auto" />
              <p className="text-sm font-semibold text-slate-300">No active series watch records yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Search for any TV show or click on an episode in the search tab to mark where you left off.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {watchProgressList.map((prog) => {
                const currentMin = Math.floor(prog.playback_position_seconds / 60);
                const totalMin = Math.floor((prog.total_duration_seconds || 3000) / 60);
                const percent = Math.min(100, Math.round(prog.progress_percentage || 0));

                return (
                  <div
                    key={prog.id}
                    id={`progress-card-${prog.series_id}`}
                    className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4 transition"
                  >
                    <div className="flex gap-4">
                      {/* Series Poster Thumbnail */}
                      <div className="w-20 h-28 rounded-xl overflow-hidden bg-slate-950 shrink-0 border border-slate-800 shadow">
                        <img
                          src={
                            prog.poster_url || buildLocalPosterDataUri(prog.series_title, 'series')
                          }
                          alt={prog.series_title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* Series Info & Left-off Episode */}
                      <div className="flex-1 space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded bg-purple-900/50 text-purple-300 font-bold text-[10px] tracking-wider uppercase">
                            TV SERIES
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {new Date(prog.last_watched_at).toLocaleDateString()}
                          </span>
                        </div>

                        <h4 className="text-base font-bold text-white truncate">
                          {prog.series_title}
                        </h4>

                        {/* Exact spot left off badge */}
                        <div className="p-2 bg-indigo-950/40 border border-indigo-800/30 rounded-lg">
                          <div className="text-xs font-semibold text-indigo-200 truncate">
                            Left off on S{String(prog.season_number).padStart(2, '0')}E
                            {String(prog.episode_number).padStart(2, '0')}: {prog.episode_title}
                          </div>
                          {prog.notes && (
                            <div className="text-[11px] text-slate-400 italic mt-0.5 truncate">
                              "{prog.notes}"
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Progress Bar & Timestamps */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs text-slate-400 font-mono">
                        <span className="text-slate-300 font-medium">
                          {currentMin}m / {totalMin}m
                        </span>
                        <span className="text-emerald-400 font-bold">{percent}% Watched</span>
                      </div>
                      <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                        <div
                          className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-full transition-all duration-300"
                          style={{ width: `${percent}%` }}
                        ></div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                      <button
                        id={`btn-edit-progress-${prog.id}`}
                        onClick={() => handleOpenProgressEditor(prog)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1.5 transition"
                      >
                        <Sliders className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Update Timestamp / Spot</span>
                      </button>

                      <button
                        id={`btn-next-ep-${prog.id}`}
                        onClick={() => handleAdvanceNextEpisode(prog)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5 transition shadow"
                      >
                        <span>Next Episode</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. SQLITE TITLES & SYNOPSES TABLE */}
      {/* ========================================================================= */}
      {activeSubTab === 'database' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
          {/* Genre Sidebar */}
          <aside className="lg:col-span-1 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5 shadow-lg sticky top-24">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-white flex items-center gap-2 text-sm">
                <Sliders className="w-4 h-4 text-indigo-400" />
                <span>Vault Genres</span>
              </h3>
              {selectedGenres.length > 0 && (
                <button
                  onClick={() => setSelectedGenres([])}
                  className="text-[10px] text-rose-400 hover:text-rose-300 font-bold"
                >
                  CLEAR
                </button>
              )}
            </div>

            <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-slate-800">
              {availableGenres.length === 0 && (
                <p className="text-[10px] text-slate-500 italic text-center py-4">No genres found in vault</p>
              )}
              {availableGenres.map((g) => {
                const isSelected = selectedGenres.includes(g.name);
                return (
                  <button
                    key={g.name}
                    onClick={() => {
                      setSelectedGenres(prev => 
                        prev.includes(g.name) 
                          ? prev.filter(pg => pg !== g.name) 
                          : [...prev, g.name]
                      );
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-all ${
                      isSelected 
                        ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' 
                        : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                    }`}
                  >
                    <span>{g.name}</span>
                    <span className={`px-1.5 py-0.5 rounded-full font-mono text-[10px] ${isSelected ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-800 text-slate-500'}`}>
                      {g.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-3">
              <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Media Type</h4>
              <div className="flex flex-col gap-1">
                {(['all', 'movie', 'series', 'album'] as const).map(type => (
                  <button
                    key={type}
                    onClick={() => setSelectedMediaType(type)}
                    className={`w-full text-left px-3 py-1.5 rounded-lg text-xs capitalize transition ${
                      selectedMediaType === type ? 'bg-slate-800 text-white font-bold' : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    {type === 'all' ? 'All Formats' : type === 'movie' ? 'Movies Only' : type === 'series' ? 'TV Series' : 'Music Albums'}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          <div className="lg:col-span-3 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-indigo-400" />
                <span>SQLite `media_items` Table ({mediaItems.length} records)</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Every title and synopsis is stored in SQLite columns (`title TEXT`, `synopsis TEXT`).
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search SQLite records..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Table of Records */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Title (`title`)</th>
                  <th className="py-2.5 px-3 w-1/2">Synopsis (`synopsis`)</th>
                  <th className="py-2.5 px-3">Year</th>
                  <th className="py-2.5 px-3">Rating</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-sans">
                {filteredMedia.map((item) => {
                  const isEditing = editingItemId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-3 px-3 align-top">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            item.media_type === 'series'
                              ? 'bg-purple-900/40 text-purple-300'
                              : item.media_type === 'movie'
                              ? 'bg-cyan-900/40 text-cyan-300'
                              : 'bg-emerald-900/40 text-emerald-300'
                          }`}
                        >
                          {item.media_type}
                        </span>
                      </td>

                      <td className="py-3 px-3 align-top font-bold text-white">
                        <div className="flex items-center gap-2">
                          <span>{item.title}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-top text-slate-300 text-xs">
                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={4}
                              value={editingSynopsis}
                              onChange={(e) => setEditingSynopsis(e.target.value)}
                              className="w-full bg-slate-950 border border-indigo-500 rounded-lg p-2 text-xs text-slate-200 focus:outline-none"
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleUpdateSynopsis(item)}
                                className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold flex items-center gap-1"
                              >
                                <Save className="w-3 h-3" />
                                <span>Save to SQLite</span>
                              </button>
                              <button
                                onClick={() => setEditingItemId(null)}
                                className="px-2.5 py-1 rounded bg-slate-800 text-slate-300 text-[11px]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="group relative">
                          <p className="line-clamp-3 leading-relaxed">{item.synopsis || <span className="text-slate-600 italic">No synopsis available</span>}</p>
                          <button
                            onClick={() => {
                              setEditingItemId(item.id);
                              setEditingSynopsis(item.synopsis || '');
                            }}
                              className="mt-1 text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 opacity-80 group-hover:opacity-100"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit Synopsis in SQLite</span>
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-3 align-top font-mono text-slate-400">
                        {item.year || '—'}
                      </td>

                      <td className="py-3 px-3 align-top font-mono text-amber-400 font-bold">
                        {item.rating ? `★ ${item.rating}` : '—'}
                      </td>

                      <td className="py-3 px-3 align-top text-right space-x-1 whitespace-nowrap">
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 transition"
                          title="Delete from SQLite database"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      )}

      {/* ========================================================================= */}
      {/* 3. SQL QUERY RUNNER */}
      {/* ========================================================================= */}
      {activeSubTab === 'query' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-indigo-400" />
              <span>Interactive SQLite Query Console</span>
            </h3>
            <span className="text-xs text-slate-500 font-mono">
              Database: media_vault.sqlite
            </span>
          </div>

          {/* Quick Query Templates */}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-slate-400 font-medium self-center">Quick Queries:</span>
            <button
              onClick={() =>
                setCustomSql('SELECT id, title, synopsis, rating FROM media_items;')
              }
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-indigo-300 font-mono text-[11px]"
            >
              SELECT Title & Synopsis
            </button>
            <button
              onClick={() =>
                setCustomSql(
                  'SELECT series_title, season_number, episode_number, episode_title, progress_percentage FROM series_watch_progress;'
                )
              }
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-mono text-[11px]"
            >
              SELECT Series Left-Off Spots
            </button>
            <button
              onClick={() => setCustomSql('SELECT * FROM watch_history_log;')}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-purple-300 font-mono text-[11px]"
            >
              SELECT Watch History
            </button>
          </div>

          {/* SQL Input Textarea */}
          <div className="space-y-2">
            <textarea
              rows={4}
              value={customSql}
              onChange={(e) => setCustomSql(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 font-mono text-xs text-cyan-300 focus:outline-none focus:border-indigo-500"
              placeholder="Enter read-only SQL query (SELECT, WITH, EXPLAIN, or read-only PRAGMA), e.g. SELECT * FROM media_items;"
            />

            <button
              id="btn-execute-sql"
              onClick={handleRunCustomSql}
              disabled={isExecutingSql || !customSql.trim()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition shadow"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Execute SQL Query</span>
            </button>
          </div>

          {/* Query Errors */}
          {queryError && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/40 text-rose-300 text-xs font-mono">
              Error: {queryError}
            </div>
          )}

          {/* Query Result Table */}
          {queryResult && (
            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-slate-300">
                Result ({queryResult.values.length} rows returned):
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                      {queryResult.columns.map((col, idx) => (
                        <th key={idx} className="py-2 px-3">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {queryResult.values.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-900/40 text-slate-200">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="py-2 px-3 truncate max-w-xs">
                            {cell !== null && cell !== undefined ? String(cell) : 'NULL'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* UPDATE PROGRESS MODAL */}
      {/* ========================================================================= */}
      {selectedProgressToEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sliders className="w-4 h-4 text-indigo-400" />
                <span>Update Where You Left Off: {selectedProgressToEdit.series_title}</span>
              </h3>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Season Number</label>
                  <input
                    type="number"
                    min={1}
                    value={editSeason}
                    onChange={(e) => setEditSeason(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Episode Number</label>
                  <input
                    type="number"
                    min={1}
                    value={editEpisode}
                    onChange={(e) => setEditEpisode(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Episode Title</label>
                <input
                  type="text"
                  value={editEpisodeTitle}
                  onChange={(e) => setEditEpisodeTitle(e.target.value)}
                  placeholder="e.g. Pilot or Episode Name"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Current Minute ({editMinutes}m)</label>
                  <input
                    type="number"
                    min={0}
                    value={editMinutes}
                    onChange={(e) => setEditMinutes(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Total Duration ({editTotalMinutes}m)</label>
                  <input
                    type="number"
                    min={1}
                    value={editTotalMinutes}
                    onChange={(e) => setEditTotalMinutes(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              {/* Progress visual bar */}
              <div>
                <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                  <span>Playback Slider</span>
                  <span className="text-emerald-400 font-bold">
                    {Math.round(
                      editTotalMinutes > 0 ? (editMinutes / editTotalMinutes) * 100 : 0
                    )}
                    %
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={editTotalMinutes}
                  value={editMinutes}
                  onChange={(e) => setEditMinutes(Number(e.target.value))}
                  className="w-full accent-indigo-500 cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Personal Watch Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="e.g. Left off right after the cliffhanger scene"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                onClick={() => setSelectedProgressToEdit(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveProgress}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              >
                Save Progress to SQLite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete & Full Database Reset Modal */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-5 animate-in zoom-in-95 text-white">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Confirm Database Reset</h3>
                  <p className="text-xs text-rose-300/80">Destructive SQLite & Cache Purge</p>
                </div>
              </div>
              <button
                onClick={() => {
                  if (!isResettingDb) {
                    setIsResetModalOpen(false);
                    setConfirmDeleteText('');
                  }
                }}
                disabled={isResettingDb}
                className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <p className="leading-relaxed">
                This operation will completely erase the SQLite vault (<code className="text-rose-300 bg-rose-950/40 px-1 py-0.5 rounded">media_vault.sqlite</code>) and trigger a dedicated <strong className="text-white">DELETE /api/db/reset</strong> request to wipe backend states.
              </p>
              
              <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 space-y-2">
                <span className="font-semibold text-rose-400 block text-[11px] uppercase tracking-wider">What will be purged:</span>
                <ul className="space-y-1 text-[11px] text-slate-400 list-disc list-inside">
                  <li>All saved media metadata, titles, and synopsis overrides</li>
                  <li>Series watch progress, episode bookmarks, and watch history</li>
                  <li><strong className="text-slate-200">Full localStorage clear:</strong> all saved trees, caches, and offline queues</li>
                  <li><strong className="text-slate-200">Full IndexedDB clear:</strong> all browser-level databases and cached tables</li>
                </ul>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="block text-slate-300 font-semibold text-[11px]">
                  To prevent accidental wipes, type <span className="font-mono text-rose-400 font-bold bg-rose-950/60 px-1.5 py-0.5 rounded border border-rose-800/60">DELETE</span> below:
                </label>
                <input
                  type="text"
                  id="input-confirm-delete-sqlite"
                  value={confirmDeleteText}
                  onChange={(e) => setConfirmDeleteText(e.target.value)}
                  placeholder="Type DELETE to confirm"
                  disabled={isResettingDb}
                  className="w-full bg-slate-950 border border-rose-500/40 rounded-xl px-3 py-2 text-white font-mono text-sm placeholder:text-slate-600 focus:outline-none focus:border-rose-500"
                  autoFocus
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setIsResetModalOpen(false);
                  setConfirmDeleteText('');
                }}
                disabled={isResettingDb}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                id="btn-confirm-delete-vault"
                onClick={handleConfirmResetDatabase}
                disabled={confirmDeleteText.trim() !== 'DELETE' || isResettingDb}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-lg ${
                  confirmDeleteText.trim() === 'DELETE' && !isResettingDb
                    ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer shadow-rose-900/30'
                    : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                }`}
              >
                {isResettingDb ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Wiping Database & Caches...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete & Wipe All Data</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={pendingDeleteId !== null}
        title="Delete Vault Record"
        message="Delete this record from the SQLite database? This removes the indexed metadata entry without deleting files on disk."
        confirmLabel="Delete Record"
        variant="danger"
        isBusy={isDeletingItem}
        onConfirm={handleConfirmDeleteItem}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
};
