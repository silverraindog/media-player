import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  RotateCcw,
  RotateCw,
  FastForward,
  FileText,
  SlidersHorizontal,
  Bookmark,
  Sparkles,
  Activity,
  PictureInPicture2,
  Captions,
} from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';
import { formatSubtitleOffsetSeconds } from '../../utils/subtitleSyncHelpers';
import {
  SKIP_INTERVAL_OPTIONS,
  computeSeekTarget,
  type SkipIntervalSeconds,
} from '../../utils/playbackSkipHelpers';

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
  onToggleEqualizer?: () => void;
  showEqualizer?: boolean;
  onToggleSubtitleSync?: () => void;
  showSubtitleSync?: boolean;
  subtitleOffset?: number;
  onOpenChapters?: () => void;
  onOpenHdrInspector?: () => void;
  onToggleTranscodeQueue?: () => void;
  showTranscodeQueue?: boolean;
  onTogglePiP?: () => void;
  isPipSupported?: boolean;
  isPipActive?: boolean;
  abLoopSlot?: React.ReactNode;
  skipIntervalSeconds?: SkipIntervalSeconds;
  onChangeSkipInterval?: (seconds: SkipIntervalSeconds) => void;
  onSkipIntro?: () => void;
  onToggleLyricsDrawer?: () => void;
  showLyricsDrawer?: boolean;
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
  onToggleEqualizer,
  showEqualizer,
  onToggleSubtitleSync,
  showSubtitleSync,
  subtitleOffset = 0,
  onOpenChapters,
  onOpenHdrInspector,
  onToggleTranscodeQueue,
  showTranscodeQueue,
  onTogglePiP,
  isPipSupported,
  isPipActive,
  abLoopSlot,
  skipIntervalSeconds = 10,
  onChangeSkipInterval,
  onSkipIntro,
  onToggleLyricsDrawer,
  showLyricsDrawer = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={false}
      animate={{
        opacity: showControls ? 1 : 0,
        y: prefersReducedMotion ? 0 : showControls ? 0 : 18,
      }}
      transition={{ duration: prefersReducedMotion ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
      style={{ pointerEvents: showControls ? 'auto' : 'none' }}
      className="absolute bottom-0 inset-x-0 z-30 bg-gradient-to-t from-slate-950/95 via-slate-950/85 to-transparent px-4 py-3 flex flex-col gap-2"
    >
      {probeData?.chapters && probeData.chapters.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
          {probeData.chapters.map((c) => (
            <motion.button
              key={c.id}
              type="button"
              whileHover={prefersReducedMotion ? undefined : { y: -1, scale: 1.03 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              transition={{ duration: 0.14 }}
              onClick={() => onSeek(c.start_time)}
              className="px-2 py-1 rounded bg-slate-800/90 hover:bg-indigo-600 text-[10px] text-slate-300 hover:text-white truncate whitespace-nowrap min-w-max border border-slate-700/60 hover:border-indigo-400/50 transition-colors"
              title={c.tags?.title || `Chapter ${c.id}`}
            >
              {c.tags?.title || `Chapter ${c.id}`}
            </motion.button>
          ))}
        </div>
      )}

      <div className="relative w-full group/scrub py-1.5 cursor-pointer">
        <div className="relative w-full h-1.5 group-hover/scrub:h-2.5 bg-slate-800 rounded-full overflow-hidden transition-all duration-150">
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
          <motion.button
            type="button"
            whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 450, damping: 24 }}
            onClick={onTogglePlay}
            className="p-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shadow-lg shadow-indigo-600/30 hover:shadow-indigo-500/50 cursor-pointer"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </motion.button>

          <div className="hidden sm:flex items-center gap-1">
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={() => onSeek(computeSeekTarget(currentTime, -skipIntervalSeconds, duration))}
              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title={`Rewind ${skipIntervalSeconds} seconds`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>-{skipIntervalSeconds}s</span>
            </motion.button>
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.08 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={() => onSeek(computeSeekTarget(currentTime, skipIntervalSeconds, duration))}
              className="inline-flex items-center gap-1 px-1.5 py-1 text-[11px] font-mono tabular-nums text-slate-300 hover:text-white hover:bg-slate-800/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              title={`Forward ${skipIntervalSeconds} seconds`}
            >
              <span>+{skipIntervalSeconds}s</span>
              <RotateCw className="w-3.5 h-3.5" />
            </motion.button>
            {onChangeSkipInterval && (
              <select
                value={skipIntervalSeconds}
                onChange={(e) => onChangeSkipInterval(Number(e.target.value) as SkipIntervalSeconds)}
                aria-label="Custom skip interval seconds"
                className="bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800 rounded px-1 py-0.5 text-[10px] font-mono cursor-pointer focus:outline-none"
                title="Custom skip interval"
              >
                {SKIP_INTERVAL_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    ±{sec}s
                  </option>
                ))}
              </select>
            )}
            {!isAudio && onSkipIntro && (
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.05 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                onClick={onSkipIntro}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 border border-indigo-500/40 text-indigo-200 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Skip Intro (+85s)"
              >
                <FastForward className="w-3 h-3" />
                <span>Skip Intro</span>
              </motion.button>
            )}
          </div>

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
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.12 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              onClick={onToggleMute}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded-lg transition-colors cursor-pointer"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </motion.button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-16 sm:w-20 h-1 group-hover/vol:h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-500 transition-all duration-150"
            />
          </div>

          {!isAudio && abLoopSlot}

          {onOpenChapters && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={onOpenChapters}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors cursor-pointer"
              title="Chapters & Bookmarks"
            >
              <Bookmark className="w-4 h-4" />
            </motion.button>
          )}

          {isAudio && onToggleLyricsDrawer && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              onClick={onToggleLyricsDrawer}
              className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                showLyricsDrawer
                  ? 'bg-emerald-600/85 text-white shadow-md shadow-emerald-500/30'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
              }`}
              title="Lyrics Drawer (LRC & Plain Lyrics)"
            >
              <FileText className="w-4 h-4" />
              <span className="hidden md:inline">Lyrics</span>
            </motion.button>
          )}

          {!isAudio && onToggleSubtitleSync && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.06 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              onClick={onToggleSubtitleSync}
              className={`inline-flex items-center gap-1 px-1.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                showSubtitleSync || subtitleOffset !== 0
                  ? 'bg-indigo-600/80 text-white shadow-md shadow-indigo-500/30'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
              title="Subtitles & Timing Sync Slider"
            >
              <Captions className="w-4 h-4" />
              {subtitleOffset !== 0 && (
                <span className="text-[10px] font-mono tabular-nums leading-none">
                  {formatSubtitleOffsetSeconds(subtitleOffset)}
                </span>
              )}
            </motion.button>
          )}

          {!isAudio && onOpenHdrInspector && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={onOpenHdrInspector}
              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800/70 transition-colors cursor-pointer"
              title="HDR & Color Inspector"
            >
              <Sparkles className="w-4 h-4" />
            </motion.button>
          )}

          {onToggleTranscodeQueue && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={onToggleTranscodeQueue}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                showTranscodeQueue
                  ? 'bg-cyan-600 text-white shadow-md shadow-cyan-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
              title="Transcode Queue & FFmpeg Status"
            >
              <Activity className="w-4 h-4" />
            </motion.button>
          )}

          <motion.button
            type="button"
            whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            onClick={onToggleEqualizer}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showEqualizer
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/40'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
            }`}
            title="Web Audio Equalizer & Boost"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </motion.button>

          {!isAudio && isPipSupported && onTogglePiP && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
              onClick={onTogglePiP}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isPipActive
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-500/40'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
              }`}
              title={isPipActive ? 'Exit Picture-in-Picture' : 'Picture-in-Picture'}
            >
              <PictureInPicture2 className="w-4 h-4" />
            </motion.button>
          )}

          <select
            value={playbackSpeed}
            onChange={(e) => onSpeedChange(parseFloat(e.target.value))}
            className="bg-slate-900 text-slate-300 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2 py-0.5 text-xs font-mono focus:outline-none transition-colors hidden sm:inline cursor-pointer"
          >
            <option value="0.5">0.5x</option>
            <option value="0.75">0.75x</option>
            <option value="1">1.0x</option>
            <option value="1.25">1.25x</option>
            <option value="1.5">1.5x</option>
            <option value="2">2.0x</option>
          </select>

          {!isAudio && (
            <motion.button
              type="button"
              whileHover={prefersReducedMotion ? undefined : { scale: 1.12 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
              onClick={onToggleFullscreen}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/70 rounded-lg transition-colors cursor-pointer"
              title="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </motion.button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
