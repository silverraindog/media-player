import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  Disc3,
  Maximize2,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MediaMetadata, SambaConfig, TrackMetadata } from '../../types';
import { resolveMediaStreamUrl } from './mediaStreamUrl';
import {
  buildTrackQueueOrder,
  cycleRepeatMode,
  getNextQueuePosition,
  getPreviousQueuePosition,
  getTrackKey,
  loadMusicQueuePrefs,
  saveMusicQueuePrefs,
  sortAlbumTracks,
  type RepeatMode,
} from '../../utils/musicQueueHelpers';
import { getMountedDisplayPath, extractCleanLocalPath } from '../../utils/pathSanitizer';
import { SLEEP_TIMER_OPTIONS, formatSleepTimerRemaining } from '../../utils/srtToVtt';
import { formatPlaybackTime } from './playerDiagnosticTypes';
import { LiveAudioVisualizer } from './LiveAudioVisualizer';
import { useMediaSession } from '../../hooks/useMediaSession';

export interface MiniPlayerState {
  media: MediaMetadata;
  track?: TrackMetadata;
  initialTimeSeconds?: number;
  sleepTimerMinutes?: number;
  sleepRemainingSeconds?: number | null;
}

interface AudioMiniPlayerBarProps {
  miniPlayer: MiniPlayerState | null;
  sambaConfig: SambaConfig;
  onExpand: (media: MediaMetadata, track?: TrackMetadata, currentSeconds?: number) => void;
  onTrackChange: (track: TrackMetadata) => void;
  onClose: () => void;
}

