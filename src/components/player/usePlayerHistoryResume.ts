import { useState, useEffect, useRef, useCallback } from 'react';
import type { EpisodeMetadata, MediaMetadata, WatchHistoryItem } from '../../types';
import { resolveBackendUrl } from '../../lib/api';
import {
  computeWatchProgressPayload,
  findResumeHistoryEntry,
  formatResumeTimestamp,
  shouldAutoResume,
} from '../../utils/playbackResumeHelpers';

export interface UsePlayerHistoryResumeParams {
  isOpen: boolean;
  media: MediaMetadata;
  currentEpisode?: EpisodeMetadata;
  initialSeekSeconds?: number;
  autoAdvance: boolean;
  hasNextUp: boolean;
  onPlayNext: () => void;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  audioRef: React.MutableRefObject<HTMLAudioElement | null>;
  videoRef: React.MutableRefObject<HTMLVideoElement | null>;
  playerContainerRef: React.MutableRefObject<HTMLDivElement | null>;
}

export function usePlayerHistoryResume({
  isOpen,
  media,
  currentEpisode,
  initialSeekSeconds,
  autoAdvance,
  hasNextUp,
  onPlayNext,
  setIsPlaying,
  audioRef,
  videoRef,
  playerContainerRef,
}: UsePlayerHistoryResumeParams) {
  const [resolvedResumeSeconds, setResolvedResumeSeconds] = useState<number | undefined>(
    typeof initialSeekSeconds === 'number' && initialSeekSeconds > 0 ? initialSeekSeconds : undefined
  );
  const [resumeBannerText, setResumeBannerText] = useState<string | null>(
    typeof initialSeekSeconds === 'number' && initialSeekSeconds > 0
      ? `Resuming at ${formatResumeTimestamp(initialSeekSeconds)}`
      : null
  );
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState(0);
  const [sleepRemainingSeconds, setSleepRemainingSeconds] = useState<number | null>(null);
  const [upNextCountdown, setUpNextCountdown] = useState<number | null>(null);
  const lastHistorySaveRef = useRef(0);
  const currentPlaybackRef = useRef<{ time: number; duration: number }>({ time: 0, duration: 0 });

  useEffect(() => {
    if (!isOpen || media.type === 'album') return;
    if (typeof initialSeekSeconds === 'number' && initialSeekSeconds > 0) {
      setResolvedResumeSeconds(initialSeekSeconds);
      setResumeBannerText(`Resuming at ${formatResumeTimestamp(initialSeekSeconds)}`);
      const hideTimer = window.setTimeout(() => setResumeBannerText(null), 5000);
      return () => window.clearTimeout(hideTimer);
    }

    let cancelled = false;
    let hideTimer: number | undefined;
    fetch(resolveBackendUrl('/api/db/history?limit=100'))
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.success || !Array.isArray(data.history)) return;
        const match = findResumeHistoryEntry(data.history as WatchHistoryItem[], media.id, currentEpisode);
        if (
          match &&
          typeof match.playback_position_seconds === 'number' &&
          shouldAutoResume(match.playback_position_seconds, match.duration_seconds)
        ) {
          setResolvedResumeSeconds(match.playback_position_seconds);
          setResumeBannerText(`Resuming from ${formatResumeTimestamp(match.playback_position_seconds)}`);
          hideTimer = window.setTimeout(() => setResumeBannerText(null), 5000);
        } else {
          setResolvedResumeSeconds(undefined);
        }
      })
      .catch(() => {
        // Silent fallback if backend history is unreachable
      });

    return () => {
      cancelled = true;
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, [isOpen, media.id, media.type, currentEpisode, initialSeekSeconds]);

  useEffect(() => {
    if (sleepRemainingSeconds === null || sleepRemainingSeconds <= 0) return;
    const interval = window.setInterval(() => {
      setSleepRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          const el =
            audioRef.current ||
            videoRef.current ||
            (playerContainerRef.current?.querySelector('video,audio') as HTMLMediaElement | null);
          el?.pause();
          setIsPlaying(false);
          setSleepTimerMinutes(0);
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [sleepRemainingSeconds, audioRef, videoRef, playerContainerRef, setIsPlaying]);

  const persistWatchHistory = useCallback(
    (timeSeconds: number, durSeconds: number, force = false) => {
      if (media.type === 'album' || !Number.isFinite(timeSeconds) || timeSeconds < 5) return;
      const now = Date.now();
      if (!force && now - lastHistorySaveRef.current < 15000) return;
      lastHistorySaveRef.current = now;
      const payload = computeWatchProgressPayload({
        media,
        episode: currentEpisode,
        positionSeconds: timeSeconds,
        durationSeconds: durSeconds,
      });
      fetch(resolveBackendUrl('/api/db/history'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: force,
        body: JSON.stringify(payload),
      }).catch(() => {
        // Non-blocking history sync
      });
    },
    [media, currentEpisode]
  );

  useEffect(() => {
    return () => {
      const snap = currentPlaybackRef.current;
      if (snap.time >= 5) {
        persistWatchHistory(snap.time, snap.duration, true);
      }
    };
  }, [persistWatchHistory]);

  useEffect(() => {
    if (upNextCountdown === null) return;
    if (upNextCountdown <= 0) {
      setUpNextCountdown(null);
      onPlayNext();
      return;
    }
    const timer = window.setTimeout(() => {
      setUpNextCountdown((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [upNextCountdown, onPlayNext]);

  useEffect(() => {
    setUpNextCountdown(null);
  }, [media.id, currentEpisode?.seasonNumber, currentEpisode?.episodeNumber]);

  const persistSpeedForMedia = useCallback(
    (spd: number) => {
      fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(media.id)}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playbackSpeed: spd }),
      }).catch(() => {});
    },
    [media.id]
  );

  const shouldStartUpNextCountdown = media.type === 'series' && autoAdvance && hasNextUp;

  return {
    resolvedResumeSeconds,
    resumeBannerText,
    sleepTimerMinutes,
    setSleepTimerMinutes,
    sleepRemainingSeconds,
    setSleepRemainingSeconds,
    upNextCountdown,
    setUpNextCountdown,
    shouldStartUpNextCountdown,
    currentPlaybackRef,
    persistWatchHistory,
    persistSpeedForMedia,
  };
}
