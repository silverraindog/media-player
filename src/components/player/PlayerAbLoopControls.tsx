import React, { useState } from 'react';
import { Camera, Repeat2, X, Check } from 'lucide-react';
import {
  type AbLoopState,
  captureVideoFramePng,
  formatAbTimestamp,
  setAbPointA,
  setAbPointB,
  EMPTY_AB_LOOP,
} from '../../utils/abLoopAndCapture';

interface PlayerAbLoopControlsProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  mediaTitle: string;
  currentTime: number;
  duration: number;
  abLoop: AbLoopState;
  onChangeAbLoop: (next: AbLoopState) => void;
  compact?: boolean;
}

export const PlayerAbLoopControls: React.FC<PlayerAbLoopControlsProps> = ({
  videoRef,
  mediaTitle,
  currentTime,
  duration,
  abLoop,
  onChangeAbLoop,
  compact = false,
}) => {
  const [captureNotice, setCaptureNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const handleCapture = () => {
    const result = captureVideoFramePng(videoRef.current, mediaTitle);
    if (result.ok) {
      setCaptureNotice({ ok: true, text: 'Saved PNG' });
    } else {
      setCaptureNotice({ ok: false, text: 'error' in result ? result.error : 'Unable to capture frame.' });
    }
    window.setTimeout(() => setCaptureNotice(null), 2600);
  };

  const hasAnyPoint = abLoop.pointA !== null || abLoop.pointB !== null;

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <div className="inline-flex items-center rounded-lg bg-slate-800/90 border border-slate-700/80 overflow-hidden text-[11px] font-mono">
        <button
          type="button"
          onClick={() => onChangeAbLoop(setAbPointA(abLoop, currentTime, duration))}
          className={`px-2 py-1 transition-colors cursor-pointer ${
            abLoop.pointA !== null
              ? 'bg-amber-600/80 text-white font-semibold'
              : 'text-slate-300 hover:bg-slate-700 hover:text-white'
          }`}
          title="Set A-B loop start point at current timestamp"
        >
          A{abLoop.pointA !== null && !compact ? `: ${formatAbTimestamp(abLoop.pointA)}` : ''}
        </button>
        <button
          type="button"
          onClick={() => onChangeAbLoop(setAbPointB(abLoop, currentTime, duration))}
          className={`px-2 py-1 border-l border-slate-700/80 transition-colors cursor-pointer ${
            abLoop.pointB !== null
              ? 'bg-emerald-600/80 text-white font-semibold'
              : 'text-slate-300 hover:bg-slate-700 hover:text-white'
          }`}
          title="Set A-B loop end point at current timestamp"
        >
          B{abLoop.pointB !== null && !compact ? `: ${formatAbTimestamp(abLoop.pointB)}` : ''}
        </button>
        {abLoop.enabled && (
          <button
            type="button"
            onClick={() => onChangeAbLoop({ ...abLoop, enabled: false })}
            className="px-1.5 py-1 border-l border-slate-700/80 text-emerald-300 hover:bg-slate-700 cursor-pointer"
            title="Loop active — click to pause loop"
          >
            <Repeat2 className="w-3 h-3" />
          </button>
        )}
        {hasAnyPoint && (
          <button
            type="button"
            onClick={() => onChangeAbLoop(EMPTY_AB_LOOP)}
            className="px-1.5 py-1 border-l border-slate-700/80 text-slate-400 hover:text-rose-300 hover:bg-slate-700 cursor-pointer"
            title="Clear A-B loop"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={handleCapture}
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium text-xs transition-colors cursor-pointer ${
          captureNotice
            ? captureNotice.ok
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600/90 text-white'
            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
        title={captureNotice?.text || 'Capture current video frame as PNG screenshot'}
      >
        {captureNotice?.ok ? <Check className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
        {!compact && <span>{captureNotice ? captureNotice.text : 'Snapshot'}</span>}
      </button>
    </div>
  );
};