export const AudioMiniPlayerBar: React.FC<AudioMiniPlayerBarProps> = ({
  miniPlayer,
  sambaConfig,
  onExpand,
  onTrackChange,
  onClose,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [shuffleEnabled, setShuffleEnabled] = useState(() => loadMusicQueuePrefs().shuffle);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => loadMusicQueuePrefs().repeatMode);
  const [sleepMinutes, setSleepMinutes] = useState(miniPlayer?.sleepTimerMinutes ?? 0);
  const [sleepRemaining, setSleepRemaining] = useState<number | null>(
    miniPlayer?.sleepRemainingSeconds ?? null
  );
  const appliedInitialTimeRef = useRef<string>('');

  useEffect(() => {
    setSleepMinutes(miniPlayer?.sleepTimerMinutes ?? 0);
    setSleepRemaining(miniPlayer?.sleepRemainingSeconds ?? null);
  }, [miniPlayer?.media.id, miniPlayer?.sleepTimerMinutes, miniPlayer?.sleepRemainingSeconds]);

  useEffect(() => {
    if (sleepRemaining === null || sleepRemaining <= 0 || !isPlaying) return;
    const id = window.setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          audioRef.current?.pause();
          setIsPlaying(false);
          setSleepMinutes(0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemaining, isPlaying]);

  const sortedTracks = useMemo(
    () => (miniPlayer ? sortAlbumTracks(miniPlayer.media.tracks) : []),
    [miniPlayer]
  );

  const activeTrack = useMemo(() => {
    if (!miniPlayer) return undefined;
    return miniPlayer.track || sortedTracks[0];
  }, [miniPlayer, sortedTracks]);

  const activeIndex = useMemo(() => {
    if (!activeTrack || sortedTracks.length === 0) return 0;
    const key = getTrackKey(activeTrack);
    const idx = sortedTracks.findIndex((t) => getTrackKey(t) === key);
    return idx >= 0 ? idx : 0;
  }, [activeTrack, sortedTracks]);

  const queueOrder = useMemo(
    () => buildTrackQueueOrder(sortedTracks.length, shuffleEnabled, activeIndex),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [miniPlayer?.media.id, sortedTracks.length, shuffleEnabled]
  );

  const queuePos = useMemo(() => {
    const pos = queueOrder.indexOf(activeIndex);
    return pos >= 0 ? pos : 0;
  }, [queueOrder, activeIndex]);

  const streamUrl = useMemo(() => {
    if (!miniPlayer) return '';
    const raw =
      activeTrack?.playbackUrl ||
      miniPlayer.media.playbackUrl ||
      miniPlayer.media.localBlobUrl ||
      miniPlayer.media.path ||
      '';
    if (!raw) return '';
    if (/^(blob|data|https?):/i.test(raw.trim())) return raw.trim();
    const share = sambaConfig?.share || 'media';
    const mountRoot = sambaConfig?.mountPath || sambaConfig?.baseMountPath || `/Volumes/${share}`;
    const mounted = getMountedDisplayPath(raw, mountRoot, share);
    const cleanPath = extractCleanLocalPath(mounted, share);
    return resolveMediaStreamUrl({
      activeFilePath: cleanPath,
      sambaConfig,
      useTranscode: false,
      transcodeStatus: { state: 'native', progressPercent: 0, message: '' },
      hardwareAccel: false,
    });
  }, [miniPlayer, activeTrack, sambaConfig]);

  useEffect(() => {
    if (!miniPlayer || !streamUrl || !audioRef.current) return;
    const key = `${miniPlayer.media.id}:${activeTrack?.title || ''}`;
    const el = audioRef.current;
    el.muted = isMuted;
    const seekTarget =
      appliedInitialTimeRef.current !== key && (miniPlayer.initialTimeSeconds || 0) > 0
        ? miniPlayer.initialTimeSeconds || 0
        : 0;
    appliedInitialTimeRef.current = key;
    const onReady = () => {
      if (seekTarget > 0 && Number.isFinite(el.duration) && seekTarget < el.duration) {
        el.currentTime = seekTarget;
      }
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    };
    if (el.readyState >= 1) {
      onReady();
    } else {
      el.addEventListener('loadedmetadata', onReady, { once: true });
      return () => el.removeEventListener('loadedmetadata', onReady);
    }
  }, [miniPlayer, activeTrack?.title, streamUrl, isMuted]);

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleNext = () => {
    if (sortedTracks.length === 0 || queueOrder.length === 0) return;
    const nextPos = getNextQueuePosition(queuePos, queueOrder.length, repeatMode);
    if (nextPos !== null && sortedTracks[queueOrder[nextPos]]) {
      onTrackChange(sortedTracks[queueOrder[nextPos]]);
    }
  };

  const handlePrev = () => {
    if (sortedTracks.length === 0 || queueOrder.length === 0) return;
    const prevPos = getPreviousQueuePosition(queuePos, queueOrder.length, repeatMode);
    if (prevPos !== null && sortedTracks[queueOrder[prevPos]]) {
      onTrackChange(sortedTracks[queueOrder[prevPos]]);
    }
  };

  const handleEnded = () => {
    if (repeatMode === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => setIsPlaying(false));
      return;
    }
    const nextPos = getNextQueuePosition(queuePos, queueOrder.length, repeatMode);
    if (nextPos !== null && sortedTracks[queueOrder[nextPos]]) {
      onTrackChange(sortedTracks[queueOrder[nextPos]]);
    } else {
      setIsPlaying(false);
    }
  };

  useMediaSession({
    enabled: Boolean(miniPlayer),
    title: activeTrack?.title || miniPlayer?.media.title || 'SambaVault Audio',
    artist: activeTrack?.artist || miniPlayer?.media.artists?.[0] || 'Various Artists',
    album: miniPlayer?.media.title || '',
    artworkUrl: miniPlayer?.media.posterUrl,
    isPlaying,
    duration,
    currentTime,
    onPlay: () => {
      audioRef.current?.play().then(() => setIsPlaying(true)).catch(() => {});
    },
    onPause: () => {
      audioRef.current?.pause();
      setIsPlaying(false);
    },
    onPreviousTrack: sortedTracks.length > 1 ? handlePrev : undefined,
    onNextTrack: sortedTracks.length > 1 ? handleNext : undefined,
    onSeekTo: (secs) => {
      if (audioRef.current) {
        audioRef.current.currentTime = secs;
        setCurrentTime(secs);
      }
    },
    onSeekBackward: () => {
      if (audioRef.current) {
        const next = Math.max(0, (audioRef.current.currentTime || 0) - 10);
        audioRef.current.currentTime = next;
        setCurrentTime(next);
      }
    },
    onSeekForward: () => {
      if (audioRef.current) {
        const next = Math.min(duration || Infinity, (audioRef.current.currentTime || 0) + 10);
        audioRef.current.currentTime = next;
        setCurrentTime(next);
      }
    },
  });

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <AnimatePresence>
      {miniPlayer && (
        <motion.div
          key="persistent-audio-mini-player"
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 28 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 28 }}
          transition={{ duration: prefersReducedMotion ? 0.08 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(96vw,780px)] bg-slate-950/95 backdrop-blur-xl border border-indigo-500/35 rounded-2xl shadow-2xl shadow-black/60 px-3.5 py-2.5 text-slate-100"
        >
          {streamUrl && (
            <audio
              ref={audioRef}
              src={streamUrl}
              muted={isMuted}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  setDuration(e.currentTarget.duration);
                }
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={handleEnded}
            />
          )}

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {miniPlayer.media.posterUrl ? (
                <img
                  src={miniPlayer.media.posterUrl}
                  alt={miniPlayer.media.title}
                  className="w-10 h-10 rounded-lg object-cover border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-lg bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
                  <Disc3 className={`w-5 h-5 text-indigo-300 ${isPlaying ? 'animate-spin' : ''}`} />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">
                  {activeTrack?.title || miniPlayer.media.title}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeTrack?.artist || miniPlayer.media.artists?.[0] || miniPlayer.media.title}
                </div>
              </div>
              <LiveAudioVisualizer
                mediaElement={audioRef.current}
                isPlaying={isPlaying}
                barCount={10}
                width={56}
                height={24}
                className="hidden md:block w-14 h-6 shrink-0"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShuffleEnabled((prev) => {
                    const next = !prev;
                    saveMusicQueuePrefs({ shuffle: next });
                    return next;
                  });
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  shuffleEnabled ? 'text-emerald-300 bg-emerald-500/15' : 'text-slate-400 hover:text-white'
                }`}
                title="Shuffle queue"
              >
                <Shuffle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handlePrev}
                disabled={sortedTracks.length <= 1}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                title="Previous track"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                className="w-8 h-8 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow cursor-pointer"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                onClick={handleNext}
                disabled={sortedTracks.length <= 1}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                title="Next track"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRepeatMode((prev) => {
                    const next = cycleRepeatMode(prev);
                    saveMusicQueuePrefs({ repeatMode: next });
                    return next;
                  });
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  repeatMode !== 'off' ? 'text-indigo-300 bg-indigo-500/15' : 'text-slate-400 hover:text-white'
                }`}
                title={`Repeat: ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 className="w-3.5 h-3.5" /> : <Repeat className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-2 shrink-0">
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {formatPlaybackTime(currentTime)} / {formatPlaybackTime(duration)}
              </span>

              <label
                className={`inline-flex items-center gap-1 px-1.5 py-1 rounded-lg border text-[10px] font-mono ${
                  sleepRemaining ? 'border-amber-500/40 text-amber-300 bg-amber-500/10' : 'border-slate-700 text-slate-400'
                }`}
                title="Sleep timer"
              >
                <Moon className="w-3 h-3" />
                <select
                  value={sleepMinutes}
                  onChange={(e) => {
                    const mins = parseInt(e.target.value, 10);
                    setSleepMinutes(mins);
                    setSleepRemaining(mins > 0 ? mins * 60 : null);
                  }}
                  aria-label="Mini-player sleep timer"
                  className="bg-transparent focus:outline-none cursor-pointer"
                >
                  {SLEEP_TIMER_OPTIONS.map((opt) => (
                    <option key={opt.minutes} value={opt.minutes} className="bg-slate-900 text-slate-100">
                      {opt.minutes === 0
                        ? 'Off'
                        : sleepMinutes === opt.minutes && sleepRemaining
                        ? formatSleepTimerRemaining(sleepRemaining)
                        : opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setIsMuted((prev) => !prev)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0 border-l border-slate-800 pl-2">
              <button
                type="button"
                onClick={() => onExpand(miniPlayer.media, activeTrack, currentTime)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-300 hover:bg-slate-800 cursor-pointer"
                title="Expand player"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 cursor-pointer"
                title="Stop and close mini-player"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            className="mt-2 h-1 bg-slate-800 rounded-full overflow-hidden cursor-pointer"
            onClick={(e) => {
              if (!audioRef.current || duration <= 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              audioRef.current.currentTime = ratio * duration;
              setCurrentTime(ratio * duration);
            }}
          >
            <div
              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
