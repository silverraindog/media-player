import { useEffect } from 'react';

export interface UseMediaSessionOptions {
  enabled: boolean;
  title: string;
  artist?: string;
  album?: string;
  artworkUrl?: string;
  isPlaying: boolean;
  duration?: number;
  currentTime?: number;
  playbackRate?: number;
  onPlay?: () => void;
  onPause?: () => void;
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
  onSeekTo?: (seconds: number) => void;
  onSeekBackward?: () => void;
  onSeekForward?: () => void;
}

export function useMediaSession({
  enabled,
  title,
  artist,
  album,
  artworkUrl,
  isPlaying,
  duration = 0,
  currentTime = 0,
  playbackRate = 1,
  onPlay,
  onPause,
  onPreviousTrack,
  onNextTrack,
  onSeekTo,
  onSeekBackward,
  onSeekForward,
}: UseMediaSessionOptions) {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      const artwork: MediaImage[] =
        artworkUrl && !artworkUrl.startsWith('blob:')
          ? [
              { src: artworkUrl, sizes: '256x256' },
              { src: artworkUrl, sizes: '512x512' },
            ]
          : [];
      ms.metadata = new MediaMetadata({
        title: title || 'SambaVault Media',
        artist: artist || 'SambaVault',
        album: album || '',
        artwork,
      });
    } catch {
      // Ignore environments with partial MediaMetadata support
    }
  }, [enabled, title, artist, album, artworkUrl]);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [enabled, isPlaying]);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeRegister = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action on this browser
      }
    };

    safeRegister('play', onPlay ? () => onPlay() : null);
    safeRegister('pause', onPause ? () => onPause() : null);
    safeRegister('previoustrack', onPreviousTrack ? () => onPreviousTrack() : null);
    safeRegister('nexttrack', onNextTrack ? () => onNextTrack() : null);
    safeRegister(
      'seekto',
      onSeekTo
        ? (details) => {
            if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
              onSeekTo(Math.max(0, details.seekTime));
            }
          }
        : null
    );
    safeRegister('seekbackward', onSeekBackward ? () => onSeekBackward() : null);
    safeRegister('seekforward', onSeekForward ? () => onSeekForward() : null);

    return () => {
      safeRegister('play', null);
      safeRegister('pause', null);
      safeRegister('previoustrack', null);
      safeRegister('nexttrack', null);
      safeRegister('seekto', null);
      safeRegister('seekbackward', null);
      safeRegister('seekforward', null);
    };
  }, [enabled, onPlay, onPause, onPreviousTrack, onNextTrack, onSeekTo, onSeekBackward, onSeekForward]);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    try {
      ms.setPositionState({
        duration,
        position: Math.max(0, Math.min(duration, Number.isFinite(currentTime) ? currentTime : 0)),
        playbackRate: Number.isFinite(playbackRate) && playbackRate > 0 ? playbackRate : 1,
      });
    } catch {
      // Ignore transient invalid state
    }
  }, [enabled, duration, currentTime, playbackRate]);
}
