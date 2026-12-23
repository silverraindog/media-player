import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SlidersHorizontal, Bookmark, PictureInPicture2, Activity } from 'lucide-react';
import { WebAudioEqualizerPanel } from './WebAudioEqualizerPanel';
import { ChapterMarkersModal } from './ChapterMarkersModal';
import { TranscodeQueuePanel } from './TranscodeQueuePanel';

interface DirectStreamPlayerStageProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  src: string;
  poster?: string;
  mediaId: string;
  mediaTitle: string;
  fallbackPlaybackUrl: string | null;
  directCurrentTime: number;
  onDirectTimeUpdate: (seconds: number) => void;
  onPlay: () => void;
  onPause: () => void;
  showEqualizer: boolean;
  onToggleEqualizer: () => void;
  onCloseEqualizer: () => void;
  showTranscodeQueue: boolean;
  onToggleTranscodeQueue: () => void;
  onCloseTranscodeQueue: () => void;
  showChaptersModal: boolean;
  onOpenChaptersModal: () => void;
  onCloseChaptersModal: () => void;
  isPipSupported: boolean;
  onSwitchToHls: () => void;
  onEnded?: () => void;
}

export const DirectStreamPlayerStage: React.FC<DirectStreamPlayerStageProps> = ({
  videoRef,
  src,
  poster,
  mediaId,
  mediaTitle,
  fallbackPlaybackUrl,
  directCurrentTime,
  onDirectTimeUpdate,
  onPlay,
  onPause,
  showEqualizer,
  onToggleEqualizer,
  onCloseEqualizer,
  showTranscodeQueue,
  onToggleTranscodeQueue,
  onCloseTranscodeQueue,
  showChaptersModal,
  onOpenChaptersModal,
  onCloseChaptersModal,
  isPipSupported,
  onSwitchToHls,
  onEnded,
}) => (
  <div className="relative w-full h-full flex flex-col items-center justify-center bg-black p-4">
    <div className="w-full max-w-5xl aspect-video bg-black rounded-xl overflow-hidden shadow-2xl relative flex items-center justify-center border border-slate-800">
      <video
        ref={videoRef}
        src={src}
        controls
        autoPlay
        playsInline
        className="w-full h-full object-contain bg-black"
        poster={poster}
        onPlay={onPlay}
        onPause={onPause}
        onEnded={onEnded}
        onTimeUpdate={(e) => onDirectTimeUpdate(e.currentTarget.currentTime)}
      />
    </div>

    <WebAudioEqualizerPanel
      mediaElement={videoRef.current}
      isOpen={showEqualizer}
      onClose={onCloseEqualizer}
    />

    <AnimatePresence>
      {showTranscodeQueue && (
        <motion.div
          key="direct-transcode-queue-drawer"
          initial={{ opacity: 0, y: 16, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="absolute right-4 bottom-20 z-50"
        >
          <TranscodeQueuePanel compact onClose={onCloseTranscodeQueue} />
        </motion.div>
      )}
    </AnimatePresence>

    <ChapterMarkersModal
      isOpen={showChaptersModal}
      onClose={onCloseChaptersModal}
      mediaId={mediaId}
      mediaTitle={mediaTitle}
      currentSeconds={directCurrentTime}
      onSeek={(secs) => {
        if (videoRef.current) {
          videoRef.current.currentTime = secs;
          onDirectTimeUpdate(secs);
        }
      }}
    />

    <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5 text-xs text-slate-400">
      <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>
          Direct Stream (
          {fallbackPlaybackUrl?.startsWith('http')
            ? 'Express Async Stream'
            : fallbackPlaybackUrl
            ? 'Tauri Asset Protocol'
            : 'Express Async Stream'}
          )
        </span>
      </span>
      <span>•</span>
      <motion.button
        type="button"
        whileHover={{ scale: 1.05, y: -1 }}
        whileTap={{ scale: 0.95 }}
        transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        onClick={onToggleEqualizer}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
          showEqualizer
            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/40'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>Equalizer</span>
      </motion.button>
      <motion.button
        type="button"
        whileHover={{ scale: 1.05, y: -1 }}
        whileTap={{ scale: 0.95 }}
        onClick={onOpenChaptersModal}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
      >
        <Bookmark className="w-3.5 h-3.5" />
        <span>Bookmarks</span>
      </motion.button>
      <motion.button
        type="button"
        whileHover={{ scale: 1.05, y: -1 }}
        whileTap={{ scale: 0.95 }}
        onClick={onToggleTranscodeQueue}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
          showTranscodeQueue
            ? 'bg-cyan-600 text-white shadow-md shadow-cyan-500/40'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Activity className="w-3.5 h-3.5" />
        <span>Queue</span>
      </motion.button>
      {isPipSupported && (
        <motion.button
          type="button"
          whileHover={{ scale: 1.05, y: -1 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => {
            const vid = videoRef.current;
            if (!vid) return;
            if (document.pictureInPictureElement) {
              document.exitPictureInPicture().catch(() => {});
            } else {
              vid.requestPictureInPicture().catch(() => {});
            }
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer"
        >
          <PictureInPicture2 className="w-3.5 h-3.5" />
          <span>PiP</span>
        </motion.button>
      )}
      <span>•</span>
      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        onClick={onSwitchToHls}
        className="text-indigo-400 hover:text-indigo-300 font-semibold underline underline-offset-2 transition-colors cursor-pointer"
      >
        Switch to FFmpeg HLS Transcoder
      </motion.button>
    </div>
  </div>
);
