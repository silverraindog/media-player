import React from 'react';
import {
  Sparkles,
  Upload,
  Bug,
  Globe,
  Languages,
  FolderSync,
} from 'lucide-react';
import { MediaType } from '../../types';

interface MediaSearchHeroBannerProps {
  isDragging: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  allCount: number;
  seriesCount: number;
  moviesCount: number;
  albumsCount: number;
  importedCount: number;
  originFilter: 'all' | 'imported' | 'curated';
  onChangeOriginFilter: (origin: 'all' | 'imported' | 'curated') => void;
  hasImportAction: boolean;
  onTriggerImport: () => void;
  isDiagnosticImportArmed: boolean;
  onTriggerDiagnosticImport: () => void;
  onDiagnosticDragOver: (e: React.DragEvent) => void;
  onDiagnosticDrop: (e: React.DragEvent) => void;
  onOpenWebCategorizer: () => void;
  onOpenBulkSubtitles: () => void;
  onOpenApiDebugger?: () => void;
  onSyncFromSamba?: () => void;
  isSyncing: boolean;
  onPresetClick: (query: string, type: MediaType) => void;
}

export const MediaSearchHeroBanner: React.FC<MediaSearchHeroBannerProps> = ({
  isDragging,
  onDragOver,
  onDragLeave,
  onDrop,
  allCount,
  seriesCount,
  moviesCount,
  albumsCount,
  importedCount,
  originFilter,
  onChangeOriginFilter,
  hasImportAction,
  onTriggerImport,
  isDiagnosticImportArmed,
  onTriggerDiagnosticImport,
  onDiagnosticDragOver,
  onDiagnosticDrop,
  onOpenWebCategorizer,
  onOpenBulkSubtitles,
  onOpenApiDebugger,
  onSyncFromSamba,
  isSyncing,
  onPresetClick,
}) => {
  return (
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border rounded-2xl p-6 shadow-xl transition-all ${
        isDragging
          ? 'border-indigo-500 bg-indigo-950/70 ring-4 ring-indigo-500/30'
          : 'border-slate-800'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-medium mb-3">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Unified Media Scraper, Categorizer & Samba Sync</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            All Media Library & Network Downloader
          </h1>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Populated with <span className="text-white font-semibold">{allCount}</span> total items ({seriesCount} TV Series, {moviesCount} Movies, and {albumsCount} Music Albums) categorized across Sci-Fi, Drama, Comedy, Action, and more.
          </p>
          {isDragging && (
            <div className="mt-2 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-xs font-medium">
              <Upload className="w-3.5 h-3.5" />
              <span>Drop media files to import into your library</span>
            </div>
          )}
        </div>

        {/* Quick Actions: Web Search Categorizer, Import Files & Ingestion */}
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {hasImportAction && (
            <button
              id="btn-import-local-files"
              type="button"
              onClick={onTriggerImport}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/25 transition cursor-pointer"
              title="Import local video, audio, or media files (⌘O) — or drag and drop files here"
            >
              <Upload className="w-4 h-4" />
              <span>Import Files</span>
            </button>
          )}

          <button
            id="btn-diagnostic-import"
            type="button"
            onClick={onTriggerDiagnosticImport}
            onDragOver={onDiagnosticDragOver}
            onDrop={onDiagnosticDrop}
            className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition cursor-pointer shadow-sm ${
              isDiagnosticImportArmed
                ? 'bg-amber-600/30 hover:bg-amber-600/40 text-amber-200 border-amber-400/70 ring-1 ring-amber-400/40'
                : 'bg-slate-800 hover:bg-slate-750 text-amber-300 hover:text-amber-200 border-amber-500/40'
            }`}
            title="Temporary: Select or drop files here to log full File properties (webkitRelativePath, lastModified, type, etc.) to console before parsing"
          >
            <Bug className="w-4 h-4 text-amber-400" />
            <span>Diagnostic Import</span>
          </button>

          <button
            id="btn-open-web-categorizer"
            onClick={onOpenWebCategorizer}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-lg shadow-indigo-500/25 transition cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            <span>Web Search & Categorize</span>
          </button>

          <button
            id="btn-open-bulk-subtitles"
            onClick={onOpenBulkSubtitles}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-750 text-indigo-300 hover:text-white text-xs font-semibold border border-indigo-500/30 transition cursor-pointer shadow-sm"
            title="Automatically scan and fetch missing .srt subtitles for unwatched items"
          >
            <Languages className="w-4 h-4 text-indigo-400" />
            <span>Bulk Subtitles</span>
          </button>

          {onOpenApiDebugger && (
            <button
              id="btn-open-api-debugger-search"
              onClick={onOpenApiDebugger}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 hover:text-white text-xs font-semibold border border-amber-500/40 transition cursor-pointer shadow-sm"
              title="Open API Debugger to inspect outbound and inbound metadata requests (OMDb, TVMaze, TMDB)"
            >
              <Bug className="w-4 h-4 text-amber-400" />
              <span>API Debugger</span>
            </button>
          )}

          {onSyncFromSamba && (
            <button
              id="btn-sync-samba-all-media"
              onClick={onSyncFromSamba}
              disabled={isSyncing}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:opacity-50"
            >
              <FolderSync className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Scanning Share...' : 'Sync from Samba'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Suggestion Pills & Origin Filters */}
      <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-400 font-medium">Quick Suggestions:</span>
          <button
            id="preset-24-series"
            onClick={() => onPresetClick('24', 'series')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/40 transition cursor-pointer font-medium"
          >
            ⏱️ 24 (Action/Thriller)
          </button>
          <button
            id="preset-severance"
            onClick={() => onPresetClick('Severance', 'series')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
          >
            🚀 Severance (Sci-Fi)
          </button>
          <button
            id="preset-breaking-bad"
            onClick={() => onPresetClick('Breaking Bad', 'series')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
          >
            🎭 Breaking Bad (Drama)
          </button>
          <button
            id="preset-ted-lasso"
            onClick={() => onPresetClick('Ted Lasso', 'series')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
          >
            😂 Ted Lasso (Comedy)
          </button>
          <button
            id="preset-dune-two"
            onClick={() => onPresetClick('Dune', 'movie')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
          >
            🎬 Dune: Part Two (Sci-Fi)
          </button>
          <button
            id="preset-interstellar"
            onClick={() => onPresetClick('Interstellar', 'movie')}
            className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer"
          >
            🚀 Interstellar (Sci-Fi)
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-medium">Origin:</span>
          <button
            id="filter-origin-all"
            onClick={() => onChangeOriginFilter('all')}
            className={`px-2.5 py-1 rounded-lg transition ${
              originFilter === 'all'
                ? 'bg-slate-700 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({allCount})
          </button>
          <button
            id="filter-origin-imported"
            onClick={() => onChangeOriginFilter('imported')}
            className={`px-2.5 py-1 rounded-lg transition ${
              originFilter === 'imported'
                ? 'bg-emerald-600 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Imported ({importedCount})
          </button>
          <button
            id="filter-origin-curated"
            onClick={() => onChangeOriginFilter('curated')}
            className={`px-2.5 py-1 rounded-lg transition ${
              originFilter === 'curated'
                ? 'bg-indigo-600 text-white font-medium'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Curated ({allCount - importedCount})
          </button>
        </div>
      </div>
    </div>
  );
};
