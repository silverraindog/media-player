import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import type Hls from 'hls.js';
import { motion, AnimatePresence } from 'motion/react';
import { Play } from 'lucide-react';
import { logger } from '../utils/loggerService';
import { resolveBackendUrl } from '../lib/api';
import { HlsTopBar } from './player/HlsTopBar';
import { HlsProbeDetailsPanel } from './player/HlsProbeDetailsPanel';
import { HlsErrorOverlays } from './player/HlsErrorOverlays';
import { HlsControlBar } from './player/HlsControlBar';
import { HlsAudioStage } from './player/HlsAudioStage';
import { useHlsStreamLifecycle } from './player/useHlsStreamLifecycle';
import { WebAudioEqualizerPanel } from './player/WebAudioEqualizerPanel';
import { ChapterMarkersModal } from './player/ChapterMarkersModal';
import { HdrInspectorModal } from './player/HdrInspectorModal';
import { TranscodeQueuePanel } from './player/TranscodeQueuePanel';

export interface StreamProbeData {
  format: {
    format_name: string;
    format_long_name?: string;
    duration: number;
    size: number;
    bit_rate?: number;
  };
  video?: {
    codec_name: string;
    codec_long_name?: string;
    profile?: string;
    width: number;
    height: number;
    pix_fmt?: string;
    r_frame_rate?: string;
    fps?: number;
    bit_rate?: number;
    color_space?: string;
    color_transfer?: string;
    color_primaries?: string;
    color_range?: string;
    bits_per_raw_sample?: number;
    hdr_format?: string;
    dolby_vision_profile?: string;
  };
  audio?: {
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
  };
  audioStreams?: Array<{
    index: number;
    audioIndex: number;
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: any;
    };
  }>;
  subtitleStreams?: Array<{
    index: number;
    codec_name: string;
    codec_long_name?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: any;
    };
  }>;
  chapters?: Array<{
    id: number;
    start_time: number;
    end_time: number;
    tags?: {
      title?: string;
      [key: string]: any;
    };
  }>;
  needsVideoTranscode: boolean;
  needsAudioTranscode: boolean;
  needsTranscoding: boolean;
  reasons: string[];
}

interface HLSPlayerProps {
  mediaId: string;
  filePath?: string;
  title: string;
  posterUrl?: string;
  isAudio?: boolean;
  currentTrackTitle?: string;
  currentEpisodeTitle?: string;
  initialPreset?: string;
  initialHwAccel?: boolean;
  initialCodec?: string;
  initialForceTranscode?: boolean;
  onClose?: () => void;
  onFallbackDirect?: () => void;
  fallbackStreamUrl?: string;
  onSwitchToDirect?: () => void;
}

