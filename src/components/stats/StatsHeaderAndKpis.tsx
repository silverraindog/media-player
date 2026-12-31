import React from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Film,
  Filter,
  HardDrive,
  Layers,
  Music,
  Printer,
  RefreshCw,
  Star,
  Tv,
  X,
} from 'lucide-react';
import type { LibraryDistributionStatsResponse, MediaType } from '../../types';

export type GenreSortOption = 'storage-desc' | 'count-desc' | 'rating-desc' | 'name-asc';

interface StatsHeaderAndKpisProps {
  statsData: LibraryDistributionStatsResponse | null;
  error: string | null;
  storageUnit: 'GB' | 'MB';
  isRefreshing: boolean;
  selectedMediaType: 'all' | MediaType;
  genreSort: GenreSortOption;
  onChangeStorageUnit: (unit: 'GB' | 'MB') => void;
  onRefreshStats: () => void;
  onExportJson: () => void;
  onExportCsv?: () => void;
  onOpenPrintableSummary?: () => void;
  onNavigateToVault: () => void;
  onChangeMediaType: (type: 'all' | MediaType) => void;
  onChangeGenreSort: (sort: GenreSortOption) => void;
  onDismissError: () => void;
}

export const StatsHeaderAndKpis: React.FC<StatsHeaderAndKpisProps> = ({
  statsData,
  error,
  storageUnit,
  isRefreshing,
  selectedMediaType,
  genreSort,
  onChangeStorageUnit,
  onRefreshStats,
  onExportJson,
  onExportCsv,
  onOpenPrintableSummary,
  onNavigateToVault,
  onChangeMediaType,
  onChangeGenreSort,
  onDismissError,
}) => (
  <>
    {/* Top Header Card */}
    <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm shadow-xl">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/30 rounded-xl text-indigo-400">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
                Library Stats &amp; Storage Analytics
                <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-md bg-indigo-950/80 border border-indigo-800/50 text-indigo-300">
                  D3 Pie • Recharts • SQLite Vault
                </span>
              </h1>
              <p className="text-sm text-slate-400">
                Visualizing media distribution, GB allocations per genre, and format counts stored in your SQLite vault.
              </p>
            </div>
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5">
            <button
              id="unit-gb-btn"
              onClick={() => onChangeStorageUnit('GB')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                storageUnit === 'GB' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              GB
            </button>
            <button
              id="unit-mb-btn"
              onClick={() => onChangeStorageUnit('MB')}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                storageUnit === 'MB' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              MB
            </button>
          </div>

          <button
            id="refresh-stats-btn"
            onClick={onRefreshStats}
            disabled={isRefreshing}
            className="px-3.5 py-1.5 bg-slate-800/90 hover:bg-slate-750 text-slate-200 hover:text-white border border-slate-700/80 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-400' : ''}`} />
            <span>{isRefreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>

          <button
            id="export-stats-btn"
            onClick={onExportJson}
            disabled={!statsData}
            className="px-3.5 py-1.5 bg-slate-800/90 hover:bg-slate-750 text-slate-200 hover:text-white border border-slate-700/80 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export JSON</span>
          </button>

          {onExportCsv && (
            <button
              id="export-stats-csv-btn"
              onClick={onExportCsv}
              disabled={!statsData}
              className="px-3.5 py-1.5 bg-slate-800/90 hover:bg-slate-750 text-slate-200 hover:text-white border border-slate-700/80 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export CSV</span>
            </button>
          )}

          {onOpenPrintableSummary && (
            <button
              id="print-stats-summary-btn"
              type="button"
              onClick={onOpenPrintableSummary}
              disabled={!statsData}
              className="px-3.5 py-1.5 bg-slate-800/90 hover:bg-slate-750 text-slate-200 hover:text-white border border-slate-700/80 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>Print Summary</span>
            </button>
          )}

          <button
            id="goto-sqlite-vault-btn"
            onClick={onNavigateToVault}
            className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/20 transition-all"
          >
            <Database className="w-3.5 h-3.5" />
            <span>SQLite Vault</span>
            <ExternalLink className="w-3 h-3 opacity-70" />
          </button>
        </div>
      </div>

      {/* Global Filter Bar */}
      <div className="mt-6 pt-5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400 flex items-center gap-1.5 font-medium">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            Filter Format:
          </span>
          <div className="flex items-center gap-1 bg-slate-950/70 p-1 border border-slate-800 rounded-lg">
            <button
              id="filter-format-all"
              onClick={() => onChangeMediaType('all')}
              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                selectedMediaType === 'all' ? 'bg-indigo-600 text-white font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Media
            </button>
            <button
              id="filter-format-movies"
              onClick={() => onChangeMediaType('movie')}
              className={`px-3 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-colors ${
                selectedMediaType === 'movie'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Film className="w-3 h-3 text-indigo-400" />
              Movies Only
            </button>
            <button
              id="filter-format-series"
              onClick={() => onChangeMediaType('series')}
              className={`px-3 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-colors ${
                selectedMediaType === 'series'
                  ? 'bg-purple-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Tv className="w-3 h-3 text-purple-400" />
              TV Series Only
            </button>
            <button
              id="filter-format-albums"
              onClick={() => onChangeMediaType('album')}
              className={`px-3 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-colors ${
                selectedMediaType === 'album'
                  ? 'bg-cyan-600 text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Music className="w-3 h-3 text-cyan-400" />
              Music Only
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            Genre Sort:
          </span>
          <select
            id="genre-sort-select"
            value={genreSort}
            onChange={(e) => onChangeGenreSort(e.target.value as GenreSortOption)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-300 focus:outline-none focus:border-indigo-500"
          >
            <option value="storage-desc">Storage Size ({storageUnit} High → Low)</option>
            <option value="count-desc">Title Count (High → Low)</option>
            <option value="rating-desc">Highest Rated Genre</option>
            <option value="name-asc">Alphabetical (A → Z)</option>
          </select>
        </div>
      </div>
    </div>

    {/* Error state */}
    {error && (
      <div
        id="library-stats-retry-banner"
        role="alert"
        className="bg-rose-950/80 border border-rose-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-100 shadow-lg"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span className="font-medium truncate">{error}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefreshStats}
            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onDismissError}
            className="p-1.5 rounded-lg text-rose-300 hover:text-white hover:bg-rose-900/60 transition cursor-pointer"
            title="Dismiss error"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}

    {/* KPI Metric Summary Cards */}
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Total Vault Storage</span>
          <HardDrive className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-2xl font-bold font-mono text-white tracking-tight">
            {statsData ? statsData.summary.totalSizeGB : '0.0'}
            <span className="text-xs font-normal text-slate-400 ml-1">GB</span>
          </div>
          <div className="text-[11px] text-emerald-400 mt-1 flex items-center gap-1 font-medium">
            <CheckCircle2 className="w-3 h-3" />
            SQLite Indexed
          </div>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Total Titles</span>
          <Layers className="w-4 h-4 text-indigo-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-2xl font-bold font-mono text-white tracking-tight">
            {statsData ? statsData.summary.totalMediaItems : 0}
            <span className="text-xs font-normal text-slate-400 ml-1">items</span>
          </div>
          <div className="text-[11px] text-indigo-300 mt-1 font-medium">
            Across {statsData ? statsData.summary.uniqueGenresCount : 0} genres
          </div>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Movies vs Series</span>
          <Film className="w-4 h-4 text-purple-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-lg font-bold text-white tracking-tight flex items-baseline gap-1.5">
            <span className="text-indigo-400">{statsData?.summary.movieCount || 0}</span>
            <span className="text-xs text-slate-500">/</span>
            <span className="text-purple-400">{statsData?.summary.seriesCount || 0}</span>
            <span className="text-xs text-slate-500">/</span>
            <span className="text-cyan-400">{statsData?.summary.albumCount || 0}</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Film • TV • Music</div>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Series Storage</span>
          <Tv className="w-4 h-4 text-purple-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-2xl font-bold font-mono text-purple-300 tracking-tight">
            {statsData ? statsData.summary.seriesSizeGB : '0.0'}
            <span className="text-xs font-normal text-slate-400 ml-1">GB</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {statsData && statsData.summary.totalSizeGB > 0
              ? `${((statsData.summary.seriesSizeGB / statsData.summary.totalSizeGB) * 100).toFixed(0)}% of storage`
              : '0%'}
          </div>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Movies Storage</span>
          <Film className="w-4 h-4 text-indigo-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-2xl font-bold font-mono text-indigo-300 tracking-tight">
            {statsData ? statsData.summary.movieSizeGB : '0.0'}
            <span className="text-xs font-normal text-slate-400 ml-1">GB</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {statsData && statsData.summary.totalSizeGB > 0
              ? `${((statsData.summary.movieSizeGB / statsData.summary.totalSizeGB) * 100).toFixed(0)}% of storage`
              : '0%'}
          </div>
        </div>
      </div>

      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
        <div className="flex items-center justify-between text-slate-400 text-xs">
          <span>Avg Title Rating</span>
          <Star className="w-4 h-4 text-amber-400" />
        </div>
        <div className="mt-2.5">
          <div className="text-2xl font-bold font-mono text-amber-300 tracking-tight">
            ★ {statsData ? statsData.summary.avgRating : '0.0'}
            <span className="text-xs font-normal text-slate-400 ml-1">/10</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1">High Quality Vault</div>
        </div>
      </div>
    </div>
  </>
);
