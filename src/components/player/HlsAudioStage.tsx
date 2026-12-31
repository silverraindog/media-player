import React from 'react';
import { buildLocalPosterDataUri } from '../../utils/artworkFallback';
import { LiveAudioVisualizer } from './LiveAudioVisualizer';

interface HlsAudioStageProps {
  title: string;
  posterUrl?: string;
  currentTrackTitle?: string;
  isPlaying: boolean;
  mediaElement?: HTMLMediaElement | null;
}

export const HlsAudioStage: React.FC<HlsAudioStageProps> = ({
  title,
  posterUrl,
  currentTrackTitle,
  isPlaying,
  mediaElement = null,
}) => (
  <div className="flex flex-col items-center justify-center p-8 w-full max-w-md text-center z-10">
    <div className="relative w-48 h-48 sm:w-60 sm:h-60 rounded-2xl overflow-hidden shadow-2xl border border-slate-800 bg-slate-900 mb-6 group">
      <img
        src={posterUrl || buildLocalPosterDataUri(title, 'album')}
        alt={title}
        className="w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-transparent to-transparent opacity-85" />
      <div className="absolute bottom-3 inset-x-3 flex items-center justify-center">
        <LiveAudioVisualizer
          mediaElement={mediaElement}
          isPlaying={isPlaying}
          barCount={18}
          width={196}
          height={44}
          className="w-full h-11"
        />
      </div>
    </div>
    <h3 className="text-xl font-bold text-white truncate max-w-full">
      {currentTrackTitle || title}
    </h3>
    <p className="text-xs text-indigo-400 mt-1 flex items-center gap-1">
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
      FFmpeg HLS Transcode Stream
    </p>
  </div>
);
