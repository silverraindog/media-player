import React, { useRef, useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { SlidersHorizontal, Bookmark, PictureInPicture2, Activity, Captions, FastForward, RotateCcw, RotateCw } from 'lucide-react';
import { WebAudioEqualizerPanel } from './WebAudioEqualizerPanel';
import { ChapterMarkersModal } from './ChapterMarkersModal';
import { TranscodeQueuePanel } from './TranscodeQueuePanel';
import { HlsSubtitleSyncPanel, type LocalSubtitleTrack } from './HlsSubtitleSyncPanel';
import { PlayerAbLoopControls } from './PlayerAbLoopControls';
import { EMPTY_AB_LOOP, shouldLoopSeek, type AbLoopState } from '../../utils/abLoopAndCapture';
import { useMediaSession } from '../../hooks/useMediaSession';
import { parseSubtitleFileToVtt } from '../../utils/srtToVtt';
import { applySubtitleOffsetToTrack, clampSubtitleOffsetMs } from '../../utils/subtitleSyncHelpers';
import { generateId } from '../../utils/idGenerator';
import {
  buildSubtitleCueCss,
  loadSubtitleAppearance,
  saveSubtitleAppearance,
  type SubtitleAppearanceConfig,
} from '../../utils/subtitleAppearance';
import {
  SKIP_INTERVAL_OPTIONS,
  SKIP_INTRO_SECONDS,
  computeSeekTarget,
  loadSkipIntervalSeconds,
  saveSkipIntervalSeconds,
  type SkipIntervalSeconds,
} from '../../utils/playbackSkipHelpers';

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
  initialSeekSeconds?: number;
  onDurationChange?: (durationSeconds: number) => void;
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
  initialSeekSeconds,
  onDurationChange,
}) => {
  const [showSubtitleSync, setShowSubtitleSync] = useState(false);
  const [localSubtitles, setLocalSubtitles] = useState<LocalSubtitleTrack[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState(-1);
  const [subtitleOffset, setSubtitleOffset] = useState(0);
  const [subtitleLoadError, setSubtitleLoadError] = useState<string | null>(null);
  const [subtitleAppearance, setSubtitleAppearance] = useState<SubtitleAppearanceConfig>(() =>
    loadSubtitleAppearance()
  );
  const [skipIntervalSeconds, setSkipIntervalSeconds] = useState<SkipIntervalSeconds>(() =>
    loadSkipIntervalSeconds()
  );
  const [abLoop, setAbLoop] = useState<AbLoopState>(EMPTY_AB_LOOP);
  const [directDuration, setDirectDuration] = useState(0);
  const [isDirectPlaying, setIsDirectPlaying] = useState(true);
  const hasAppliedSeekRef = useRef(false);
  const subUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    hasAppliedSeekRef.current = false;
    setAbLoop(EMPTY_AB_LOOP);
  }, [src, initialSeekSeconds]);

  useMediaSession({
    enabled: Boolean(src),
    title: mediaTitle,
    artworkUrl: poster,
    isPlaying: isDirectPlaying,
    duration: directDuration,
    currentTime: directCurrentTime,
    playbackRate: videoRef.current?.playbackRate || 1,
    onPlay: () => {
      videoRef.current?.play().catch(() => {});
    },
    onPause: () => {
      videoRef.current?.pause();
    },
    onSeekTo: (secs) => {
      if (videoRef.current) {
        videoRef.current.currentTime = secs;
        onDirectTimeUpdate(secs);
      }
    },
    onSeekBackward: () => {
      if (videoRef.current) {
        const next = Math.max(0, (videoRef.current.currentTime || 0) - 10);
        videoRef.current.currentTime = next;
        onDirectTimeUpdate(next);
      }
    },
    onSeekForward: () => {
      if (videoRef.current) {
        const max = directDuration || videoRef.current.duration || Infinity;
        const next = Math.min(max, (videoRef.current.currentTime || 0) + 10);
        videoRef.current.currentTime = next;
        onDirectTimeUpdate(next);
      }
    },
  });

  useEffect(() => {
    const urls = subUrlsRef.current;
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const tracks = vid.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      if (i === activeSubtitleTrack) {
        tr.mode = 'showing';
        applySubtitleOffsetToTrack(tr, subtitleOffset);
      } else {
        tr.mode = 'disabled';
      }
    }
  }, [activeSubtitleTrack, subtitleOffset, localSubtitles.length, videoRef]);

  const handleUploadSubtitleFile = useCallback(async (file: File) => {
    setSubtitleLoadError(null);
    if (!/\.(srt|vtt)$/i.test(file.name)) {
      setSubtitleLoadError('Unsupported format. Please select a .srt or .vtt file.');
      return;
    }
    try {
      const parsed = parseSubtitleFileToVtt(file.name, await file.text());
      const blobUrl = URL.createObjectURL(new Blob([parsed.vttContent], { type: 'text/vtt;charset=utf-8' }));
      subUrlsRef.current.add(blobUrl);
      setLocalSubtitles((prev) => {
        const next = [
          ...prev,
          { id: generateId('dsub'), label: parsed.label, language: parsed.language, blobUrl, sourceFormat: parsed.sourceFormat },
        ];
        setActiveSubtitleTrack(next.length - 1);
        return next;
      });
    } catch (err) {
      setSubtitleLoadError(err instanceof Error ? err.message : 'Failed to load subtitle file.');
    }
  }, []);

  const handleRemoveLocalSubtitle = useCallback((id: string) => {
    setLocalSubtitles((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) {
        URL.revokeObjectURL(target.blobUrl);
        subUrlsRef.current.delete(target.blobUrl);
      }
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) setActiveSubtitleTrack(-1);
      return next;
    });
  }, []);

  return (
  <div className="sv-direct-subtitle-stage relative w-full h-full flex flex-col items-center justify-center bg-black p-4">
    <style>{buildSubtitleCueCss('sv-direct-subtitle-stage', subtitleAppearance)}</style>
    <div className="w-full max-w-5xl aspect-video bg-black rounded-xl overflow-hidden shadow-2xl relative flex items-center justify-center border border-slate-800">
      <video
        ref={videoRef}
        src={src}
        controls
        autoPlay
        playsInline
        className="w-full h-full object-contain bg-black"
        poster={poster}
        onPlay={() => {
          setIsDirectPlaying(true);
          onPlay();
        }}
        onPause={() => {
          setIsDirectPlaying(false);
          onPause();
        }}
        onEnded={onEnded}
        onLoadedMetadata={(e) => {
          const vid = e.currentTarget;
          if (Number.isFinite(vid.duration) && vid.duration > 0) {
            setDirectDuration(vid.duration);
            if (onDurationChange) onDurationChange(vid.duration);
          }
          if (
            !hasAppliedSeekRef.current &&
            typeof initialSeekSeconds === 'number' &&
            initialSeekSeconds > 0 &&
            Number.isFinite(vid.duration) &&
            initialSeekSeconds < vid.duration
          ) {
            hasAppliedSeekRef.current = true;
            vid.currentTime = initialSeekSeconds;
          }
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          if (shouldLoopSeek(abLoop, t) && abLoop.pointA !== null) {
            e.currentTarget.currentTime = abLoop.pointA;
            onDirectTimeUpdate(abLoop.pointA);
            return;
          }
          onDirectTimeUpdate(t);
        }}
      >
        {localSubtitles.map((sub, idx) => (
          <track
            key={sub.id}
            kind="subtitles"
            label={sub.label}
            srcLang={sub.language}
            src={sub.blobUrl}
            default={idx === activeSubtitleTrack}
          />
        ))}
      </video>
    </div>

    <WebAudioEqualizerPanel
      mediaElement={videoRef.current}
      isOpen={showEqualizer}
      onClose={onCloseEqualizer}
    />

    <HlsSubtitleSyncPanel
      isOpen={showSubtitleSync}
      onClose={() => setShowSubtitleSync(false)}
      probeData={null}
      activeSubtitleTrack={activeSubtitleTrack}
      onChangeSubtitleTrack={setActiveSubtitleTrack}
      subtitleOffset={subtitleOffset}
      onChangeSubtitleOffset={(ms) => setSubtitleOffset(clampSubtitleOffsetMs(ms))}
      localSubtitles={localSubtitles}
      onUploadSubtitleFile={(file) => void handleUploadSubtitleFile(file)}
      onRemoveLocalSubtitle={handleRemoveLocalSubtitle}
      subtitleLoadError={subtitleLoadError}
      subtitleAppearance={subtitleAppearance}
      onChangeSubtitleAppearance={(nextCfg) => {
        setSubtitleAppearance(nextCfg);
        saveSubtitleAppearance(nextCfg);
      }}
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
        onClick={() => {
          onCloseEqualizer();
          onCloseTranscodeQueue();
          setShowSubtitleSync((prev) => !prev);
        }}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
          showSubtitleSync || localSubtitles.length > 0
            ? 'bg-indigo-600/80 text-white'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
      >
        <Captions className="w-3.5 h-3.5" />
        <span>Subtitles</span>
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
      <button
        type="button"
        onClick={() => {
          if (!videoRef.current) return;
          const next = computeSeekTarget(videoRef.current.currentTime || 0, -skipIntervalSeconds, directDuration || videoRef.current.duration);
          videoRef.current.currentTime = next;
          onDirectTimeUpdate(next);
        }}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono tabular-nums bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer whitespace-nowrap"
        title={`Rewind ${skipIntervalSeconds}s`}
      >
        <RotateCcw className="w-3 h-3" />
        <span>-{skipIntervalSeconds}s</span>
      </button>
      <button
        type="button"
        onClick={() => {
          if (!videoRef.current) return;
          const next = computeSeekTarget(videoRef.current.currentTime || 0, skipIntervalSeconds, directDuration || videoRef.current.duration);
          videoRef.current.currentTime = next;
          onDirectTimeUpdate(next);
        }}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg font-mono tabular-nums bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer whitespace-nowrap"
        title={`Forward ${skipIntervalSeconds}s`}
      >
        <span>+{skipIntervalSeconds}s</span>
        <RotateCw className="w-3 h-3" />
      </button>
      <select
        value={skipIntervalSeconds}
        onChange={(e) => setSkipIntervalSeconds(saveSkipIntervalSeconds(Number(e.target.value)))}
        aria-label="Custom skip interval seconds"
        className="bg-slate-900 border border-slate-700 text-slate-300 rounded-lg px-1.5 py-1 text-[11px] font-mono cursor-pointer"
      >
        {SKIP_INTERVAL_OPTIONS.map((sec) => (
          <option key={sec} value={sec}>
            ±{sec}s
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          if (!videoRef.current) return;
          const next = computeSeekTarget(videoRef.current.currentTime || 0, SKIP_INTRO_SECONDS, directDuration || videoRef.current.duration);
          videoRef.current.currentTime = next;
          onDirectTimeUpdate(next);
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium bg-indigo-600/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-600/35 cursor-pointer whitespace-nowrap"
        title="Skip Intro (+85s)"
      >
        <FastForward className="w-3.5 h-3.5" />
        <span>Skip Intro</span>
      </button>
      <PlayerAbLoopControls
        videoRef={videoRef}
        mediaTitle={mediaTitle}
        currentTime={directCurrentTime}
        duration={directDuration}
        abLoop={abLoop}
        onChangeAbLoop={setAbLoop}
      />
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
};
