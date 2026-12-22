import React from 'react';
import { FileVideo, HardDrive, Music } from 'lucide-react';
import type { MediaType } from '../../types';

interface MediaCardTechSpecsProps {
  mediaType: MediaType;
}

export const MediaCardTechSpecs: React.FC<MediaCardTechSpecsProps> = ({ mediaType }) => {
  return (
    <div className="overflow-hidden space-y-3 pt-1 pb-1 text-xs text-slate-300">
      <div className="p-3 rounded-xl bg-slate-950/90 border border-indigo-900/40 space-y-2.5 shadow-inner">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-medium flex items-center gap-1">
            <HardDrive className="w-3 h-3 text-indigo-400" /> File Bitrate:
          </span>
          <span className="font-mono text-indigo-300 font-bold bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/40">
            {mediaType === 'album'
              ? '320 kbps (FLAC Lossless)'
              : mediaType === 'series'
              ? '14.2 Mbps (HEVC 10-bit / 5.1ch)'
              : '18.8 Mbps (UHD Remux / Atmos)'}
          </span>
        </div>

        <div>
          <div className="text-slate-400 font-medium mb-1 flex items-center gap-1">
            <Music className="w-3 h-3 text-emerald-400" /> Audio Track Languages:
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700 text-[11px] font-mono flex items-center gap-1">
              <span>🇺🇸</span> English (DTS-HD MA 5.1)
            </span>
            {mediaType === 'series' && (
              <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700 text-[11px] font-mono flex items-center gap-1">
                <span>🇯🇵</span> Japanese (TrueHD Atmos 7.1)
              </span>
            )}
            <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-700 text-[11px] font-mono flex items-center gap-1">
              <span>🇫🇷</span> French (Stereo 2.0)
            </span>
          </div>
        </div>

        <div>
          <div className="text-slate-400 font-medium mb-1 flex items-center gap-1">
            <FileVideo className="w-3 h-3 text-teal-400" /> Full Subtitle List:
          </div>
          <div className="flex flex-wrap gap-1">
            <span className="px-2 py-0.5 rounded bg-teal-950/70 text-teal-300 border border-teal-800/50 text-[11px] font-mono flex items-center gap-1">
              <span>🇺🇸</span> English (.srt - Default)
            </span>
            <span className="px-2 py-0.5 rounded bg-teal-950/70 text-teal-300 border border-teal-800/50 text-[11px] font-mono flex items-center gap-1">
              <span>🇯🇵</span> Japanese (.ass - Signs & Songs)
            </span>
            <span className="px-2 py-0.5 rounded bg-teal-950/70 text-teal-300 border border-teal-800/50 text-[11px] font-mono flex items-center gap-1">
              <span>🇪🇸</span> Spanish (.vtt)
            </span>
            <span className="px-2 py-0.5 rounded bg-teal-950/70 text-teal-300 border border-teal-800/50 text-[11px] font-mono flex items-center gap-1">
              <span>🇩🇪</span> German (.srt)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
