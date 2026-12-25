import React, { useState, useEffect, useMemo } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import {
  Database,
  Bookmark,
  CheckCircle2,
  Trash2,
  Terminal,
  RefreshCw,
  BarChart2,
  AlertTriangle,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  SqliteMediaItem,
  SeriesWatchProgress,
  SqliteStats,
  MediaMetadata,
} from '../types';
import { sqliteBatchWriter, SqliteQueueStatus } from '../services/sqliteBatchWriter';
import { localDbFallback } from '../utils/localDatabaseFallback';
import { VaultProgressTab } from './vault/VaultProgressTab';
import { VaultDatabaseTableTab } from './vault/VaultDatabaseTableTab';
import { VaultSqlQueryTab } from './vault/VaultSqlQueryTab';
import { VaultEditProgressModal } from './vault/VaultEditProgressModal';
import { VaultResetDatabaseModal } from './vault/VaultResetDatabaseModal';

interface SqliteVaultProps {
  onOpenDetails: (media: MediaMetadata) => void;
  onRefreshTrigger?: () => void;
  onNavigateToStats?: () => void;
}

function parseGenresField(rawGenres: unknown): string[] {
  if (Array.isArray(rawGenres)) {
    return rawGenres.map((g) => String(g).trim()).filter(Boolean);
  }
  if (typeof rawGenres === 'string') {
    const trimmed = rawGenres.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((g) => String(g).trim()).filter(Boolean);
        }
      } catch (err) {
        console.warn('[SqliteVault] Failed parsing genres JSON; falling back to comma split:', err);
      }
    }
    return trimmed.split(',').map((g) => g.trim()).filter(Boolean);
  }
  return [];
}

