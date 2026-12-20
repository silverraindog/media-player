import React, { useMemo } from 'react';
import { type CellComponentProps, type RowComponentProps } from 'react-window';
import {
  Sparkles,
  Tag,
  FileQuestion,
  ImageOff,
  FolderOpen,
} from 'lucide-react';
import type { MediaMetadata } from '../../types';
import {
  isMediaInUnsortedPath,
  isMediaMissingArtwork,
  isMediaMissingGenres,
  isMediaMissingSynopsis,
} from '../../utils/mediaExtractor';

export interface MediaDefectFlags {
  inUnsorted: boolean;
  missingSyn: boolean;
  missingArt: boolean;
  missingGen: boolean;
  isUncategorized: boolean;
}

export interface UncategorizedRowExtraProps {
  items: MediaMetadata[];
  flagsById: Map<string, MediaDefectFlags>;
  hasManualMatch: boolean;
  onSelectForWebCategorize: (item: MediaMetadata) => void;
  onManualMatch?: (item: MediaMetadata) => void;
}

export const UncategorizedMediaItemCard = React.memo(
  ({
    item,
    flags,
    hasManualMatch,
    onSelectForWebCategorize,
    onManualMatch,
  }: {
    item: MediaMetadata;
    flags?: MediaDefectFlags;
    hasManualMatch: boolean;
    onSelectForWebCategorize: (item: MediaMetadata) => void;
    onManualMatch?: (item: MediaMetadata) => void;
  }) => {
    const missingSyn = flags ? flags.missingSyn : isMediaMissingSynopsis(item);
    const missingArt = flags ? flags.missingArt : isMediaMissingArtwork(item);
    const missingGen = flags ? flags.missingGen : isMediaMissingGenres(item);
    const inUnsorted = flags ? flags.inUnsorted : isMediaInUnsortedPath(item);
    const displayPath = item.folderPath || item.recommendedFolderStructure || item.path;

    return (
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-slate-900/90 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 transition">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-14 rounded-lg bg-slate-950 border border-slate-800 shrink-0 overflow-hidden flex items-center justify-center relative">
            {item.posterUrl && !missingArt ? (
              <img
                src={item.posterUrl}
                alt={item.title}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-slate-600">
                <ImageOff className="w-4 h-4 text-amber-500/70 mb-0.5" />
                <span className="text-[8px] font-mono">No Art</span>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-white truncate max-w-xs sm:max-w-sm">
                {item.title}
              </span>
              {item.year && (
                <span className="text-[10px] text-slate-400 font-mono">
                  ({item.year})
                </span>
              )}
              <span
                className={`px-1.5 py-0.2 rounded text-[9px] font-semibold uppercase ${
                  item.type === 'series'
                    ? 'bg-purple-950 text-purple-300 border border-purple-800/60'
                    : item.type === 'album'
                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/60'
                    : 'bg-cyan-950 text-cyan-300 border border-cyan-800/60'
                }`}
              >
                {item.type}
              </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {inUnsorted && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-orange-950/80 border border-orange-700/70 text-orange-300 flex items-center gap-1 font-medium">
                  <FolderOpen className="w-3 h-3" />
                  <span>Unsorted Path</span>
                </span>
              )}
              {missingGen && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-950/80 border border-indigo-800/70 text-indigo-300 flex items-center gap-1 font-medium">
                  <Tag className="w-3 h-3" />
                  <span>Needs Genres</span>
                </span>
              )}
              {missingSyn && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-950/80 border border-red-800/70 text-red-300 flex items-center gap-1 font-medium">
                  <FileQuestion className="w-3 h-3" />
                  <span>Missing Synopsis</span>
                </span>
              )}
              {missingArt && (
                <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-950/80 border border-amber-800/70 text-amber-300 flex items-center gap-1 font-medium">
                  <ImageOff className="w-3 h-3" />
                  <span>Missing Artwork</span>
                </span>
              )}
              {displayPath && (
                <span className="text-[10px] font-mono text-slate-500 truncate max-w-[220px] hidden md:inline" title={displayPath}>
                  {displayPath}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pt-1 sm:pt-0">
          <button
            type="button"
            onClick={() => onSelectForWebCategorize(item)}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer"
            title="One-click Web Search & Categorize"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Web Categorize</span>
          </button>

          {hasManualMatch && onManualMatch && (
            <button
              type="button"
              onClick={() => onManualMatch(item)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-[11px] font-semibold transition border border-slate-700 flex items-center gap-1 cursor-pointer"
              title="Manual TMDB Match & Synopsis"
            >
              <Tag className="w-3.5 h-3.5 text-amber-400" />
              <span>Manual Match</span>
            </button>
          )}
        </div>
      </div>
    );
  }
);

export const UncategorizedMediaRow = ({
  index,
  style,
  items,
  flagsById,
  hasManualMatch,
  onSelectForWebCategorize,
  onManualMatch,
}: RowComponentProps<UncategorizedRowExtraProps>): React.ReactElement => {
  const item = items[index];
  return (
    <div style={style} className="pb-2.5 pr-1">
      {item ? (
        <UncategorizedMediaItemCard
          item={item}
          flags={flagsById.get(item.id)}
          hasManualMatch={hasManualMatch}
          onSelectForWebCategorize={onSelectForWebCategorize}
          onManualMatch={onManualMatch}
        />
      ) : null}
    </div>
  );
};

export type UncatCategoryFilter = 'all' | 'movie' | 'series' | 'album';
export type UncatSubFilter = 'all' | 'unsorted' | 'synopsis' | 'artwork' | 'genres';

export interface UncatNavItem {
  id: UncatSubFilter;
  label: string;
  count: number;
  activeClass: string;
  width: number;
}

export interface UncatNavCellExtraProps {
  items: UncatNavItem[];
  activeFilter: UncatSubFilter;
  onSelectFilter: (id: UncatSubFilter) => void;
}

export const UncatNavCell = ({
  columnIndex,
  style,
  items,
  activeFilter,
  onSelectFilter,
}: CellComponentProps<UncatNavCellExtraProps>): React.ReactElement | null => {
  const navItem = items[columnIndex];
  if (!navItem) return null;
  const isActive = activeFilter === navItem.id;
  return (
    <div style={style} className="pr-1.5 flex items-center">
      <button
        type="button"
        onClick={() => onSelectFilter(navItem.id)}
        className={`w-full h-[30px] px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap truncate ${
          isActive
            ? navItem.activeClass
            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
        }`}
      >
        {navItem.label} ({navItem.count})
      </button>
    </div>
  );
};

export interface SearchPresetItem {
  name: string;
  type: string;
  category: string;
}

export interface PresetNavCellExtraProps {
  presets: SearchPresetItem[];
  onSelectPreset: (preset: SearchPresetItem) => void;
}

export const PresetNavCell = ({
  columnIndex,
  style,
  presets,
  onSelectPreset,
}: CellComponentProps<PresetNavCellExtraProps>): React.ReactElement | null => {
  const preset = presets[columnIndex];
  if (!preset) return null;
  return (
    <div style={style} className="pr-1.5 flex items-center">
      <button
        type="button"
        onClick={() => onSelectPreset(preset)}
        className="w-full h-[28px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-[11px] font-medium transition cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap truncate"
      >
        <span className="truncate">{preset.name}</span>
        <span className="text-[10px] text-indigo-400 opacity-80 shrink-0">({preset.category})</span>
      </button>
    </div>
  );
};

export interface ApiLogItemEntry {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  requestBody?: any;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  responseBody?: any;
  error?: string;
}

export interface ApiLogRowExtraProps {
  logs: ApiLogItemEntry[];
}

export const ApiLogItemCard = React.memo(({ log }: { log: ApiLogItemEntry }) => {
  const headerKeys = log.headers ? Object.keys(log.headers) : [];
  const isOk = log.status >= 200 && log.status < 300;
  const methodBadgeClass =
    log.method === 'POST'
      ? 'bg-indigo-950 text-indigo-300 border border-indigo-800/60'
      : log.method.includes('FALLBACK') || log.method.includes('RESOLVER')
      ? 'bg-amber-950 text-amber-300 border border-amber-800/60'
      : log.method.startsWith('BATCH')
      ? 'bg-purple-950 text-purple-300 border border-purple-800/60'
      : 'bg-emerald-950 text-emerald-300 border border-emerald-800/60';

  const formattedResponse = useMemo(() => {
    if (log.responseBody === undefined || log.responseBody === null) return '';
    if (typeof log.responseBody === 'string') return log.responseBody;
    try {
      return JSON.stringify(log.responseBody, null, 2);
    } catch {
      return String(log.responseBody);
    }
  }, [log.responseBody]);

  return (
    <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${methodBadgeClass}`}>
            {log.method}
          </span>
          <span className="text-slate-200 font-bold truncate" title={log.url}>
            {log.url}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
              isOk ? 'bg-emerald-950 text-emerald-400' : 'bg-rose-950 text-rose-400'
            }`}
          >
            {log.status} {log.statusText}
          </span>
          <span className="text-slate-500 text-[10px]">{log.timestamp.split('T')[1]?.slice(0, 8)}</span>
        </div>
      </div>

      {log.requestBody !== undefined && (
        <div className="text-[11px] text-slate-400 break-all">
          <strong className="text-indigo-400">Payload:</strong> {JSON.stringify(log.requestBody)}
        </div>
      )}

      {headerKeys.length > 0 && (
        <div className="text-[10px] text-slate-400 break-all">
          <strong className="text-cyan-400">Headers:</strong>{' '}
          {headerKeys.map((k) => `${k}: ${log.headers[k]}`).join(' | ')}
        </div>
      )}

      {formattedResponse && (
        <pre className="text-[10px] text-emerald-300/90 bg-slate-950/90 border border-slate-800/80 rounded p-2 max-h-24 overflow-y-auto whitespace-pre-wrap break-words">
          {formattedResponse}
        </pre>
      )}

      {log.error && (
        <div className="text-[11px] text-rose-400 break-words">
          <strong>Error:</strong> {log.error}
        </div>
      )}
    </div>
  );
});

export const ApiLogRow = ({ index, style, logs }: RowComponentProps<ApiLogRowExtraProps>): React.ReactElement | null => {
  const log = logs[index];
  if (!log) return null;
  return (
    <div style={style} className="pb-2.5 pr-1">
      <ApiLogItemCard log={log} />
    </div>
  );
};

export const POPULAR_SEARCH_PRESETS: SearchPresetItem[] = [
  { name: 'Breaking Bad', type: 'series', category: 'Crime / Drama' },
  { name: '24', type: 'series', category: 'Action / Thriller' },
  { name: 'Severance', type: 'series', category: 'Sci-Fi' },
  { name: 'The Bear', type: 'series', category: 'Drama / Comedy' },
  { name: 'Ted Lasso', type: 'series', category: 'Comedy' },
  { name: 'Dune: Part Two', type: 'movie', category: 'Sci-Fi' },
  { name: 'Interstellar', type: 'movie', category: 'Sci-Fi' },
  { name: 'Succession', type: 'series', category: 'Drama' },
  { name: 'Oppenheimer', type: 'movie', category: 'Drama / Biography' },
  { name: 'Stranger Things', type: 'series', category: 'Sci-Fi / Horror' },
  { name: 'Arcane', type: 'series', category: 'Animation / Sci-Fi' },
  { name: 'The Office', type: 'series', category: 'Comedy' },
];
