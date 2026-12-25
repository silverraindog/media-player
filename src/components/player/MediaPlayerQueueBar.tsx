import React from 'react';
import { Moon, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import type { MediaType } from '../../types';
import type { RepeatMode } from '../../utils/musicQueueHelpers';
import { SLEEP_TIMER_OPTIONS, formatSleepTimerRemaining } from '../../utils/srtToVtt';

interface MediaPlayerQueueBarProps {
  mediaType: MediaType;
  nextUpLabel: string | null;
  trackPosition?: number;
  totalTracks?: number;
  hasPrevious: boolean;
  hasNext: boolean;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  autoAdvance: boolean;
  onPlayPrevious: () => void;
  onPlayNext: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleAutoAdvance: () => void;
  sleepTimerMinutes?: number;
  sleepRemainingSeconds?: number | null;
  onSelectSleepTimer?: (minutes: number) => void;
}

export const MediaPlayerQueueBar: React.FC<MediaPlayerQueueBarProps> = ({
  mediaType,
  nextUpLabel,
  trackPosition,
  totalTracks,
  hasPrevious,
  hasNext,
  shuffleEnabled,
  repeatMode,
  autoAdvance,
  onPlayPrevious,
  onPlayNext,
  onToggleShuffle,
  onCycleRepeat,
  onToggleAutoAdvance,
  sleepTimerMinutes = 0,
  sleepRemainingSeconds = null,
  onSelectSleepTimer,
}) => {
  const showAlbumTransport = mediaType === 'album' && (totalTracks || 0) > 1;
  if (!nextUpLabel && !showAlbumTransport && !(mediaType === 'album' && onSelectSleepTimer)) return null;

  return (
    <div className="px-4 py-2 bg-slate-900/95 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        {showAlbumTransport && typeof trackPosition === 'number' && typeof totalTracks === 'number' && (
          <span className="font-mono tabular-nums text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded shrink-0">
            Track {trackPosition + 1} / {totalTracks}
          </span>
        )}
        <span className="text-[10px] font-mono uppercase tracking-wider text-indigo-400 font-semibold shrink-0">
          {nextUpLabel ? 'Next Up' : 'Queue'}
        </span>
        <span className="text-slate-200 font-medium truncate">
          {nextUpLabel || (repeatMode === 'one' ? 'Repeating current track' : 'End of album queue')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        {showAlbumTransport && (
          <>
            <button
              type="button"
              onClick={onToggleShuffle}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                shuffleEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
              title="Toggle shuffle album queue"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>Shuffle</span>
            </button>
            <button
              type="button"
              onClick={onCycleRepeat}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                repeatMode !== 'off'
                  ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
              }`}
              title={`Repeat mode: ${repeatMode}`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="w-3.5 h-3.5" />
              ) : (
                <Repeat className="w-3.5 h-3.5" />
              )}
              <span className="capitalize">Repeat: {repeatMode}</span>
            </button>
          </>
        )}

        {mediaType === 'album' && onSelectSleepTimer && (
          <label
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
              sleepRemainingSeconds !== null && sleepRemainingSeconds > 0
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
            }`}
            title="Music Vault sleep timer"
          >
            <Moon className="w-3.5 h-3.5" />
            <select
              value={sleepTimerMinutes}
              onChange={(e) => onSelectSleepTimer(parseInt(e.target.value, 10))}
              aria-label="Sleep timer"
              className="bg-transparent text-inherit text-[11px] font-mono tabular-nums focus:outline-none cursor-pointer"
            >
              {SLEEP_TIMER_OPTIONS.map((opt) => (
                <option key={opt.minutes} value={opt.minutes} className="bg-slate-900 text-slate-100">
                  {opt.minutes === 0
                    ? 'Sleep: Off'
                    : sleepTimerMinutes === opt.minutes && sleepRemainingSeconds !== null && sleepRemainingSeconds > 0
                    ? `Sleep ${formatSleepTimerRemaining(sleepRemainingSeconds)}`
                    : `Sleep: ${opt.label}`}
                </option>
              ))}
            </select>
          </label>
        )}

        <button
          type="button"
          onClick={onToggleAutoAdvance}
          className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
            autoAdvance
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
              : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
          }`}
        >
          Auto-Advance: {autoAdvance ? 'ON' : 'OFF'}
        </button>

        {hasPrevious && (
          <button
            type="button"
            onClick={onPlayPrevious}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Play previous item (P)"
          >
            <SkipBack className="w-3.5 h-3.5" />
            <span>Prev</span>
            <kbd className="px-1 bg-slate-900 rounded text-[10px] font-mono">P</kbd>
          </button>
        )}

        {hasNext && (
          <button
            type="button"
            onClick={onPlayNext}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
            title="Play next item (N)"
          >
            <SkipForward className="w-3.5 h-3.5" />
            <span>Next</span>
            <kbd className="px-1 bg-indigo-700/80 rounded text-[10px] font-mono">N</kbd>
          </button>
        )}
      </div>
    </div>
  );
};
