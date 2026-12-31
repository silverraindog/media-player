import { useEffect, useRef, useCallback, type MutableRefObject } from 'react';
import { resolveBackendUrl } from '../../lib/api';

export interface UseHlsSettingsSyncOptions {
  mediaId: string;
  isPlaying: boolean;
  subtitleOffset: number;
  setSubtitleOffset: (val: number) => void;
  playbackSpeed?: number;
  setPlaybackSpeed?: (val: number) => void;
  lastKnownTimeRef: MutableRefObject<number>;
  initialSeekPendingRef: MutableRefObject<number | null>;
  initialSeekSeconds?: number;
}

export function useHlsSettingsSync({
  mediaId,
  isPlaying,
  subtitleOffset,
  setSubtitleOffset,
  playbackSpeed = 1,
  setPlaybackSpeed,
  lastKnownTimeRef,
  initialSeekPendingRef,
  initialSeekSeconds,
}: UseHlsSettingsSyncOptions) {
  const settingsLoadedRef = useRef(false);
  const subtitleOffsetRef = useRef(subtitleOffset);
  subtitleOffsetRef.current = subtitleOffset;
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const lastSavedSettingsRef = useRef<{
    mediaId: string;
    subtitleOffsetMs: number;
    lastWatchedSeconds: number;
    playbackSpeed: number;
  } | null>(null);

  const savePlaybackSettings = useCallback(
    (keepalive = false) => {
      if (!mediaId || !settingsLoadedRef.current) return;
      const payload = {
        subtitleOffsetMs: Math.round(subtitleOffsetRef.current),
        lastWatchedSeconds: Math.floor(lastKnownTimeRef.current),
        playbackSpeed: Math.round(Math.max(0.25, Math.min(4, playbackSpeedRef.current)) * 100) / 100,
      };
      const prev = lastSavedSettingsRef.current;
      if (
        prev &&
        prev.mediaId === mediaId &&
        prev.subtitleOffsetMs === payload.subtitleOffsetMs &&
        prev.lastWatchedSeconds === payload.lastWatchedSeconds &&
        prev.playbackSpeed === payload.playbackSpeed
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
    },
    [mediaId, lastKnownTimeRef]
  );

  useEffect(() => {
    settingsLoadedRef.current = false;
    const explicitSeek =
      typeof initialSeekSeconds === 'number' && Number.isFinite(initialSeekSeconds) && initialSeekSeconds > 0
        ? initialSeekSeconds
        : null;
    lastKnownTimeRef.current = explicitSeek ?? 0;
    initialSeekPendingRef.current = explicitSeek;
    lastSavedSettingsRef.current = null;
    let cancelled = false;
    fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}`))
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.success && d.settings) {
          const loadedOffset = d.settings.subtitle_offset_ms || 0;
          const loadedSeconds = d.settings.last_watched_seconds > 0 ? d.settings.last_watched_seconds : 0;
          const rawSpeed = Number(d.settings.playback_speed);
          const loadedSpeed = Number.isFinite(rawSpeed) && rawSpeed >= 0.25 && rawSpeed <= 4 ? rawSpeed : 1;
          const effectiveSeek = explicitSeek ?? (loadedSeconds > 0 ? loadedSeconds : 0);
          setSubtitleOffset(loadedOffset);
          setPlaybackSpeed?.(loadedSpeed);
          playbackSpeedRef.current = loadedSpeed;
          if (effectiveSeek > 0) {
            initialSeekPendingRef.current = effectiveSeek;
            lastKnownTimeRef.current = effectiveSeek;
          }
          lastSavedSettingsRef.current = {
            mediaId,
            subtitleOffsetMs: Math.round(loadedOffset),
            lastWatchedSeconds: Math.floor(effectiveSeek),
            playbackSpeed: loadedSpeed,
          };
        }
      })
      .catch((e) => console.warn('Failed to fetch media settings', e))
      .finally(() => {
        if (!cancelled) settingsLoadedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [mediaId, initialSeekSeconds, setSubtitleOffset, setPlaybackSpeed, lastKnownTimeRef, initialSeekPendingRef]);

  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    const timer = setTimeout(() => {
      savePlaybackSettings();
    }, 600);
    return () => clearTimeout(timer);
  }, [subtitleOffset, playbackSpeed, mediaId, savePlaybackSettings]);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => savePlaybackSettings(), 15000);
    return () => clearInterval(timer);
  }, [isPlaying, savePlaybackSettings]);

  return { settingsLoadedRef, savePlaybackSettings };
}
