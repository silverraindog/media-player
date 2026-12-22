import React, { useState } from 'react';

interface Chapter {
  id: string;
  title: string;
  timestampSeconds: number;
  thumbnailUrl?: string;
}

interface ChapterMarkersModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaTitle: string;
  durationSeconds: number;
  currentSeconds: number;
  onSeek: (seconds: number) => void;
}

export const ChapterMarkersModal: React.FC<ChapterMarkersModalProps> = ({
  isOpen,
  onClose,
  mediaTitle,
  durationSeconds,
  currentSeconds,
  onSeek,
}) => {
  const [chapters, setChapters] = useState<Chapter[]>([
    { id: 'c1', title: '01. Opening & Introduction', timestampSeconds: 0 },
    { id: 'c2', title: '02. Inciting Incident', timestampSeconds: Math.floor(durationSeconds * 0.15) },
    { id: 'c3', title: '03. First Plot Turning Point', timestampSeconds: Math.floor(durationSeconds * 0.35) },
    { id: 'c4', title: '04. Midpoint Climax', timestampSeconds: Math.floor(durationSeconds * 0.55) },
    { id: 'c5', title: '05. Resolution & Credits', timestampSeconds: Math.floor(durationSeconds * 0.88) },
  ]);
  const [newTitle, setNewTitle] = useState('');

  if (!isOpen) return null;

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remSecs = Math.floor(secs % 60);
    return `${mins}:${remSecs < 10 ? '0' : ''}${remSecs}`;
  };

  const addCurrentPositionChapter = () => {
    if (!newTitle.trim()) return;
    const newChapter: Chapter = {
      id: `c-${Date.now()}`,
      title: newTitle.trim(),
      timestampSeconds: currentSeconds,
    };
    setChapters([...chapters, newChapter].sort((a, b) => a.timestampSeconds - b.timestampSeconds));
    setNewTitle('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-6">
        <div className="flex justify-between items-center">
          <div>
            <h3 className="text-xl font-bold text-white flex items-center gap-2">
              <span>🔖</span> Interactive Chapter Markers
            </h3>
            <p className="text-slate-400 text-xs mt-1">{mediaTitle}</p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg bg-slate-800/50 hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
          <label className="text-xs font-medium text-slate-300">Add Chapter at Current Time ({formatTime(currentSeconds)})</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Chapter title (e.g. Boss Battle)"
              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
            />
            <button
              onClick={addCurrentPositionChapter}
              disabled={!newTitle.trim()}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-sm rounded-lg disabled:opacity-50 transition-all"
            >
              Add Marker
            </button>
          </div>
        </div>

        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {chapters.map((ch) => {
            const isCurrent = Math.abs(currentSeconds - ch.timestampSeconds) < 5;
            return (
              <div
                key={ch.id}
                onClick={() => {
                  onSeek(ch.timestampSeconds);
                  onClose();
                }}
                className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                  isCurrent
                    ? 'bg-indigo-950/50 border-indigo-500 text-white'
                    : 'bg-slate-800/40 border-slate-800 text-slate-300 hover:bg-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-mono px-2 py-1 rounded bg-slate-900 text-indigo-400 border border-slate-700">
                    {formatTime(ch.timestampSeconds)}
                  </span>
                  <span className="text-sm font-medium">{ch.title}</span>
                </div>
                <span className="text-xs text-slate-500">Click to jump</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
