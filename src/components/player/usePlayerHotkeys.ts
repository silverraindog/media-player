import { useEffect, useState, useCallback, useRef } from 'react';
import type { PlayerHudKind, PlayerHudState } from './PlayerHudOverlay';
import { formatPlaybackSpeed, stepPlaybackSpeed } from '../../utils/playbackSpeedHelpers';

export interface UsePlayerHudReturn {
  hud: PlayerHudState | null;
  showHud: (kind: PlayerHudKind, label: string) => void;
}

export function usePlayerHud(): UsePlayerHudReturn {
  const [hud, setHud] = useState<PlayerHudState | null>(null);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const showHud = useCallback((kind: PlayerHudKind, label: string) => {
    seqRef.current += 1;
    setHud({ id: seqRef.current, kind, label });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setHud(null);
      timerRef.current = null;
    }, 1100);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  return { hud, showHud };
}

interface UsePlayerHotkeysOptions {
  isOpen: boolean;
  mediaType: string;
  showShortcuts: boolean;
  setShowShortcuts: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  hasNextUp: boolean;
  hasPrevious: boolean;
  onPlayNext: () => void;
  onPlayPrevious: () => void;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  setPlaybackError: (msg: string | null) => void;
  showHud: (kind: PlayerHudKind, label: string) => void;
  onSpeedPersisted?: (speed: number) => void;
}

export function usePlayerHotkeys({
  isOpen,
  mediaType,
  showShortcuts,
  setShowShortcuts,
  onClose,
  hasNextUp,
  hasPrevious,
  onPlayNext,
  onPlayPrevious,
  audioRef,
  videoRef,
  setPlaybackError,
  showHud,
  onSpeedPersisted,
}: UsePlayerHotkeysOptions) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        onClose();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        target?.isContentEditable ||
        ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'VIDEO', 'AUDIO'].includes(tag || '')
      ) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
        return;
      }
      if ((e.key === 'n' || e.key === 'N') && hasNextUp) {
        e.preventDefault();
        onPlayNext();
        return;
      }
      if ((e.key === 'p' || e.key === 'P') && hasPrevious) {
        e.preventDefault();
        onPlayPrevious();
        return;
      }
      const el = mediaType === 'album' ? audioRef.current : videoRef.current;
      if (!el) return;
      if (e.key === ' ' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        if (el.paused) el.play().catch((err) => setPlaybackError(err.message || 'Could not play media.'));
        else el.pause();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        el.currentTime = Math.max(0, el.currentTime - 5);
        showHud('seek-back', '−5s');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const maxTime = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : el.currentTime + 5;
        el.currentTime = Math.min(maxTime, el.currentTime + 5);
        showHud('seek-forward', '+5s');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(1, Math.round((el.volume + 0.05) * 100) / 100);
        el.volume = nextVol;
        el.muted = false;
        showHud('volume', `Vol ${Math.round(nextVol * 100)}%`);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, Math.round((el.volume - 0.05) * 100) / 100);
        el.volume = nextVol;
        el.muted = nextVol === 0;
        showHud(nextVol === 0 ? 'mute' : 'volume', nextVol === 0 ? 'Muted' : `Vol ${Math.round(nextVol * 100)}%`);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        el.muted = !el.muted;
        showHud(el.muted ? 'mute' : 'volume', el.muted ? 'Muted' : `Vol ${Math.round(el.volume * 100)}%`);
      } else if (e.key === '[' || e.key === '<') {
        e.preventDefault();
        const nextSpeed = stepPlaybackSpeed(el.playbackRate || 1, 'slower');
        el.playbackRate = nextSpeed;
        onSpeedPersisted?.(nextSpeed);
        showHud('speed', formatPlaybackSpeed(nextSpeed));
      } else if (e.key === ']' || e.key === '>') {
        e.preventDefault();
        const nextSpeed = stepPlaybackSpeed(el.playbackRate || 1, 'faster');
        el.playbackRate = nextSpeed;
        onSpeedPersisted?.(nextSpeed);
        showHud('speed', formatPlaybackSpeed(nextSpeed));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    mediaType,
    showShortcuts,
    setShowShortcuts,
    onClose,
    hasNextUp,
    hasPrevious,
    onPlayNext,
    onPlayPrevious,
    audioRef,
    videoRef,
    setPlaybackError,
    showHud,
    onSpeedPersisted,
  ]);
}