export const HLSPlayer: React.FC<HLSPlayerProps> = ({
  mediaId,
  filePath,
  title,
  posterUrl,
  isAudio = false,
  currentTrackTitle,
  currentEpisodeTitle,
  initialPreset = '',
  initialHwAccel = false,
  initialCodec = 'h264',
  initialForceTranscode = false,
  onClose,
  onFallbackDirect,
  fallbackStreamUrl,
  onSwitchToDirect,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);
  const [isSlowInitializing, setIsSlowInitializing] = useState(false);

  // Stream & probe state
  const [probeData, setProbeData] = useState<StreamProbeData | null>(null);
  const [probeLoading, setProbeLoading] = useState(true);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [resolvedSourcePath, setResolvedSourcePath] = useState<string>(filePath || '');

  // Keep resolvedSourcePath in sync with filePath prop
  useEffect(() => {
    if (filePath) setResolvedSourcePath(filePath);
  }, [filePath]);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [showProbeDetails, setShowProbeDetails] = useState(false);
  const [showEqualizer, setShowEqualizer] = useState(false);
  const [showChaptersModal, setShowChaptersModal] = useState(false);
  const [showHdrInspector, setShowHdrInspector] = useState(false);
  const [showTranscodeQueue, setShowTranscodeQueue] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const isPipSupported =
    typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled);

  // Transcoding presets & HW accel & Audio Track & Subtitle Track configuration
  const [activePreset, setActivePreset] = useState<string>(initialPreset);
  const [hwAccel, setHwAccel] = useState<boolean>(initialHwAccel);
  const [activeCodec, setActiveCodec] = useState<string>(initialCodec);
  const [forceTranscode, setForceTranscode] = useState<boolean>(initialForceTranscode);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1); // -1 = Disabled
  const [subtitleOffset, setSubtitleOffset] = useState<number>(0); // ms
  const [retryCount, setRetryCount] = useState<number>(0);
  const [forceRemount, setForceRemount] = useState<number>(0);
  const [hlsStatus, setHlsStatus] = useState<'initializing' | 'streaming' | 'buffering' | 'error'>('initializing');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState<boolean>(false);
  const [restartNonce, setRestartNonce] = useState<number>(0);
  const lastKnownTimeRef = useRef<number>(0);
  const initialSeekPendingRef = useRef<number | null>(null);
  const settingsLoadedRef = useRef(false);
  const lastFailureTimestampRef = useRef<number>(0);
  const mediaRecoveryAttemptsRef = useRef<number>(0);
  const controlsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const subtitleOffsetRef = useRef(subtitleOffset);
  const activeCodecRef = useRef(activeCodec);
  const streamSrcRef = useRef('');
  const titleRef = useRef(title);
  subtitleOffsetRef.current = subtitleOffset;
  activeCodecRef.current = activeCodec;
  titleRef.current = title;

  const lastSavedSettingsRef = useRef<{ mediaId: string; subtitleOffsetMs: number; lastWatchedSeconds: number } | null>(null);
  const lastProbedKeyRef = useRef<string | null>(null);
  const probeAbortRef = useRef<AbortController | null>(null);

  const savePlaybackSettings = useCallback((keepalive = false) => {
    if (!mediaId || !settingsLoadedRef.current) return;
    const payload = {
      subtitleOffsetMs: Math.round(subtitleOffsetRef.current),
      lastWatchedSeconds: Math.floor(lastKnownTimeRef.current),
    };
    const prev = lastSavedSettingsRef.current;
    if (
      prev &&
      prev.mediaId === mediaId &&
      prev.subtitleOffsetMs === payload.subtitleOffsetMs &&
      prev.lastWatchedSeconds === payload.lastWatchedSeconds
    ) {
      return;
    }
    lastSavedSettingsRef.current = { mediaId, ...payload };
    fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive,
      body: JSON.stringify(payload),
    }).catch((e) => {
      lastSavedSettingsRef.current = null;
      console.warn('Failed to save media settings', e);
    });
  }, [mediaId]);

  // 1. Fetch backend ffprobe metadata for this file (deduplicated against server-returned resolvedSourcePath)
  const fetchProbeData = useCallback(async (force = false) => {
    const targetP = resolvedSourcePath || filePath || '';
    if (!mediaId && !targetP) return;
    const probeKey = `${mediaId}|${targetP}`;
    if (!force && lastProbedKeyRef.current === probeKey) return;
    lastProbedKeyRef.current = probeKey;

    if (probeAbortRef.current) {
      probeAbortRef.current.abort();
    }
    const controller = new AbortController();
    probeAbortRef.current = controller;

    setProbeLoading(true);
    setProbeError(null);
    try {
      const qPath = targetP ? `?path=${encodeURIComponent(targetP)}` : '';
      const res = await fetch(
        resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/probe${qPath}`),
        { signal: controller.signal }
      );
      if (!res.ok) {
        const errJson = await res.json().catch((parseErr) => {
          console.warn('[HLSPlayer] Failed parsing ffprobe error response JSON:', parseErr);
          return {};
        });
        throw new Error(errJson.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (data.probe) {
        setProbeData(data.probe);
      }
      if (data.filePath && !resolvedSourcePath) {
        // Record resolved key first so the resulting state update does not re-probe the same file
        lastProbedKeyRef.current = `${mediaId}|${data.filePath}`;
        setResolvedSourcePath(data.filePath);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      lastProbedKeyRef.current = null;
      console.warn('[HLSPlayer] ffprobe fetch error:', err);
      setProbeError(err.message || 'Could not probe media streams');
    } finally {
      if (probeAbortRef.current === controller) {
        probeAbortRef.current = null;
        setProbeLoading(false);
      }
    }
  }, [mediaId, filePath, resolvedSourcePath]);

  useEffect(() => {
    void fetchProbeData();
    return () => {
      if (probeAbortRef.current) {
        probeAbortRef.current.abort();
        probeAbortRef.current = null;
      }
    };
  }, [fetchProbeData]);

  // Reset retry count and probe tracking when media changes
  useEffect(() => {
    setRetryCount(0);
    lastKnownTimeRef.current = 0;
    initialSeekPendingRef.current = null;
    lastSavedSettingsRef.current = null;
    lastProbedKeyRef.current = null;
    setStreamError(null);
  }, [mediaId]);

  // Safe seek helper: avoids out-of-bounds seeks that crash HTMLMediaElement pipelines
  const safeSeek = useCallback((targetTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    if (isNaN(targetTime) || !isFinite(targetTime) || targetTime < 0) return;

    const maxDuration = video.duration && isFinite(video.duration) && video.duration > 0
      ? Math.max(0, video.duration - 0.5)
      : (probeData?.format?.duration ? Math.max(0, probeData.format.duration - 0.5) : targetTime);

    const clamped = Math.min(targetTime, maxDuration);
    try {
      video.currentTime = clamped;
      setCurrentTime(clamped);
      lastKnownTimeRef.current = clamped;
    } catch (e) {
      console.warn('[HLSPlayer] Safe seek warning:', e);
    }
  }, [probeData]);

  // Fetch settings on mount (stores initial timestamp in pending ref without crashing video element)
  useEffect(() => {
    settingsLoadedRef.current = false;
    lastKnownTimeRef.current = 0;
    initialSeekPendingRef.current = null;
    let cancelled = false;
    fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}`))
      .then(r => r.json())
      .then(d => {
        if (cancelled) return;
        if (d.success && d.settings) {
          const loadedOffset = d.settings.subtitle_offset_ms || 0;
          const loadedSeconds = d.settings.last_watched_seconds > 0 ? d.settings.last_watched_seconds : 0;
          setSubtitleOffset(loadedOffset);
          if (loadedSeconds > 0) {
            initialSeekPendingRef.current = loadedSeconds;
            lastKnownTimeRef.current = loadedSeconds;
          }
          lastSavedSettingsRef.current = {
            mediaId,
            subtitleOffsetMs: Math.round(loadedOffset),
            lastWatchedSeconds: Math.floor(loadedSeconds),
          };
        }
      })
      .catch(e => console.warn('Failed to fetch media settings', e))
      .finally(() => {
        if (!cancelled) settingsLoadedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  // Persist subtitle changes independently of the frequently-updated playback clock.
  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    const timer = setTimeout(() => {
      savePlaybackSettings();
    }, 1000);
    return () => clearTimeout(timer);
  }, [subtitleOffset, mediaId, savePlaybackSettings]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => savePlaybackSettings(), 15000);
    return () => clearInterval(timer);
  }, [isPlaying, savePlaybackSettings]);

  // Playback stabilization monitor: resets retryCount after 4 seconds of uninterrupted playing
  useEffect(() => {
    if (!isPlaying || isRecovering || hlsStatus !== 'streaming') return;
    const timer = setTimeout(() => {
      mediaRecoveryAttemptsRef.current = 0;
      setRetryCount((prev) => {
        if (prev > 0) {
          console.log('[HLSPlayer] Stream stabilized without errors. Resetting retry count.');
          return 0;
        }
        return prev;
      });
    }, 4000);
    return () => clearTimeout(timer);
  }, [isPlaying, isRecovering, hlsStatus]);

  // Stream failure auto-recovery state machine
  const handleStreamFailure = useCallback(async (reason: string = 'Stream stall') => {
    const now = Date.now();
    // Debounce duplicate triggers within 2000ms
    if (now - lastFailureTimestampRef.current < 2000) {
      return;
    }
    lastFailureTimestampRef.current = now;

    if (videoRef.current && videoRef.current.currentTime > 0) {
      lastKnownTimeRef.current = videoRef.current.currentTime;
    }
    console.warn(`[HLSPlayer] Stream failure: ${reason}. Retry attempt: ${retryCount + 1}/3`);
    logger.warn(`[FFmpeg HLS Transcode] Stream interruption: ${reason} (Attempt ${retryCount + 1}/3)`, 'Transcode');

    // If max retries reached, halt auto-recovery loop and show actionable error UI
    if (retryCount >= 2) {
      console.error('[HLSPlayer] Maximum recovery retries reached (3). Halting auto-recovery loop.');
      logger.error(`[FFmpeg HLS Transcode Error] Transcode session failed after 3 recovery attempts: ${reason}`, 'Transcode', { mediaId, title: titleRef.current });
      setIsRecovering(false);
      setHlsStatus('error');
      const errorMsg = 'Playback interrupted: stream decoding or network error persisted after 3 recovery attempts. The source media or transcode settings may need adjustment.';
      setStreamError(errorMsg);
      if (hlsInstanceRef.current) {
        hlsInstanceRef.current.destroy();
        hlsInstanceRef.current = null;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sambavault-player-error', {
            detail: {
              source: 'hls-player',
              code: 'HLS_MAX_RETRIES_EXHAUSTED',
              message: `${errorMsg} (${reason})`,
              streamUrl: streamSrcRef.current,
              fatal: true,
            },
          })
        );
      }
      return;
    }

    const nextCount = retryCount + 1;
    setRetryCount(nextCount);
    setIsRecovering(true);
    setHlsStatus('initializing');

    // On recovery, automatically fall back to software H.264 transcoding
    if (activeCodecRef.current !== 'h264') {
      console.warn('[HLSPlayer] Stream recovery: Switching codec from', activeCodecRef.current, 'to h264 for maximum compatibility');
      setActiveCodec('h264');
    }
    if (hwAccel) {
      console.warn('[HLSPlayer] Stream recovery: Disabling hardware acceleration for retry attempt', nextCount);
      setHwAccel(false);
    }
    setForceTranscode(true);

    // Force video element re-creation on attempt 2 to purge corrupted WebGL/decoder pipeline
    if (nextCount >= 2) {
      setForceRemount(prev => prev + 1);
      if (hlsInstanceRef.current) {
        hlsInstanceRef.current.destroy();
        hlsInstanceRef.current = null;
      }
    }

    try {
      await fetch(resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/stop`), {
        method: 'POST',
        keepalive: true,
      });
    } catch (err) {
      console.warn('[HLSPlayer] Failed stopping previous stream during recovery:', err);
    }

    setTimeout(() => {
      setStreamError(null);
      setRestartNonce((prev) => prev + 1);
      setIsRecovering(false);
    }, 1200);
  }, [mediaId, hwAccel, retryCount]);

  // 2. Build HLS Master stream URL with explicit /index.m3u8 path
  const streamSrc = useMemo(() => {
    const params = new URLSearchParams();
    const effectivePath = resolvedSourcePath || filePath;
    if (effectivePath) params.set('path', effectivePath);
    if (activePreset) params.set('preset', activePreset);
    if (hwAccel) params.set('hwaccel', 'true');
    if (activeCodec) params.set('codec', activeCodec);
    if (forceTranscode || retryCount > 0) params.set('forceTranscode', 'true');
    if (activeAudioTrack > 0) params.set('audioTrack', String(activeAudioTrack));
    params.set('nonce', String(restartNonce));
    const qs = params.toString();
    const relativeUrl = `/api/media/stream/${encodeURIComponent(mediaId)}/index.m3u8${qs ? `?${qs}` : ''}`;
    return resolveBackendUrl(relativeUrl);
  }, [mediaId, resolvedSourcePath, filePath, activePreset, hwAccel, activeCodec, forceTranscode, retryCount, activeAudioTrack, restartNonce]);
  streamSrcRef.current = streamSrc;

  // 3. Manage HLS.js / native HLS lifecycle, session cleanup stop call, and subtitle cue offsets
  useHlsStreamLifecycle({
    mediaId,
    streamSrc,
    forceRemount,
    videoRef,
    hlsInstanceRef,
    initialSeekPendingRef,
    lastKnownTimeRef,
    mediaRecoveryAttemptsRef,
    settingsLoadedRef,
    probeData,
    activeSubtitleTrack,
    subtitleOffset,
    safeSeek,
    handleStreamFailure,
    savePlaybackSettings,
    setHlsStatus,
    setStreamError,
    setIsSlowInitializing,
    setIsPlaying,
    setDuration,
    setBufferedEnd,
  });

  // Video event handlers
  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const currentPlaybackTime = videoRef.current.currentTime;
    lastKnownTimeRef.current = currentPlaybackTime;
    setCurrentTime(currentPlaybackTime);
    if (videoRef.current.buffered.length > 0) {
      setBufferedEnd(videoRef.current.buffered.end(videoRef.current.buffered.length - 1));
    }
  };

  const handleLoadedMetadata = () => {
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
  };

  const togglePlay = () => {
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
  };

  const handleSeek = (newTime: number) => {
    if (!videoRef.current) return;
    const startTime = currentTime;
    const endTime = newTime;
    const animDuration = 180; // ms
    let startTimestamp: number | null = null;

    // Apply single safe seek to video player
    safeSeek(endTime);

    // Smoothly animate the scrub needle across timeline to avoid abrupt visual jumps
    const animate = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = timestamp - startTimestamp;
      const progress = Math.min(elapsed / animDuration, 1);
      const easedProgress = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      
      const needleTime = startTime + (endTime - startTime) * easedProgress;
      setCurrentTime(needleTime);

      if (progress < 1) {
        requestAnimationFrame(animate);
      } else {
        setCurrentTime(endTime);
      }
    };
    requestAnimationFrame(animate);
  };

  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (videoRef.current) {
      videoRef.current.volume = newVol;
      videoRef.current.muted = newVol === 0;
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackSpeed(speed);
    if (videoRef.current) {
      videoRef.current.playbackRate = speed;
    }
  };

  const toggleFullscreen = () => {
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
  };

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
  }, [forceRemount]);

  const togglePiP = async () => {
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
  };

  const formatTime = (secs: number) => {
    if (!secs || isNaN(secs) || !isFinite(secs)) return '00:00';
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const seconds = Math.floor(secs % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  // Auto-hide controls when mouse is inactive
  const triggerUserActivity = () => {
    setShowControls(true);
    if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3500);
  };

  const bufferSecondsAhead = Math.max(0, bufferedEnd - currentTime);

  return (
    <div
      ref={containerRef}
      onMouseMove={triggerUserActivity}
      className="relative w-full h-full flex flex-col bg-slate-950 select-none overflow-hidden text-slate-100 group"
    >
      {/* Top Floating Badge & Status */}
      <HlsTopBar
        showControls={showControls || showEqualizer || showProbeDetails || showTranscodeQueue}
        isAudio={isAudio}
        title={title}
        filePath={filePath}
        currentEpisodeTitle={currentEpisodeTitle}
        currentTrackTitle={currentTrackTitle}
        probeData={probeData}
        showProbeDetails={showProbeDetails}
        onToggleProbeDetails={() => setShowProbeDetails((prev) => !prev)}
        hwAccel={hwAccel}
        onToggleHwAccel={() => setHwAccel((prev) => !prev)}
        activeCodec={activeCodec}
        onChangeCodec={setActiveCodec}
        activeAudioTrack={activeAudioTrack}
        onChangeAudioTrack={setActiveAudioTrack}
        activeSubtitleTrack={activeSubtitleTrack}
        onChangeSubtitleTrack={setActiveSubtitleTrack}
        subtitleOffset={subtitleOffset}
        onAdjustSubtitleOffset={(delta) => setSubtitleOffset((prev) => prev + delta)}
        activePreset={activePreset}
        onChangePreset={setActivePreset}
        onClose={onClose}
      />

      {/* FFprobe Specs Overlay Panel */}
      <AnimatePresence>
        {showProbeDetails && (
          <HlsProbeDetailsPanel
            probeLoading={probeLoading}
            probeError={probeError}
            probeData={probeData}
            formatTime={formatTime}
            onClose={() => setShowProbeDetails(false)}
          />
        )}
      </AnimatePresence>

      {/* Main Video Viewport or Audio Stage */}
      <div className="relative flex-1 flex items-center justify-center bg-black overflow-hidden">
        <HlsErrorOverlays
          hlsStatus={hlsStatus}
          isRecovering={isRecovering}
          isSlowInitializing={isSlowInitializing}
          probeError={probeError}
          probeLoading={probeLoading}
          streamError={streamError}
          onSwitchDirect={onSwitchToDirect || onFallbackDirect}
          onForceSoftwareH264={() => {
            setHwAccel(false);
            setActiveCodec('h264');
            setForceTranscode(true);
            setRestartNonce((p) => p + 1);
          }}
          onManualStartPlayback={() => {
            setHlsStatus('streaming');
            if (videoRef.current) {
              videoRef.current.play().catch((err) => {
                console.warn('[HLSPlayer] Manual play action blocked or failed:', err);
                setIsPlaying(false);
              });
            }
          }}
          onReprobe={() => void fetchProbeData(true)}
          onDismissProbeError={() => setProbeError(null)}
          onRetryTranscode={() => {
            setRetryCount(0);
            setStreamError(null);
            setProbeError(null);
            setHwAccel(false);
            setActiveCodec('h264');
            setForceRemount((prev) => prev + 1);
            void fetchProbeData(true);
            setRestartNonce((prev) => prev + 1);
          }}
          onForceRestartStream={async () => {
            setStreamError(null);
            setHlsStatus('initializing');
            try {
              await fetch(resolveBackendUrl(`/api/media/stream/${encodeURIComponent(mediaId)}/stop`), {
                method: 'POST',
                keepalive: true,
              });
            } catch (err) {
              console.warn('[HLSPlayer] Failed stopping stream during manual restart:', err);
            }
            setRestartNonce((prev) => prev + 1);
          }}
          onDismissStreamError={() => setStreamError(null)}
        />

        {isAudio ? (
          <HlsAudioStage
            title={title}
            posterUrl={posterUrl}
            currentTrackTitle={currentTrackTitle}
            isPlaying={isPlaying}
          />
        ) : null}

        {/* Central Play Watermark Button when stream is ready but paused */}
        <AnimatePresence>
          {!isPlaying && hlsStatus === 'streaming' && !isRecovering && (
            <motion.button
              key="central-play-btn"
              type="button"
              initial={{ opacity: 0, scale: 0.78 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.93 }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              onClick={togglePlay}
              className="absolute z-20 w-16 h-16 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white flex items-center justify-center shadow-2xl shadow-indigo-500/50 hover:shadow-indigo-400/60 backdrop-blur-sm cursor-pointer"
              title="Click to Play"
            >
              <Play className="w-8 h-8 ml-1 fill-white" />
            </motion.button>
          )}
        </AnimatePresence>

        {/* Underlying Video Element */}
        <video
          key={forceRemount}
          ref={videoRef}
          poster={posterUrl}
          className={`w-full h-full object-contain ${isAudio ? 'hidden' : 'block'}`}
          preload="auto"
          onPlay={() => setIsPlaying(true)}
          onPause={() => {
            setIsPlaying(false);
            savePlaybackSettings();
          }}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={() => setHlsStatus('streaming')}
          onLoadedData={() => setHlsStatus('streaming')}
          onPlaying={() => {
            setIsPlaying(true);
            setHlsStatus('streaming');
          }}
          onError={(e) => {
            const vid = e.currentTarget;
            const code = vid.error?.code;
            console.warn(`[HLSPlayer] Video element error (code ${code}):`, vid.error?.message);
            // When Hls.js is active, allow Hls.js to manage buffer and decode recovery through its events
            // Only trigger manual stream failure if Hls.js is not active (native HLS) or fatal stall
            if (!hlsInstanceRef.current && (code === 2 || code === 3)) {
              handleStreamFailure(`Native video error code ${code}`);
            }
          }}
          onClick={togglePlay}
          playsInline
        />
      </div>

      <WebAudioEqualizerPanel
        mediaElement={videoRef.current}
        isOpen={showEqualizer}
        onClose={() => setShowEqualizer(false)}
      />

      <AnimatePresence>
        {showTranscodeQueue && (
          <motion.div
            key="hls-transcode-queue-drawer"
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="absolute right-4 bottom-20 z-50"
          >
            <TranscodeQueuePanel compact onClose={() => setShowTranscodeQueue(false)} />
          </motion.div>
        )}
      </AnimatePresence>

      <ChapterMarkersModal
        isOpen={showChaptersModal}
        onClose={() => setShowChaptersModal(false)}
        mediaId={mediaId}
        mediaTitle={title}
        probeChapters={probeData?.chapters}
        currentSeconds={currentTime}
        onSeek={handleSeek}
      />

      <HdrInspectorModal
        isOpen={showHdrInspector}
        onClose={() => setShowHdrInspector(false)}
        mediaTitle={title}
        probeData={probeData}
      />

      {/* Bottom Floating Control Bar */}
      <HlsControlBar
        showControls={showControls || showEqualizer || showProbeDetails || showTranscodeQueue}
        isAudio={isAudio}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={duration}
        bufferedEnd={bufferedEnd}
        bufferSecondsAhead={bufferSecondsAhead}
        volume={volume}
        isMuted={isMuted}
        playbackSpeed={playbackSpeed}
        isFullscreen={isFullscreen}
        probeData={probeData}
        formatTime={formatTime}
        onTogglePlay={togglePlay}
        onSeek={handleSeek}
        onToggleMute={toggleMute}
        onVolumeChange={handleVolumeChange}
        onSpeedChange={handleSpeedChange}
        onToggleFullscreen={toggleFullscreen}
        onToggleEqualizer={() => {
          setShowTranscodeQueue(false);
          setShowEqualizer((prev) => !prev);
        }}
        showEqualizer={showEqualizer}
        onOpenChapters={() => setShowChaptersModal(true)}
        onOpenHdrInspector={() => setShowHdrInspector(true)}
        onToggleTranscodeQueue={() => {
          setShowEqualizer(false);
          setShowTranscodeQueue((prev) => !prev);
        }}
        showTranscodeQueue={showTranscodeQueue}
        onTogglePiP={() => void togglePiP()}
        isPipSupported={isPipSupported}
        isPipActive={isPipActive}
      />
    </div>
  );
};
