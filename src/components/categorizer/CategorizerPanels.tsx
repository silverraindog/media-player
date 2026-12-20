import React from 'react';
import { List } from 'react-window';
import {
  Check,
  CheckCircle2,
  FileCode,
  FolderPlus,
  HardDrive,
  Play,
  Star,
  Tag,
} from 'lucide-react';
import type { MediaMetadata } from '../../types';
import {
  ApiLogRow,
  type ApiLogItemEntry,
  type ApiLogRowExtraProps,
} from './CategorizerRows';

interface CategorizerSearchResultCardProps {
  resultData: MediaMetadata;
  detectedCategories: string[];
  selectedPrimaryCategory: string;
  onSelectPrimaryCategory: (genre: string) => void;
  isSaved: boolean;
  onSave: () => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onCategorizeAndPlay: () => void;
  onOpenInNfoStudio?: (media: MediaMetadata) => void;
  onClose: () => void;
}

export const CategorizerSearchResultCard: React.FC<CategorizerSearchResultCardProps> = ({
  resultData,
  detectedCategories,
  selectedPrimaryCategory,
  onSelectPrimaryCategory,
  isSaved,
  onSave,
  onPlayMedia,
  onCategorizeAndPlay,
  onOpenInNfoStudio,
  onClose,
}) => (
  <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-5 animate-in fade-in zoom-in-95 duration-200 shadow-xl">
    <div className="flex flex-col sm:flex-row gap-5">
      <div className="w-28 sm:w-36 h-40 sm:h-52 rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shrink-0 shadow-lg relative group">
        <img
          src={resultData.posterUrl}
          alt={resultData.title}
          className="w-full h-full object-cover"
        />
        <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/80 backdrop-blur-sm text-white font-bold text-[10px] uppercase">
          {resultData.type}
        </div>
      </div>

      <div className="flex-1 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <span>{resultData.title}</span>
              <span className="text-sm text-slate-400 font-normal">({resultData.year})</span>
            </h3>
            {resultData.tagline && (
              <p className="text-xs italic text-indigo-400 mt-0.5">"{resultData.tagline}"</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs font-bold">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            <span>{resultData.rating?.toFixed(1) || '—'} / 10</span>
          </div>
        </div>

        <div className="space-y-1.5 bg-slate-950/70 p-3.5 rounded-xl border border-slate-800/80">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-indigo-400" />
              <span>Discovered Categories & Genres:</span>
            </span>
            <span className="text-[11px] text-slate-400">Click to set primary</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {detectedCategories.map((genre) => {
              const isPrimary = selectedPrimaryCategory === genre;
              return (
                <button
                  key={genre}
                  type="button"
                  onClick={() => onSelectPrimaryCategory(genre)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                    isPrimary
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30 ring-2 ring-indigo-400'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700'
                  }`}
                >
                  <span>{genre}</span>
                  {isPrimary && <Check className="w-3.5 h-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">
          {resultData.overview}
        </p>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 pt-1">
          {resultData.directors && resultData.directors.length > 0 && (
            <div>
              <span className="text-slate-500">Director/Creator: </span>
              <span className="text-slate-300 font-medium">{resultData.directors.join(', ')}</span>
            </div>
          )}
          {resultData.studio && (
            <div>
              <span className="text-slate-500">Studio: </span>
              <span className="text-slate-300 font-medium">{resultData.studio}</span>
            </div>
          )}
          {resultData.certification && (
            <div>
              <span className="text-slate-500">Rating: </span>
              <span className="text-slate-300 font-medium">{resultData.certification}</span>
            </div>
          )}
        </div>
      </div>
    </div>

    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800/80 text-xs space-y-1">
      <div className="flex items-center gap-1.5 text-slate-400 font-semibold">
        <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
        <span>Recommended Samba Share Path:</span>
      </div>
      <div className="font-mono text-emerald-400 text-[11px] truncate bg-slate-900/90 px-2.5 py-1.5 rounded-lg border border-slate-800">
        {resultData.recommendedFolderStructure}
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
      <div className="flex items-center gap-2">
        <button
          onClick={onSave}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
            isSaved
              ? 'bg-emerald-600 text-white'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/30'
          }`}
        >
          {isSaved ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Saved to Media Library!</span>
            </>
          ) : (
            <>
              <FolderPlus className="w-4 h-4" />
              <span>Save & Download Assets to Vault</span>
            </>
          )}
        </button>

        {onPlayMedia && (
          <button
            onClick={onCategorizeAndPlay}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-md shadow-cyan-600/30 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-white" />
            <span>Categorize & Play</span>
          </button>
        )}
      </div>

      {onOpenInNfoStudio && (
        <button
          onClick={() => {
            onOpenInNfoStudio(resultData);
            onClose();
          }}
          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition cursor-pointer"
        >
          <FileCode className="w-3.5 h-3.5 text-indigo-400" />
          <span>Open in NFO Studio</span>
        </button>
      )}
    </div>
  </div>
);

interface CategorizerLogsDrawerProps {
  apiLogs: ApiLogItemEntry[];
  dynamicApiLogRowHeight: any;
  apiLogRowProps: ApiLogRowExtraProps;
  getApiLogRowKey: (index: number, data: ApiLogRowExtraProps) => string;
  onOpenApiDebugger?: () => void;
  onClearLogs: () => void;
  onCloseLogs: () => void;
}

export const CategorizerLogsDrawer: React.FC<CategorizerLogsDrawerProps> = ({
  apiLogs,
  dynamicApiLogRowHeight,
  apiLogRowProps,
  getApiLogRowKey,
  onOpenApiDebugger,
  onClearLogs,
  onCloseLogs,
}) => (
  <div className="bg-slate-950 border-t border-slate-800 p-4 max-h-72 overflow-y-auto shrink-0 font-mono text-xs">
    <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-800">
      <div className="flex items-center gap-2 text-amber-400 font-bold">
        <FileCode className="w-4 h-4" />
        <span>API Diagnostic Inspector & Response Headers ({apiLogs.length} entries)</span>
      </div>
      <div className="flex items-center gap-2">
        {onOpenApiDebugger && (
          <button
            type="button"
            onClick={onOpenApiDebugger}
            className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-semibold flex items-center gap-1 shadow-sm"
          >
            <span>Open Full API Debugger</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClearLogs}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
        >
          Clear Logs
        </button>
        <button
          type="button"
          onClick={onCloseLogs}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
        >
          Close Logs
        </button>
      </div>
    </div>
    {apiLogs.length === 0 ? (
      <p className="text-slate-500 italic py-2 text-center">No API requests recorded yet. Perform a search or categorize media to view network traces.</p>
    ) : (
      <List<ApiLogRowExtraProps>
        rowCount={apiLogs.length}
        rowHeight={dynamicApiLogRowHeight}
        rowComponent={ApiLogRow}
        rowProps={apiLogRowProps}
        rowKey={getApiLogRowKey}
        defaultHeight={200}
        overscanCount={4}
        style={{ height: Math.min(220, Math.max(96, apiLogs.length * 124)), width: '100%' }}
      />
    )}
  </div>
);