export const SqliteVault: React.FC<SqliteVaultProps> = ({
  onRefreshTrigger,
  onNavigateToStats,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'progress' | 'database' | 'query'>('progress');
  const [mediaItems, setMediaItems] = useState<SqliteMediaItem[]>([]);
  const [watchProgressList, setWatchProgressList] = useState<SeriesWatchProgress[]>([]);
  const [dbStats, setDbStats] = useState<SqliteStats | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [batchStatus, setBatchStatus] = useState<SqliteQueueStatus>(sqliteBatchWriter.getStatus());

  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [selectedMediaType, setSelectedMediaType] = useState<'all' | 'movie' | 'series' | 'album'>('all');

  useEffect(() => {
    const unsub = sqliteBatchWriter.subscribe((status) => {
      setBatchStatus(status);
    });
    return unsub;
  }, []);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingSynopsis, setEditingSynopsis] = useState('');

  const [customSql, setCustomSql] = useState('SELECT title, synopsis, year, rating FROM media_items;');
  const [queryResult, setQueryResult] = useState<{ columns: string[]; values: unknown[][] } | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [isExecutingSql, setIsExecutingSql] = useState(false);

  const [selectedProgressToEdit, setSelectedProgressToEdit] = useState<SeriesWatchProgress | null>(null);
  const [editSeason, setEditSeason] = useState(1);
  const [editEpisode, setEditEpisode] = useState(1);
  const [editEpisodeTitle, setEditEpisodeTitle] = useState('');
  const [editMinutes, setEditMinutes] = useState(0);
  const [editTotalMinutes, setEditTotalMinutes] = useState(50);
  const [editNotes, setEditNotes] = useState('');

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
      sqliteBatchWriter.lockWrites();
      localDbFallback.clearAll();

      const isTauri = typeof window !== 'undefined' && '__TAURI_IPC__' in window;
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/tauri');
          await invoke('reset_database');
          await invoke('save_vault_state', {
            stateJson: JSON.stringify({ mediaLibrary: [], sambaTree: [] }),
          }).catch((saveErr) => {
            console.warn('[SqliteVault] Failed clearing Tauri vault state after reset:', saveErr);
          });
        } catch (tauriErr) {
          console.warn('[SqliteVault] Tauri reset invoke error:', tauriErr);
        }
      }

      let response = await fetch('/api/db/reset', { method: 'DELETE' });
      if (!response.ok) {
        response = await fetch('/api/db/reset', { method: 'POST' });
      }

      const resData = await response.json().catch((err) => {
        console.warn('[SqliteVault] Reset response JSON parse failed:', err);
        return null;
      });
      if (!response.ok || (resData && resData.success === false)) {
        throw new Error(resData?.message || 'Backend failed to process database file unlinking.');
      }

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

      if (typeof window !== 'undefined' && window.indexedDB) {
        try {
          const idb = window.indexedDB as unknown as {
            databases?: () => Promise<Array<{ name?: string }>>;
          };
          if (typeof idb.databases === 'function') {
            const dbs = await idb.databases();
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

      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (err: unknown) {
      console.error('[SqliteVault] Reset database failed:', err);
      sqliteBatchWriter.unlockWrites();
      setResetStatusAlert({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to wipe SQLite database.',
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
        const mediaData = await mediaRes.json().catch((err) => {
          console.warn('[SqliteVault] /api/db/media JSON parse error:', err);
          return { success: false };
        });
        if (mediaData.success && Array.isArray(mediaData.items)) {
          setMediaItems(mediaData.items);
        } else {
          failures.push('titles');
        }
      } else {
        failures.push('titles');
      }

      if (progRes.ok) {
        const progData = await progRes.json().catch((err) => {
          console.warn('[SqliteVault] /api/db/progress JSON parse error:', err);
          return { success: false };
        });
        if (progData.success && Array.isArray(progData.progress)) {
          setWatchProgressList(progData.progress);
        } else {
          failures.push('watch progress');
        }
      } else {
        failures.push('watch progress');
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json().catch((err) => {
          console.warn('[SqliteVault] /api/db/stats JSON parse error:', err);
          return { success: false };
        });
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
    } catch (err: unknown) {
      console.error('Error fetching SQLite data:', err);
      setLoadError(err instanceof Error ? err.message : 'Failed to connect to the local SQLite database.');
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
    } catch (err: unknown) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to save synopsis update to SQLite.');
    }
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
    } catch (err: unknown) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to delete record from SQLite.');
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
    } catch (err: unknown) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to save watch progress update to SQLite.');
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
    } catch (err: unknown) {
      console.error(err);
      setLoadError(err instanceof Error ? err.message : 'Failed to advance episode progress in SQLite.');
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
    } catch (err: unknown) {
      setQueryError(err instanceof Error ? err.message : 'Execution error');
    } finally {
      setIsExecutingSql(false);
    }
  };

  const availableGenres = useMemo(() => {
    const genreMap = new Map<string, number>();
    mediaItems.forEach((m) => {
      parseGenresField(m.genres).forEach((trimmed) => {
        genreMap.set(trimmed, (genreMap.get(trimmed) || 0) + 1);
      });
    });
    return Array.from(genreMap.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [mediaItems]);

  const filteredMedia = useMemo(() => {
    return mediaItems.filter((item) => {
      if (selectedMediaType !== 'all' && item.media_type !== selectedMediaType) return false;

      if (selectedGenres.length > 0) {
        const itemGenres = parseGenresField(item.genres);
        if (!itemGenres.some((g) => selectedGenres.includes(g))) return false;
      }

      const q = searchFilter.toLowerCase();
      if (!q) return true;
      const title = (item.title || '').toLowerCase();
      const synopsis = (item.synopsis || '').toLowerCase();
      return title.includes(q) || synopsis.includes(q);
    });
  }, [mediaItems, searchFilter, selectedGenres, selectedMediaType]);

  return (
    <div className="space-y-6">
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
          <div
            className={`mt-4 p-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
              resetStatusAlert.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {resetStatusAlert.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span>{resetStatusAlert.message}</span>
            </div>
            <button onClick={() => setResetStatusAlert(null)} className="p-1 hover:bg-white/10 rounded">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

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

      {activeSubTab === 'progress' && (
        <VaultProgressTab
          watchProgressList={watchProgressList}
          onOpenProgressEditor={handleOpenProgressEditor}
          onAdvanceNextEpisode={handleAdvanceNextEpisode}
        />
      )}

      {activeSubTab === 'database' && (
        <VaultDatabaseTableTab
          mediaItemsCount={mediaItems.length}
          filteredMedia={filteredMedia}
          availableGenres={availableGenres}
          selectedGenres={selectedGenres}
          onToggleGenre={(name) =>
            setSelectedGenres((prev) =>
              prev.includes(name) ? prev.filter((pg) => pg !== name) : [...prev, name]
            )
          }
          onClearGenres={() => setSelectedGenres([])}
          selectedMediaType={selectedMediaType}
          onSelectMediaType={setSelectedMediaType}
          searchFilter={searchFilter}
          onSearchFilterChange={setSearchFilter}
          editingItemId={editingItemId}
          editingSynopsis={editingSynopsis}
          onStartEditSynopsis={(item) => {
            setEditingItemId(item.id);
            setEditingSynopsis(item.synopsis || '');
          }}
          onChangeEditingSynopsis={setEditingSynopsis}
          onSaveSynopsis={handleUpdateSynopsis}
          onCancelEditSynopsis={() => setEditingItemId(null)}
          onDeleteItem={(id) => setPendingDeleteId(id)}
        />
      )}

      {activeSubTab === 'query' && (
        <VaultSqlQueryTab
          customSql={customSql}
          onChangeCustomSql={setCustomSql}
          onRunCustomSql={handleRunCustomSql}
          isExecutingSql={isExecutingSql}
          queryError={queryError}
          queryResult={queryResult}
        />
      )}

      <VaultEditProgressModal
        selectedProgressToEdit={selectedProgressToEdit}
        editSeason={editSeason}
        editEpisode={editEpisode}
        editEpisodeTitle={editEpisodeTitle}
        editMinutes={editMinutes}
        editTotalMinutes={editTotalMinutes}
        editNotes={editNotes}
        onChangeSeason={setEditSeason}
        onChangeEpisode={setEditEpisode}
        onChangeEpisodeTitle={setEditEpisodeTitle}
        onChangeMinutes={setEditMinutes}
        onChangeTotalMinutes={setEditTotalMinutes}
        onChangeNotes={setEditNotes}
        onCancel={() => setSelectedProgressToEdit(null)}
        onSave={handleSaveProgress}
      />

      <VaultResetDatabaseModal
        isOpen={isResetModalOpen}
        isResettingDb={isResettingDb}
        confirmDeleteText={confirmDeleteText}
        onChangeConfirmText={setConfirmDeleteText}
        onClose={() => {
          if (!isResettingDb) {
            setIsResetModalOpen(false);
            setConfirmDeleteText('');
          }
        }}
        onConfirmReset={handleConfirmResetDatabase}
      />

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
