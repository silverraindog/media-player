import { useEffect, useRef, useState, useCallback, type MutableRefObject, type RefObject } from 'react';
import type { StreamProbeData } from '../HLSPlayer';

export function formatHlsTime(secs: number): string {
  if (!secs || isNaN(secs) || !isFinite(secs)) return '00:00';
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const seconds = Math.floor(secs % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

export interface UseHlsPlaybackControlsOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  containerRef: RefObject<HTMLDivElement | null>;
  probeData: StreamProbeData | null;
  forceRemount: number;
  initialSeekPendingRef: MutableRefObject<number | null>;
  lastKnownTimeRef: MutableRefObject<number>;
}

export function useHlsPlaybackControls({
  videoRef,
  containerRef,
  probeData,
  forceRemount,
  initialSeekPendingRef,
  lastKnownTimeRef,
}: UseHlsPlaybackControlsOptions) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isPipActive, setIsPipActive] = useState(false);
  const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPipSupported =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    const onEnter = () => setIsPipActive(true);
    const onLeave = () => setIsPipActive(false);
    vid.addEventListener('enterpictureinpicture', onEnter);
    vid.addEventListener('leavepictureinpicture', onLeave);
    return () => {
      vid.removeEventListener('enterpictureinpicture', onEnter);
      vid.removeEventListener('leavepictureinpicture', onLeave);
    };
  }, [forceRemount, videoRef]);

  useEffect(() => {
    return () => {
      if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    };
  }, []);

  const safeSeek = useCallback(
    (targetTime: number) => {
      const video = videoRef.current;
      if (!video) return;
      if (isNaN(targetTime) || !isFinite(targetTime) || targetTime < 0) return;

      const maxDuration =
        video.duration && isFinite(video.duration) && video.duration > 0
          ? Math.max(0, video.duration - 0.5)
          : probeData?.format?.duration
          ? Math.max(0, probeData.format.duration - 0.5)
          : targetTime;

      const clamped = Math.min(targetTime, maxDuration);
      try {
        video.currentTime = clamped;
        setCurrentTime(clamped);
        lastKnownTimeRef.current = clamped;
      } catch (e) {
        console.warn('[HLSPlayer] Safe seek warning:', e);
      }
    },
    [probeData, videoRef, lastKnownTimeRef]
  );

  const handleTimeUpdate = useCallback(() => {
    if (!videoRef.current) return;
    const currentPlaybackTime = videoRef.current.currentTime;
    lastKnownTimeRef.current = currentPlaybackTime;
    setCurrentTime(currentPlaybackTime);
    if (videoRef.current.buffered.length > 0) {
      setBufferedEnd(videoRef.current.buffered.end(videoRef.current.buffered.length - 1));
    }
  }, [videoRef, lastKnownTimeRef]);

  const handleLoadedMetadata = useCallback(() => {
    if (!videoRef.current) return;
    const vidDuration = videoRef.current.duration;
    if (vidDuration && !isNaN(vidDuration) && isFinite(vidDuration)) {
      setDuration(vidDuration);
    } else if (probeData?.format?.duration) {
      setDuration(probeData.format.duration);
    }

    if (initialSeekPendingRef.current !== null && initialSeekPendingRef.current > 0) {
      const seekTo = initialSeekPendingRef.current;
      initialSeekPendingRef.current = null;
      safeSeek(seekTo);
    } else if (lastKnownTimeRef.current > 0) {
      safeSeek(lastKnownTimeRef.current);
    }
  }, [videoRef, probeData, initialSeekPendingRef, lastKnownTimeRef, safeSeek]);

  const togglePlay = useCallback(() => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play().catch((err) => {
        console.warn('Playback error:', err);
      });
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  }, [videoRef]);

  const handleSeek = useCallback(
    (newTime: number) => {
      if (!videoRef.current) return;
      const startTime = currentTime;
      const endTime = newTime;
      const animDuration = 180;
      let startTimestamp: number | null = null;

      safeSeek(endTime);

      const animate = (timestamp: number) => {
        if (!startTimestamp) startTimestamp = timestamp;
        const elapsed = timestamp - startTimestamp;
        const progress = Math.min(elapsed / animDuration, 1);
        const easedProgress = 1 - Math.pow(1 - progress, 3);

        const needleTime = startTime + (endTime - startTime) * easedProgress;
        setCurrentTime(needleTime);

        if (progress < 1) {
          requestAnimationFrame(animate);
        } else {
          setCurrentTime(endTime);
        }
      };
      requestAnimationFrame(animate);
    },
    [videoRef, currentTime, safeSeek]
  );

  const handleVolumeChange = useCallback(
    (newVol: number) => {
      setVolume(newVol);
      setIsMuted(newVol === 0);
      if (videoRef.current) {
        videoRef.current.volume = newVol;
        videoRef.current.muted = newVol === 0;
      }
    },
    [videoRef]
  );

  const toggleMute = useCallback(() => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  }, [isMuted, videoRef]);

  const handleSpeedChange = useCallback(
    (speed: number) => {
      setPlaybackSpeed(speed);
      if (videoRef.current) {
        videoRef.current.playbackRate = speed;
      }
    },
    [videoRef]
  );

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch((err) => {
        console.warn('[HLSPlayer] Failed entering fullscreen:', err);
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch((err) => {
        console.warn('[HLSPlayer] Failed exiting fullscreen:', err);
      });
      setIsFullscreen(false);
    }
  }, [containerRef]);

  const togglePiP = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid || typeof document === 'undefined' || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await vid.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('[HLSPlayer] Picture-in-Picture toggle failed:', err);
    }
  }, [videoRef]);

  const triggerUserActivity = useCallback(() => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3500);
  }, [isPlaying]);

  return {
    isPlaying,
    setIsPlaying,
    currentTime,
    duration,
    setDuration,
    bufferedEnd,
    setBufferedEnd,
    volume,
    isMuted,
    playbackSpeed,
    isFullscreen,
    showControls,
    isPipActive,
    isPipSupported,
    safeSeek,
    handleTimeUpdate,
    handleLoadedMetadata,
    togglePlay,
    handleSeek,
    handleVolumeChange,
    toggleMute,
    handleSpeedChange,
    toggleFullscreen,
    togglePiP,
    triggerUserActivity,
  };
}
