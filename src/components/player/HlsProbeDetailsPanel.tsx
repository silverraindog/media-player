import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Layers, RefreshCw, Info, X } from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';

export interface HlsProbeDetailsPanelProps {
  probeLoading: boolean;
  probeError: string | null;
  probeData: StreamProbeData | null;
  formatTime: (secs: number) => string;
  onClose: () => void;
}

export const HlsProbeDetailsPanel: React.FC<HlsProbeDetailsPanelProps> = ({
  probeLoading,
  probeError,
  probeData,
  formatTime,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -12, scale: prefersReducedMotion ? 1 : 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8, scale: prefersReducedMotion ? 1 : 0.97 }}
      transition={{ duration: prefersReducedMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="absolute top-14 right-4 z-40 w-96 max-w-[90vw] bg-slate-900/95 border border-slate-700 rounded-xl p-4 shadow-2xl backdrop-blur-md text-xs space-y-3"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2 font-semibold text-white">
          <Layers className="w-4 h-4 text-indigo-400" />
          <span>FFmpeg Stream Detection</span>
        </div>
        <motion.button
          type="button"
          whileHover={prefersReducedMotion ? undefined : { scale: 1.12, rotate: 90 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          onClick={onClose}
          className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition-colors cursor-pointer"
          title="Close stream specs"
        >
          <X className="w-3.5 h-3.5" />
        </motion.button>
      </div>

      {probeLoading ? (
        <div className="flex items-center gap-2 py-4 text-slate-400 justify-center">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
          <span>Analyzing streams with ffprobe...</span>
        </div>
      ) : probeError ? (
        <div className="p-2 bg-rose-950/60 border border-rose-800 rounded text-rose-300">
          {probeError}
        </div>
      ) : probeData ? (
        <div className="space-y-2.5">
          <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 space-y-1">
            <div className="text-slate-400 font-mono text-[11px] uppercase tracking-wider">
              Container Format
            </div>
            <div className="font-medium text-slate-200">
              {probeData.format.format_name}
              {probeData.format.duration ? ` (${formatTime(probeData.format.duration)})` : ''}
            </div>
          </div>

          {probeData.video && (
            <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 space-y-1">
              <div className="text-slate-400 font-mono text-[11px] uppercase tracking-wider flex items-center justify-between">
                <span>Video Stream</span>
                <span
                  className={probeData.needsVideoTranscode ? 'text-amber-400' : 'text-emerald-400'}
                >
                  {probeData.needsVideoTranscode ? 'Transcoded to H.264' : 'Direct Copy'}
                </span>
              </div>
              <div className="text-slate-200">
                <span className="font-semibold">{probeData.video.codec_name.toUpperCase()}</span>
                {` • ${probeData.video.width}x${probeData.video.height} @ ${probeData.video.fps || 24}fps`}
                {probeData.video.pix_fmt ? ` (${probeData.video.pix_fmt})` : ''}
              </div>
            </div>
          )}

          {probeData.audio && (
            <div className="bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80 space-y-1">
              <div className="text-slate-400 font-mono text-[11px] uppercase tracking-wider flex items-center justify-between">
                <span>Audio Stream</span>
                <span
                  className={probeData.needsAudioTranscode ? 'text-amber-400' : 'text-emerald-400'}
                >
                  {probeData.needsAudioTranscode ? 'Transcoded to AAC' : 'Direct Copy'}
                </span>
              </div>
              <div className="text-slate-200">
                <span className="font-semibold">{probeData.audio.codec_name.toUpperCase()}</span>
                {` • ${probeData.audio.channels || 2} Channels (${probeData.audio.sample_rate || 48000} Hz)`}
              </div>
            </div>
          )}

          {probeData.reasons.length > 0 && (
            <div className="bg-amber-950/30 border border-amber-800/50 p-2 rounded text-[11px] text-amber-300/90 space-y-0.5">
              <div className="font-semibold text-amber-200 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" /> Transcoding Strategy:
              </div>
              {probeData.reasons.map((r, i) => (
                <div key={i} className="list-disc pl-2">
                  • {r}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </motion.div>
  );
};
