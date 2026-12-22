import React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';

interface HdrInspectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaTitle: string;
  probeData: StreamProbeData | null;
}

const inferBitDepth = (pixFmt?: string, bitsPerRawSample?: number): string => {
  if (bitsPerRawSample && Number.isFinite(bitsPerRawSample)) return `${bitsPerRawSample}-bit`;
  if (!pixFmt) return 'Not reported';
  const lower = pixFmt.toLowerCase();
  if (lower.includes('12le') || lower.includes('12be')) return '12-bit';
  if (lower.includes('10le') || lower.includes('10be') || lower.includes('p010')) return '10-bit';
  if (lower.includes('yuv420p') || lower.includes('yuv422p') || lower.includes('yuv444p')) return '8-bit';
  return 'Not reported';
};

export const HdrInspectorModal: React.FC<HdrInspectorModalProps> = ({
  isOpen,
  onClose,
  mediaTitle,
  probeData,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const video = probeData?.video;
  const rows = [
    {
      label: 'HDR Format',
      value: video?.hdr_format || (video ? 'SDR / Not signaled' : 'Not probed'),
      accent: video?.hdr_format ? 'text-amber-300' : 'text-slate-300',
    },
    {
      label: 'Dolby Vision Profile',
      value: video?.dolby_vision_profile || 'None reported',
      accent: video?.dolby_vision_profile ? 'text-violet-300' : 'text-slate-400',
    },
    {
      label: 'Transfer Function',
      value: video?.color_transfer || 'Not reported',
      accent: video?.color_transfer ? 'text-emerald-300' : 'text-slate-400',
    },
    {
      label: 'Color Primaries',
      value: video?.color_primaries || 'Not reported',
      accent: video?.color_primaries ? 'text-indigo-300' : 'text-slate-400',
    },
    {
      label: 'Color Space',
      value: video?.color_space || 'Not reported',
      accent: video?.color_space ? 'text-cyan-300' : 'text-slate-400',
    },
    {
      label: 'Color Range',
      value: video?.color_range || 'Not reported',
      accent: 'text-slate-200',
    },
    {
      label: 'Pixel Format / Bit Depth',
      value: video?.pix_fmt
        ? `${video.pix_fmt} (${inferBitDepth(video.pix_fmt, video.bits_per_raw_sample)})`
        : 'Not reported',
      accent: 'text-slate-200',
    },
    {
      label: 'Video Codec & Profile',
      value: video
        ? `${video.codec_name.toUpperCase()}${video.profile ? ` • ${video.profile}` : ''}`
        : 'Not probed',
      accent: 'text-white',
    },
    {
      label: 'Resolution / Frame Rate',
      value: video ? `${video.width}×${video.height} @ ${video.fps || 0} fps` : 'Not probed',
      accent: 'text-white',
    },
    {
      label: 'Video Bitrate',
      value: video?.bit_rate ? `${(video.bit_rate / 1_000_000).toFixed(2)} Mbps` : 'Not reported',
      accent: 'text-emerald-300',
    },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="hdr-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <motion.div
            key="hdr-dialog"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.94, y: prefersReducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.95, y: prefersReducedMotion ? 0 : 10 }}
            transition={{ duration: prefersReducedMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5"
          >
            <div className="flex justify-between items-start gap-3">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>HDR &amp; Color Pipeline Inspector</span>
                </h3>
                <p className="text-slate-400 text-xs mt-0.5 truncate max-w-xs">
                  {mediaTitle} — live ffprobe stream data
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 transition-colors cursor-pointer"
                title="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!video && (
              <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-amber-200 text-xs">
                No ffprobe video metadata available for this stream yet. Values appear once probing completes on a local or mounted media file.
              </div>
            )}

            <div className="space-y-2 font-mono text-xs max-h-80 overflow-y-auto pr-1">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="p-2.5 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-3"
                >
                  <span className="text-slate-400">{row.label}</span>
                  <span className={`font-semibold text-right ${row.accent}`}>{row.value}</span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-xl transition-colors cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
