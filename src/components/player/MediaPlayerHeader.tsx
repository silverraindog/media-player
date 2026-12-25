import React from 'react';
import {
  X,
  Film,
  Music,
  Tv,
  List,
  Sliders,
  Cpu,
  Activity,
  Network,
  Eye,
  Keyboard,
  Minimize2,
} from 'lucide-react';
import { MediaMetadata, EpisodeMetadata, TrackMetadata } from '../../types';

export interface MediaPlayerHeaderProps {
  media: MediaMetadata;
  currentEpisode?: EpisodeMetadata;
  currentTrack?: TrackMetadata;
  activeFilePath: string;
  showPlaylistSidebar: boolean;
  onTogglePlaylistSidebar: () => void;
  playerEngine: 'hls' | 'direct' | 'matroska';
  useMatroskaEngine: boolean;
  isMkv: boolean;
  onSelectEngine: (engine: 'hls' | 'direct' | 'matroska') => void;
  hardwareAccel: boolean;
  onToggleHardwareAccel: () => void;
  selectedCodec: 'h264' | 'hevc' | 'av1';
  onChangeCodec: (codec: 'h264' | 'hevc' | 'av1') => void;
  showDiagnosticOverlay: boolean;
  diagView: 'stats' | 'protocol' | 'network' | 'videosrc' | 'buffer';
  onToggleNetMonitor: () => void;
  onOpenVideoSrcMonitor: () => void;
  onToggleDiagnostics: () => void;
  onForceTranscode: () => void;
  showShortcuts?: boolean;
  onToggleShortcuts?: () => void;
  onMinimize?: () => void;
  onClose: () => void;
}

