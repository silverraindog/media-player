import React, { useState } from 'react';
import {
  ListMusic,
  Plus,
  Trash2,
  Play,
  ArrowUp,
  ArrowDown,
  Download,
  ChevronRight,
} from 'lucide-react';
import type {
  CustomAudioPlaylist,
  CustomAudioPlaylistTrack,
} from '../../utils/musicPlaylists';
import { buildCustomPlaylistM3u } from '../../utils/musicPlaylists';

interface CustomAudioPlaylistsPanelProps {
  playlists: CustomAudioPlaylist[];
  onCreatePlaylist: (name: string) => void;
  onDeletePlaylist: (id: string) => void;
  onMoveTrack: (playlistId: string, trackEntryId: string, direction: 'up' | 'down') => void;
  onRemoveTrack: (playlistId: string, trackEntryId: string) => void;
  onPlayTrack: (track: CustomAudioPlaylistTrack) => void;
}

export const CustomAudioPlaylistsPanel: React.FC<CustomAudioPlaylistsPanelProps> = ({
  playlists,
  onCreatePlaylist,
  onDeletePlaylist,
  onMoveTrack,
  onRemoveTrack,
  onPlayTrack,
}) => {
  const [newName, setNewName] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);

  const active = playlists.find((p) => p.id === activeId) || null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed);
    setNewName('');
  };

  const handleExportM3u = (pl: CustomAudioPlaylist) => {
    const content = buildCustomPlaylistM3u(pl);
    const blob = new Blob([content], { type: 'audio/x-mpegurl;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${pl.name.replace(/\s+/g, '_')}.m3u`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      id="custom-audio-playlists-panel"
      className="bg-slate-900/90 border border-slate-800 rounded-xl p-4 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <ListMusic className="w-4 h-4 text-emerald-400" />
          <span>Custom Mix Playlists</span>
          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono tabular-nums">
            {playlists.length}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name…"
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500/60"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create</span>
          </button>
        </form>
      </div>

      {playlists.length === 0 ? (
        <p className="text-xs text-slate-400">
          Create a custom playlist to combine tracks from multiple albums, then click the <strong className="text-emerald-300">+</strong> icon next to any track below.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {playlists.map((pl) => {
            const isSelected = activeId === pl.id;
            return (
              <div
                key={pl.id}
                onClick={() => setActiveId(isSelected ? null : pl.id)}
                className={`rounded-xl border p-3 flex items-center justify-between gap-2 cursor-pointer transition ${
                  isSelected
                    ? 'bg-emerald-950/35 border-emerald-500/60'
                    : 'bg-slate-950 border-slate-800 hover:border-emerald-500/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{pl.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {pl.tracks.length} {pl.tracks.length === 1 ? 'track' : 'tracks'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleExportM3u(pl);
                    }}
                    title="Export M3U"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-300 hover:bg-slate-800 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeletePlaylist(pl.id);
                      if (activeId === pl.id) setActiveId(null);
                    }}
                    title="Delete playlist"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <ChevronRight
                    className={`w-4 h-4 text-slate-500 transition-transform ${
                      isSelected ? 'rotate-90 text-emerald-400' : ''
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {active && (
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-300">{active.name} Track Order</span>
            {active.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => onPlayTrack(active.tracks[0])}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition cursor-pointer"
              >
                <Play className="w-3 h-3 fill-white" />
                <span>Play All</span>
              </button>
            )}
          </div>

          {active.tracks.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              No tracks added yet. Click the + button next to any album track below to add it here.
            </p>
          ) : (
            <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
              {active.tracks.map((track, idx) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800/80 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <span className="text-[10px] font-mono text-slate-500 w-5 shrink-0">{idx + 1}.</span>
                    <span className="text-slate-100 group-hover:text-emerald-300 truncate font-medium">
                      {track.title}
                    </span>
                    <span className="text-[10px] text-slate-500 truncate hidden sm:inline">
                      — {track.artist} ({track.albumTitle})
                    </span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-mono text-slate-500 mr-1">{track.duration}</span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onMoveTrack(active.id, track.id, 'up')}
                      aria-label="Move track up"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === active.tracks.length - 1}
                      onClick={() => onMoveTrack(active.id, track.id, 'down')}
                      aria-label="Move track down"
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveTrack(active.id, track.id)}
                      aria-label="Remove track"
                      className="p-1 rounded hover:bg-rose-500/15 text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
