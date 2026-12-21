import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { TranscodeStatusInfo } from '../../services/TranscodeService';

export interface MediaPlayerOverlaysProps {
  isProbing: boolean;
  transcodeStatus: TranscodeStatusInfo;
  onCancelTranscode: () => void;
  autoReloadNotice: string | null;
  autoReloadCount: number;
  isBufferingCache: boolean;
  bufferSecondsRemaining: number;
}

export const MediaPlayerOverlays: React.FC<MediaPlayerOverlaysProps> = ({
  isProbing,
  transcodeStatus,
  onCancelTranscode,
  autoReloadNotice,
  autoReloadCount,
  isBufferingCache,
  bufferSecondsRemaining,
}) => (
  <>
    {(transcodeStatus.state === 'transcoding' || isProbing) && (
      <div className="absolute inset-0 z-30 bg-slate-950/90 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl flex flex-col items-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center animate-pulse">
            <RefreshCw className="w-6 h-6 animate-spin" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              {isProbing ? 'Probing Media Codecs (H.265 / HEVC / MKV)...' : 'Transcoding to H.264 / AAC'}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              {transcodeStatus.message || 'Converting unsupported file format on the fly via FFmpeg'}
            </p>
          </div>

          <div className="w-full space-y-2">
            <div className="flex justify-between text-xs font-mono text-slate-400">
              <span>Transcoding Progress</span>
              <span className="text-indigo-400 font-semibold">{transcodeStatus.progressPercent}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${transcodeStatus.progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              onClick={onCancelTranscode}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-medium transition-colors cursor-pointer"
            >
              Cancel & Use Direct Play
            </button>
          </div>
        </div>
      </div>
    )}

    {autoReloadNotice && (
      <div className="absolute top-4 inset-x-4 z-30 bg-indigo-950/90 border border-indigo-500/60 text-indigo-200 px-4 py-3 rounded-xl flex items-center justify-between backdrop-blur-md shadow-xl animate-pulse">
        <div className="flex items-center gap-3 text-xs font-medium">
          <RefreshCw className="w-4 h-4 text-indigo-400 animate-spin shrink-0" />
          <div>
            <p className="font-bold text-indigo-100">Auto-Reload Active</p>
            <p className="text-[11px] text-indigo-300 mt-0.5">{autoReloadNotice}</p>
          </div>
        </div>
        <span className="text-[10px] px-2.5 py-1 rounded-full bg-indigo-900 border border-indigo-700 text-indigo-200 font-mono font-bold">
          Reload #{autoReloadCount}
        </span>
      </div>
    )}

    {isBufferingCache && (
      <div className="absolute top-4 inset-x-4 z-20 bg-amber-950/90 border border-amber-500/50 text-amber-200 px-4 py-3 rounded-xl flex items-center gap-3 backdrop-blur-md shadow-lg animate-pulse">
        <RefreshCw className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
        <div className="flex-1 text-xs">
          <p className="font-bold">Pre-loading Buffer & Waiting for Transcoder Cache...</p>
          <p className="text-amber-300 mt-0.5">
            Buffer dropped below 5s threshold ({bufferSecondsRemaining.toFixed(1)}s remaining). Automatically paused to let transcoder fill cache. Resuming shortly...
          </p>
        </div>
      </div>
    )}
  </>
);