export const MediaPlayerHeader: React.FC<MediaPlayerHeaderProps> = ({
  media,
  currentEpisode,
  currentTrack,
  activeFilePath,
  showPlaylistSidebar,
  onTogglePlaylistSidebar,
  playerEngine,
  useMatroskaEngine,
  isMkv,
  onSelectEngine,
  hardwareAccel,
  onToggleHardwareAccel,
  selectedCodec,
  onChangeCodec,
  showDiagnosticOverlay,
  diagView,
  onToggleNetMonitor,
  onOpenVideoSrcMonitor,
  onToggleDiagnostics,
  onForceTranscode,
  showShortcuts = false,
  onToggleShortcuts,
  onMinimize,
  onClose,
}) => {
  return (
    <div className="flex items-center justify-between px-4 py-3 bg-slate-900/90 border-b border-slate-800 backdrop-blur-sm z-10">
      <div className="flex items-center gap-3 overflow-hidden">
        <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-lg shrink-0">
          {media.type === 'movie' ? (
            <Film className="w-5 h-5" />
          ) : media.type === 'album' ? (
            <Music className="w-5 h-5" />
          ) : (
            <Tv className="w-5 h-5" />
          )}
        </div>
        <div className="truncate">
          <h2 className="text-base font-semibold text-white truncate flex items-center gap-2">
            {media.title}
            {media.year ? <span className="text-xs text-slate-400 font-normal">({media.year})</span> : null}
            {currentEpisode && (
              <span className="text-xs px-2 py-0.5 rounded bg-indigo-900/60 text-indigo-300 font-medium">
                S{String(currentEpisode.seasonNumber).padStart(2, '0')}E
                {String(currentEpisode.episodeNumber).padStart(2, '0')}: {currentEpisode.title}
              </span>
            )}
            {currentTrack && (
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 font-medium">
                Track {currentTrack.trackNumber}: {currentTrack.title}
              </span>
            )}
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Direct Play
            </span>
          </h2>
          <div className="text-xs text-slate-400 truncate flex items-center gap-2 font-mono">
            <span className="text-emerald-400 font-medium">Direct Path:</span>
            <span className="text-slate-300 truncate">
              {activeFilePath || media.matchedFilename || 'Media file'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {media.seasons?.length || media.tracks?.length ? (
          <button
            onClick={onTogglePlaylistSidebar}
            className={`p-2 rounded-lg text-sm flex items-center gap-1.5 transition-colors ${
              showPlaylistSidebar
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
            }`}
            title="Toggle episode/track list"
          >
            <List className="w-4 h-4" />
            <span className="hidden sm:inline text-xs font-medium">
              {media.type === 'album' ? 'Tracks' : 'Episodes'}
            </span>
          </button>
        ) : null}

        <div className="flex items-center bg-slate-900 border border-slate-700 rounded-lg p-0.5 text-xs">
          <button
            onClick={() => onSelectEngine('hls')}
            className={`px-2 py-1 rounded font-medium transition-colors ${
              playerEngine === 'hls' && !useMatroskaEngine
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="HLS On-The-Fly FFmpeg Transcode Engine"
          >
            HLS
          </button>
          <button
            onClick={() => onSelectEngine('direct')}
            className={`px-2 py-1 rounded font-medium transition-colors ${
              playerEngine === 'direct' && !useMatroskaEngine
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
            title="Direct / Express Chunk Stream Engine (Zero-stall)"
          >
            Direct
          </button>
          {isMkv && (
            <button
              onClick={() => onSelectEngine('matroska')}
              className={`px-2 py-1 rounded font-medium transition-colors ${
                useMatroskaEngine || playerEngine === 'matroska'
                  ? 'bg-amber-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Matroska (.MKV) Analyzer Engine"
            >
              MKV
            </button>
          )}
        </div>

        <button
          onClick={onToggleHardwareAccel}
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
            hardwareAccel
              ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/40'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
          title="Toggle Hardware-Accelerated Decoding (GPU / HEVC)"
        >
          <Cpu className="w-4 h-4" />
          <span className="hidden md:inline">HW Accel: {hardwareAccel ? 'ON' : 'OFF'}</span>
        </button>

        <select
          value={selectedCodec}
          onChange={(e) => onChangeCodec(e.target.value as 'h264' | 'hevc' | 'av1')}
          className="bg-slate-900 border border-cyan-500/40 text-cyan-300 rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer"
          title="Select Hardware Acceleration Encoder (H.264, HEVC, AV1)"
        >
          <option value="h264">Encoder: H.264</option>
          <option value="hevc">Encoder: HEVC</option>
          <option value="av1">Encoder: AV1</option>
        </select>

        <button
          onClick={onToggleNetMonitor}
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
            showDiagnosticOverlay && diagView === 'network'
              ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/40'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
          title="Toggle Network Range Request Monitor (HTTP 206 Content-Range)"
        >
          <Network className="w-4 h-4" />
          <span className="hidden md:inline">Net Monitor</span>
        </button>

        <button
          onClick={onOpenVideoSrcMonitor}
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
            showDiagnosticOverlay && diagView === 'videosrc'
              ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
          title="Video Source Monitor: Inspect resolved video tag src scheme (blob vs asset vs http)"
        >
          <Eye className="w-4 h-4 text-amber-400" />
          <span className="hidden md:inline">Video Src Monitor</span>
        </button>

        <button
          onClick={onToggleDiagnostics}
          className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
            showDiagnosticOverlay
              ? 'bg-amber-600/30 text-amber-300 border border-amber-500/40'
              : 'bg-slate-800 text-slate-400 hover:bg-slate-700'
          }`}
          title="Toggle Diagnostic Overlay"
        >
          <Activity className="w-4 h-4" />
          <span className="hidden md:inline">Diagnostics</span>
        </button>

        <button
          onClick={onForceTranscode}
          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow"
          title="Force transcode file to H.264 / AAC"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Force Transcode</span>
        </button>

        {onToggleShortcuts && (
          <button
            type="button"
            onClick={onToggleShortcuts}
            className={`p-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              showShortcuts
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
          >
            <Keyboard className="w-4 h-4" />
          </button>
        )}

        {onMinimize && (
          <button
            type="button"
            onClick={onMinimize}
            className="p-2 text-slate-400 hover:text-emerald-300 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            title="Minimize to Mini-Player"
            aria-label="Minimize to Mini-Player"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
        )}

        <button
          onClick={onClose}
          className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          title="Close Player (Esc)"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
