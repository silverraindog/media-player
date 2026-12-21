import React from 'react';
import { Sliders } from 'lucide-react';
import { SeriesWatchProgress } from '../../types';

interface VaultEditProgressModalProps {
  selectedProgressToEdit: SeriesWatchProgress | null;
  editSeason: number;
  editEpisode: number;
  editEpisodeTitle: string;
  editMinutes: number;
  editTotalMinutes: number;
  editNotes: string;
  onChangeSeason: (val: number) => void;
  onChangeEpisode: (val: number) => void;
  onChangeEpisodeTitle: (val: string) => void;
  onChangeMinutes: (val: number) => void;
  onChangeTotalMinutes: (val: number) => void;
  onChangeNotes: (val: string) => void;
  onCancel: () => void;
  onSave: () => void;
}

export const VaultEditProgressModal: React.FC<VaultEditProgressModalProps> = ({
  selectedProgressToEdit,
  editSeason,
  editEpisode,
  editEpisodeTitle,
  editMinutes,
  editTotalMinutes,
  editNotes,
  onChangeSeason,
  onChangeEpisode,
  onChangeEpisodeTitle,
  onChangeMinutes,
  onChangeTotalMinutes,
  onChangeNotes,
  onCancel,
  onSave,
}) => {
  if (!selectedProgressToEdit) return null;

  return (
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
                onChange={(e) => onChangeSeason(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Episode Number</label>
              <input
                type="number"
                min={1}
                value={editEpisode}
                onChange={(e) => onChangeEpisode(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Episode Title</label>
            <input
              type="text"
              value={editEpisodeTitle}
              onChange={(e) => onChangeEpisodeTitle(e.target.value)}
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
                onChange={(e) => onChangeMinutes(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Total Duration ({editTotalMinutes}m)</label>
              <input
                type="number"
                min={1}
                value={editTotalMinutes}
                onChange={(e) => onChangeTotalMinutes(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] text-slate-400 mb-1">
              <span>Playback Slider</span>
              <span className="text-emerald-400 font-bold">
                {Math.round(editTotalMinutes > 0 ? (editMinutes / editTotalMinutes) * 100 : 0)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={editTotalMinutes}
              value={editMinutes}
              onChange={(e) => onChangeMinutes(Number(e.target.value))}
              className="w-full accent-indigo-500 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Personal Watch Notes</label>
            <input
              type="text"
              value={editNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="e.g. Left off right after the cliffhanger scene"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            Cancel
          </button>
          <button
            onClick={onSave}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          >
            Save Progress to SQLite
          </button>
        </div>
      </div>
    </div>
  );
};
