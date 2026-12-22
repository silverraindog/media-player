import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Cpu, Layers, Film, Music, ChevronDown, X } from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';

export interface HlsTopBarProps {
  showControls: boolean;
  isAudio: boolean;
  title: string;
  filePath?: string;
  currentEpisodeTitle?: string;
  currentTrackTitle?: string;
  probeData: StreamProbeData | null;
  showProbeDetails: boolean;
  onToggleProbeDetails: () => void;
  hwAccel: boolean;
  onToggleHwAccel: () => void;
  activeCodec: string;
  onChangeCodec: (codec: string) => void;
  activeAudioTrack: number;
  onChangeAudioTrack: (idx: number) => void;
  activeSubtitleTrack: number;
  onChangeSubtitleTrack: (idx: number) => void;
  subtitleOffset: number;
  onAdjustSubtitleOffset: (delta: number) => void;
  activePreset: string;
  onChangePreset: (preset: string) => void;
  onClose?: () => void;
}

export const HlsTopBar: React.FC<HlsTopBarProps> = ({
  showControls,
  isAudio,
  title,
  filePath,
  currentEpisodeTitle,
  currentTrackTitle,
  probeData,
  showProbeDetails,
  onToggleProbeDetails,
  hwAccel,
  onToggleHwAccel,
  activeCodec,
  onChangeCodec,
  activeAudioTrack,
  onChangeAudioTrack,
  activeSubtitleTrack,
  onChangeSubtitleTrack,
  subtitleOffset,
  onAdjustSubtitleOffset,
  activePreset,
  onChangePreset,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={false}
      animate={{
        opacity: showControls ? 1 : 0,
        y: prefersReducedMotion ? 0 : showControls ? 0 : -16,
      }}
      transition={{ duration: prefersReducedMotion ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
      style={{ pointerEvents: showControls ? 'auto' : 'none' }}
      className="absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 py-3 bg-gradient-to-b from-slate-950/90 via-slate-950/60 to-transparent"
    >
      <div className="flex items-center gap-2 overflow-hidden max-w-[65%]">
        <div className="p-1.5 rounded-lg bg-indigo-600/30 text-indigo-400 border border-indigo-500/30 shrink-0">
          {isAudio ? <Music className="w-4 h-4" /> : <Film className="w-4 h-4" />}
        </div>
        <div className="truncate">
          <h3 className="text-sm font-semibold text-white truncate flex items-center gap-2">
            {title}
            {currentEpisodeTitle && (
              <span className="text-xs px-2 py-0.5 rounded bg-indigo-900/60 text-indigo-300 font-medium">
                {currentEpisodeTitle}
              </span>
            )}
            {currentTrackTitle && (
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-900/60 text-emerald-300 font-medium">
                {currentTrackTitle}
              </span>
            )}
          </h3>
          <div className="text-[11px] text-slate-400 truncate font-mono">
            {filePath || 'FFmpeg Stream'}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-all ${
            probeData?.needsTranscoding
              ? 'bg-amber-950/85 text-amber-300 border-amber-500/50 shadow'
              : 'bg-emerald-950/85 text-emerald-300 border-emerald-500/50 shadow'
          }`}
          title={
            probeData?.needsTranscoding
              ? probeData.reasons.join(', ') || 'Transcoded to H.264 / AAC'
              : 'Direct Stream Copy'
          }
        >
          <span
            className={`w-2 h-2 rounded-full ${
              probeData?.needsTranscoding ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
            }`}
          />
          <span className="hidden md:inline">
            {probeData?.needsTranscoding ? 'Transcoded' : 'Direct Stream'}
          </span>
          {probeData?.video && (
            <span className="text-[10px] font-mono opacity-90 border-l border-current/30 pl-1.5">
              {probeData.video.codec_name.toUpperCase()} • {probeData.video.width}x
              {probeData.video.height}
            </span>
          )}
        </div>

        <motion.button
          type="button"
          whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -1 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
          onClick={onToggleProbeDetails}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
            showProbeDetails
              ? 'bg-indigo-600 text-white border-indigo-500 shadow shadow-indigo-500/30'
              : 'bg-slate-900/80 hover:bg-slate-800 text-indigo-300 border-indigo-500/30 hover:border-indigo-400/60'
          }`}
          title="Inspect FFprobe detected codecs and transcode stream specs"
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Stream Specs</span>
          <ChevronDown
            className={`w-3 h-3 transition-transform duration-200 ${showProbeDetails ? 'rotate-180' : ''}`}
          />
        </motion.button>

        <motion.button
          type="button"
          whileHover={prefersReducedMotion ? undefined : { scale: 1.04, y: -1 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
          onClick={onToggleHwAccel}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer ${
            hwAccel
              ? 'bg-cyan-600/30 hover:bg-cyan-600/40 text-cyan-300 border-cyan-500/50'
              : 'bg-slate-900/80 text-slate-400 border-slate-700 hover:text-slate-200 hover:border-slate-500'
          }`}
          title="Toggle Hardware Accelerated Transcoding"
        >
          <Cpu className={`w-3.5 h-3.5 ${hwAccel ? 'animate-pulse' : ''}`} />
          <span className="hidden md:inline">GPU Accel: {hwAccel ? 'ON' : 'OFF'}</span>
        </motion.button>

        <select
          value={activeCodec}
          onChange={(e) => onChangeCodec(e.target.value)}
          className="bg-slate-900/90 text-cyan-300 border border-cyan-500/40 hover:border-cyan-400/70 rounded-lg px-2.5 py-1 text-xs font-medium focus:outline-none focus:border-cyan-500 transition-colors cursor-pointer"
          title="Select Hardware Acceleration Encoder (H.264, HEVC, AV1)"
        >
          <option value="h264">Encoder: H.264</option>
          <option value="hevc">Encoder: HEVC</option>
          <option value="av1">Encoder: AV1</option>
        </select>

        {probeData?.audioStreams && probeData.audioStreams.length > 0 && (
          <div className="relative">
            <select
              value={activeAudioTrack}
              onChange={(e) => onChangeAudioTrack(parseInt(e.target.value, 10))}
              className="bg-slate-900/90 text-slate-200 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2.5 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
              title="Select Audio Track / Language Channel"
            >
              {probeData.audioStreams.map((a, idx) => {
                const lang = a.tags?.language ? `[${a.tags.language.toUpperCase()}]` : '';
                const trackTitle = a.tags?.title || `Track ${idx + 1}`;
                const codec = a.codec_name ? a.codec_name.toUpperCase() : 'AUDIO';
                const channels = a.channels ? `${a.channels}ch` : '';
                return (
                  <option key={idx} value={idx}>
                    Audio {idx + 1}: {lang} {trackTitle} ({codec} {channels})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {probeData?.subtitleStreams && probeData.subtitleStreams.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={activeSubtitleTrack}
              onChange={(e) => onChangeSubtitleTrack(parseInt(e.target.value, 10))}
              className="bg-slate-900/90 text-slate-200 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2.5 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
              title="Select Subtitle Track"
            >
              <option value="-1">Subtitles: Off</option>
              {probeData.subtitleStreams.map((s, idx) => {
                const lang = s.tags?.language ? `[${s.tags.language.toUpperCase()}]` : '';
                const trackTitle = s.tags?.title || `Track ${idx + 1}`;
                return (
                  <option key={idx} value={idx}>
                    {lang} {trackTitle} ({s.codec_name.toUpperCase()})
                  </option>
                );
              })}
            </select>
            <div className="flex items-center gap-1 bg-slate-900/90 rounded-lg border border-slate-700">
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                onClick={() => onAdjustSubtitleOffset(-100)}
                className="px-2 py-1 hover:bg-slate-800 rounded-l-lg text-xs transition-colors cursor-pointer"
                title="Subtitle Delay -100ms"
              >
                -
              </motion.button>
              <span className="text-[10px] font-mono w-16 text-center">
                {subtitleOffset > 0 ? '+' : ''}
                {subtitleOffset}ms
              </span>
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                onClick={() => onAdjustSubtitleOffset(100)}
                className="px-2 py-1 hover:bg-slate-800 rounded-r-lg text-xs transition-colors cursor-pointer"
                title="Subtitle Delay +100ms"
              >
                +
              </motion.button>
            </div>
          </div>
        )}

        <div className="relative">
          <select
            value={activePreset}
            onChange={(e) => onChangePreset(e.target.value)}
            className="bg-slate-900/90 text-slate-200 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2.5 py-1 text-xs font-medium focus:outline-none focus:border-indigo-500 transition-colors cursor-pointer"
            title="Select Streaming Resolution"
          >
            <option value="">Auto (Direct/H.264)</option>
            <option value="1080p-HighBitrate">1080p (High Bitrate)</option>
            <option value="720p-LowBandwidth">720p (Low Bandwidth)</option>
            <option value="480p-Mobile">480p (Mobile Fast)</option>
          </select>
        </div>

        {onClose && (
          <motion.button
            type="button"
            whileHover={prefersReducedMotion ? undefined : { scale: 1.1, rotate: 90 }}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            title="Close player"
          >
            <X className="w-4 h-4" />
          </motion.button>
        )}
      </div>
    </motion.div>
  );
};
