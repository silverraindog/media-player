import React, { useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Captions, RotateCcw, Upload, Trash2, X } from 'lucide-react';
import type { StreamProbeData } from '../HLSPlayer';
import {
  MAX_SUBTITLE_OFFSET_MS,
  MIN_SUBTITLE_OFFSET_MS,
  SUBTITLE_OFFSET_STEP_MS,
  clampSubtitleOffsetMs,
  formatSubtitleOffsetSeconds,
} from '../../utils/subtitleSyncHelpers';

export interface LocalSubtitleTrack {
  id: string;
  label: string;
  language: string;
  blobUrl: string;
  sourceFormat: 'srt' | 'vtt';
}

interface HlsSubtitleSyncPanelProps {
  isOpen: boolean;
  onClose: () => void;
  probeData: StreamProbeData | null;
  activeSubtitleTrack: number;
  onChangeSubtitleTrack: (trackIdx: number) => void;
  subtitleOffset: number;
  onChangeSubtitleOffset: (nextOffsetMs: number) => void;
  localSubtitles?: LocalSubtitleTrack[];
  onUploadSubtitleFile?: (file: File) => void;
  onRemoveLocalSubtitle?: (id: string) => void;
  subtitleLoadError?: string | null;
}

export const HlsSubtitleSyncPanel: React.FC<HlsSubtitleSyncPanelProps> = ({
  isOpen,
  onClose,
  probeData,
  activeSubtitleTrack,
  onChangeSubtitleTrack,
  subtitleOffset,
  onChangeSubtitleOffset,
  localSubtitles = [],
  onUploadSubtitleFile,
  onRemoveLocalSubtitle,
  subtitleLoadError,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streams = probeData?.subtitleStreams || [];
  const clampedOffset = clampSubtitleOffsetMs(subtitleOffset);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="hls-subtitle-sync-panel"
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 18, scale: prefersReducedMotion ? 1 : 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 14, scale: prefersReducedMotion ? 1 : 0.95 }}
          transition={
            prefersReducedMotion
              ? { duration: 0.12 }
              : { type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }
          }
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute right-4 bottom-20 z-50 bg-slate-950/95 backdrop-blur-2xl border border-indigo-500/40 rounded-2xl shadow-2xl shadow-indigo-950/60 p-4 w-80 text-slate-100 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <div className="flex items-center gap-2">
              <Captions className="w-4 h-4 text-indigo-400" />
              <h4 className="font-bold text-sm">Subtitles & Timing Sync</h4>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-600 transition-colors cursor-pointer"
              title="Close Subtitle Sync"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Subtitle Track
            </label>
            <select
              value={activeSubtitleTrack}
              onChange={(e) => onChangeSubtitleTrack(parseInt(e.target.value, 10))}
              className="w-full bg-slate-900 text-slate-200 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              <option value="-1">Subtitles: Off</option>
              {streams.map((s, idx) => {
                const lang = s.tags?.language ? `[${s.tags.language.toUpperCase()}]` : '';
                const trackTitle = s.tags?.title || `Track ${idx + 1}`;
                return (
                  <option key={`emb-${idx}`} value={idx}>
                    {lang} {trackTitle} ({s.codec_name.toUpperCase()})
                  </option>
                );
              })}
              {localSubtitles.map((sub, idx) => (
                <option key={sub.id} value={streams.length + idx}>
                  [{sub.language.toUpperCase()}] {sub.label} ({sub.sourceFormat.toUpperCase()} Local)
                </option>
              ))}
            </select>
            {streams.length === 0 && localSubtitles.length === 0 && (
              <p className="text-[11px] text-slate-500">
                No embedded subtitle streams detected; load a local .SRT or .VTT file below.
              </p>
            )}
          </div>

          {onUploadSubtitleFile && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".srt,.vtt,text/vtt,application/x-subrip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadSubtitleFile(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Load Local .SRT / .VTT</span>
              </button>
              {subtitleLoadError && (
                <p className="text-[11px] text-rose-400">{subtitleLoadError}</p>
              )}
              {localSubtitles.length > 0 && (
                <div className="space-y-1 max-h-24 overflow-y-auto pr-1">
                  {localSubtitles.map((sub, idx) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onChangeSubtitleTrack(streams.length + idx)}
                        className="truncate text-left text-slate-200 hover:text-indigo-300 cursor-pointer flex-1"
                        title={`Activate ${sub.label}`}
                      >
                        [{sub.language.toUpperCase()}] {sub.label}.{sub.sourceFormat}
                      </button>
                      {onRemoveLocalSubtitle && (
                        <button
                          type="button"
                          onClick={() => onRemoveLocalSubtitle(sub.id)}
                          className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                          title="Remove subtitle track"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Timing Offset</span>
              <span className="font-mono tabular-nums text-indigo-300 font-semibold">
                {formatSubtitleOffsetSeconds(clampedOffset)} ({clampedOffset > 0 ? `+${clampedOffset}` : clampedOffset}ms)
              </span>
            </div>

            <input
              type="range"
              min={MIN_SUBTITLE_OFFSET_MS}
              max={MAX_SUBTITLE_OFFSET_MS}
              step={SUBTITLE_OFFSET_STEP_MS}
              value={clampedOffset}
              onChange={(e) => onChangeSubtitleOffset(clampSubtitleOffsetMs(Number(e.target.value)))}
              aria-label="Subtitle timing offset in seconds"
              className="w-full accent-indigo-500 hover:accent-indigo-400 cursor-pointer"
            />

            <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500">
              <span>-10.0s (Earlier)</span>
              <span>0.0s</span>
              <span>+10.0s (Later)</span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => onChangeSubtitleOffset(clampSubtitleOffsetMs(clampedOffset - SUBTITLE_OFFSET_STEP_MS))}
                className="flex-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono tabular-nums text-slate-200 cursor-pointer whitespace-nowrap"
              >
                -0.25s
              </button>
              <button
                type="button"
                onClick={() => onChangeSubtitleOffset(0)}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-medium text-slate-200 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset 0s</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSubtitleOffset(clampSubtitleOffsetMs(clampedOffset + SUBTITLE_OFFSET_STEP_MS))}
                className="flex-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono tabular-nums text-slate-200 cursor-pointer whitespace-nowrap"
              >
                +0.25s
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
