import React from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
} from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';

export interface HlsControlBarProps {
  showControls: boolean;
  isAudio: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  bufferSecondsAhead: number;
  volume: number;
  isMuted: boolean;
  playbackSpeed: number;
  isFullscreen: boolean;
  probeData: StreamProbeData | null;
  formatTime: (secs: number) => string;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onVolumeChange: (vol: number) => void;
  onSpeedChange: (speed: number) => void;
  onToggleFullscreen: () => void;
}

export const HlsControlBar: React.FC<HlsControlBarProps> = ({
  showControls,
  isAudio,
  isPlaying,
  currentTime,
  duration,
  bufferedEnd,
  bufferSecondsAhead,
  volume,
  isMuted,
  playbackSpeed,
  isFullscreen,
  probeData,
  formatTime,
  onTogglePlay,
  onSeek,
  onToggleMute,
  onVolumeChange,
  onSpeedChange,
  onToggleFullscreen,
}) => {
  return (
    <div
      className={`absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-slate-950/95 via-slate-950/85 to-transparent px-4 py-3 flex flex-col gap-2 transition-opacity duration-300 ${
        showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {probeData?.chapters && probeData.chapters.length > 0 && (
        <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-hide">
          {probeData.chapters.map((c) => (
            <button
              key={c.id}
              onClick={() => onSeek(c.start_time)}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-indigo-600 text-[10px] text-slate-300 hover:text-white truncate whitespace-nowrap min-w-max"
              title={c.tags?.title || `Chapter ${c.id}`}
            >
              {c.tags?.title || `Chapter ${c.id}`}
            </button>
          ))}
        </div>
      )}

      <div className="relative w-full group/scrub py-1 cursor-pointer">
        <div className="relative w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          {probeData?.chapters?.map((c) => (
            <div
              key={c.id}
              className="absolute h-full bg-indigo-500/40"
              style={{
                left: `${(c.start_time / (duration || 1)) * 100}%`,
                width: `${Math.max(0.5, ((c.end_time - c.start_time) / (duration || 1)) * 100)}%`,
              }}
              title={c.tags?.title || `Chapter ${c.id}`}
            />
          ))}
          <div
            className="absolute left-0 top-0 bottom-0 bg-slate-700/80 transition-all duration-200"
            style={{ width: `${(bufferedEnd / (duration || 1)) * 100}%` }}
          />
          <div
            className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full"
            style={{ width: `${(currentTime / (duration || 1)) * 100}%` }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={duration || 100}
          step="0.1"
          value={currentTime}
          onChange={(e) => onSeek(parseFloat(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={onTogglePlay}
            className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shadow-lg shadow-indigo-600/30"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            onClick={() => onSeek(Math.max(0, currentTime - 10))}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors hidden sm:inline"
            title="Rewind 10 seconds"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <div className="text-xs font-mono text-slate-300">
            <span className="text-white font-semibold">{formatTime(currentTime)}</span>
            <span className="text-slate-500 mx-1">/</span>
            <span>{formatTime(duration)}</span>
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 text-slate-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>Buffer: {bufferSecondsAhead.toFixed(1)}s</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 group/vol">
            <button
              onClick={onToggleMute}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-16 sm:w-20 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
          </div>

          <select
            value={playbackSpeed}
            onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            className="bg-slate-900 text-slate-300 border border-slate-700 rounded-lg px-2 py-0.5 text-xs font-mono focus:outline-none hidden sm:inline"
          >
            <option value="0.5">0.5x</option>
            <option value="0.75">0.75x</option>
            <option value="1">1.0x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
            <option value="2">2.0x</option>
          </select>

          {!isAudio && (
            <button
              onClick={onToggleFullscreen}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg transition-colors"
              title="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
