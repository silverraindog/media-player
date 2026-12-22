import React from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { EpisodeMetadata } from '../../types';

interface ManualMatchSeriesEpisodesProps {
  folderName: string;
  customSeasonNumber: number;
  onChangeSeasonNumber: (season: number) => void;
  episodesList: EpisodeMetadata[];
  expandedEpisodeIndex: number | null;
  onToggleExpandEpisode: (index: number) => void;
  generatingEpIndex: number | null;
  episodeError: { index: number; message: string } | null;
  onDismissEpisodeError: () => void;
  onAddEpisode: () => void;
  onUpdateEpisode: (index: number, field: keyof EpisodeMetadata, val: EpisodeMetadata[keyof EpisodeMetadata]) => void;
  onDeleteEpisode: (index: number) => void;
  onFetchEpisodeSynopsis: (index: number) => void;
}

export const ManualMatchSeriesEpisodes: React.FC<ManualMatchSeriesEpisodesProps> = ({
  folderName,
  customSeasonNumber,
  onChangeSeasonNumber,
  episodesList,
  expandedEpisodeIndex,
  onToggleExpandEpisode,
  generatingEpIndex,
  episodeError,
  onDismissEpisodeError,
  onAddEpisode,
  onUpdateEpisode,
  onDeleteEpisode,
  onFetchEpisodeSynopsis,
}) => (
  <div className="p-3.5 bg-slate-950 border border-purple-900/40 rounded-xl space-y-3">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
        <Layers className="w-3.5 h-3.5" />
        <span>3. TV Season & Episode Synopses Hierarchy</span>
      </span>
      <button
        type="button"
        onClick={onAddEpisode}
        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/40 text-purple-300 text-[11px] font-semibold border border-purple-500/30 transition cursor-pointer"
      >
        <Plus className="w-3 h-3" />
        <span>Add Episode</span>
      </button>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-[11px] text-slate-400 mb-1">
          Matched Season Number (Checked from folder: {folderName || 'Root'}):
        </label>
        <input
          type="number"
          min={0}
          value={customSeasonNumber}
          onChange={(e) => onChangeSeasonNumber(Number(e.target.value))}
          className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-white text-xs font-semibold focus:outline-none focus:border-purple-500"
        />
      </div>

      <div>
        <label className="block text-[11px] text-slate-400 mb-1">
          Episode Count for Season {customSeasonNumber}:
        </label>
        <div className="px-3 py-2 bg-slate-900 border border-slate-800 rounded-lg text-slate-300 text-xs font-mono">
          {episodesList.length} Episode{episodesList.length !== 1 ? 's' : ''} Configured
        </div>
      </div>
    </div>

    {episodeError && (
      <div
        role="alert"
        className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-800/70 text-rose-200 text-[11px] flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>{episodeError.message}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onFetchEpisodeSynopsis(episodeError.index)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onDismissEpisodeError}
            aria-label="Dismiss episode synopsis error"
            className="p-0.5 text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    )}

    {episodesList.length > 0 && (
      <div className="space-y-2 pt-1">
        <span className="text-[11px] font-semibold text-slate-300 block">
          Episode Synopses & Metadata:
        </span>
        <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
          {episodesList.map((ep, idx) => {
            const isExpanded = expandedEpisodeIndex === idx;
            const isEpGen = generatingEpIndex === idx;

            return (
              <div
                key={idx}
                className="bg-slate-900 border border-slate-800 rounded-xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onToggleExpandEpisode(idx)}
                    className="flex items-center gap-2 text-left font-semibold text-white text-xs flex-1 cursor-pointer"
                  >
                    <span className="w-6 h-6 rounded bg-purple-600/30 text-purple-300 flex items-center justify-center font-mono text-[10px]">
                      E{String(ep.episodeNumber).padStart(2, '0')}
                    </span>
                    <span>{ep.title || `Episode ${ep.episodeNumber}`}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400 ml-auto" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 ml-auto" />
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 ml-2">
                    <button
                      type="button"
                      disabled={isEpGen}
                      onClick={() => onFetchEpisodeSynopsis(idx)}
                      className="px-2 py-1 rounded bg-purple-600/20 hover:bg-purple-600/40 text-purple-300 border border-purple-500/30 text-[10px] font-medium flex items-center gap-1 cursor-pointer transition"
                      title="Fetch episode synopsis with Gemini"
                    >
                      <Sparkles className={`w-3 h-3 ${isEpGen ? 'animate-spin' : ''}`} />
                      <span>{isEpGen ? '...' : 'AI Synopsis'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteEpisode(idx)}
                      className="p-1 rounded text-slate-500 hover:text-red-400 hover:bg-slate-800 cursor-pointer transition"
                      title="Remove episode"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-2 pt-1 border-t border-slate-800/80">
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">
                        Episode Title:
                      </label>
                      <input
                        type="text"
                        value={ep.title}
                        onChange={(e) => onUpdateEpisode(idx, 'title', e.target.value)}
                        placeholder="Episode title"
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-0.5">
                        Episode Synopsis / Plot Summary:
                      </label>
                      <textarea
                        rows={2}
                        value={ep.plot || ''}
                        onChange={(e) => onUpdateEpisode(idx, 'plot', e.target.value)}
                        placeholder="Enter or refine episode synopsis..."
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-purple-500 resize-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    )}
  </div>
);
