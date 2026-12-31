import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { FileText, Upload, Edit3, Save, Trash2, X, Clock } from 'lucide-react';
import {
  buildLyricsTrackKey,
  findActiveLyricIndex,
  formatLyricTimestamp,
  loadTrackLyrics,
  parseLrcLyrics,
  saveTrackLyrics,
} from '../../utils/lrcParser';

interface MusicLyricsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  albumId: string;
  albumTitle: string;
  trackTitle?: string;
  currentTime?: number;
  onSeek?: (seconds: number) => void;
  embedded?: boolean;
}

export const MusicLyricsDrawer: React.FC<MusicLyricsDrawerProps> = ({
  isOpen,
  onClose,
  albumId,
  albumTitle,
  trackTitle,
  currentTime = 0,
  onSeek,
  embedded = false,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const trackKey = useMemo(
    () => buildLyricsTrackKey(albumId || albumTitle, trackTitle),
    [albumId, albumTitle, trackTitle]
  );
  const [rawLyrics, setRawLyrics] = useState<string>(() => loadTrackLyrics(trackKey));
  const [draftLyrics, setDraftLyrics] = useState<string>(rawLyrics);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeLineRef = useRef<HTMLButtonElement | HTMLDivElement | null>(null);

  useEffect(() => {
    const loaded = loadTrackLyrics(trackKey);
    setRawLyrics(loaded);
    setDraftLyrics(loaded);
    setIsEditing(false);
  }, [trackKey]);

  const parsed = useMemo(() => parseLrcLyrics(rawLyrics), [rawLyrics]);
  const activeIdx = useMemo(
    () => (parsed.isSynced ? findActiveLyricIndex(parsed.lines, currentTime) : -1),
    [parsed, currentTime]
  );

  useEffect(() => {
    if (!isOpen || isEditing || activeIdx < 0) return;
    activeLineRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [isOpen, isEditing, activeIdx]);

  const handleUploadFile = async (file: File) => {
    const text = await file.text();
    saveTrackLyrics(trackKey, text);
    setRawLyrics(text);
    setDraftLyrics(text);
    setIsEditing(false);
  };

  const handleSaveDraft = () => {
    saveTrackLyrics(trackKey, draftLyrics);
    setRawLyrics(draftLyrics);
    setIsEditing(false);
  };

  const handleClear = () => {
    saveTrackLyrics(trackKey, '');
    setRawLyrics('');
    setDraftLyrics('');
    setIsEditing(false);
  };

  const content = (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={
        embedded
          ? 'w-full bg-slate-950/95 border border-emerald-500/30 rounded-2xl shadow-2xl p-4 text-slate-100 space-y-3'
          : 'absolute right-4 bottom-20 z-50 bg-slate-950/95 backdrop-blur-2xl border border-emerald-500/35 rounded-2xl shadow-2xl shadow-emerald-950/50 p-4 w-80 sm:w-96 max-h-[65vh] flex flex-col text-slate-100 space-y-3'
      }
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
            <h4 className="font-bold text-sm truncate">Lyrics Drawer</h4>
            {parsed.isSynced && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 shrink-0">
                <Clock className="w-2.5 h-2.5" />
                LRC Synced
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {trackTitle || albumTitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors cursor-pointer shrink-0"
          title="Close Lyrics Drawer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <input
          ref={fileInputRef}
          type="file"
          accept=".lrc,.txt,text/plain"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUploadFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-medium cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Load .LRC / .TXT</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDraftLyrics(rawLyrics);
            setIsEditing((prev) => !prev);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
            isEditing
              ? 'bg-indigo-600 text-white border-indigo-400'
              : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
          }`}
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>{isEditing ? 'Cancel Edit' : rawLyrics ? 'Edit' : 'Paste Lyrics'}</span>
        </button>
        {rawLyrics && !isEditing && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 text-xs cursor-pointer whitespace-nowrap ml-auto"
            title="Clear saved lyrics"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isEditing ? (
        <div className="space-y-2.5">
          <textarea
            value={draftLyrics}
            onChange={(e) => setDraftLyrics(e.target.value)}
            rows={7}
            placeholder={'[00:12.40] First synced line\n[00:18.00] Second synced line\nOr paste plain lyrics...'}
            className="w-full rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-500 focus:outline-none p-2.5 text-xs font-mono text-slate-200 placeholder-slate-500"
          />
          <button
            type="button"
            onClick={handleSaveDraft}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Track Lyrics</span>
          </button>
        </div>
      ) : parsed.lines.length === 0 ? (
        <div className="py-6 px-3 text-center rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
          <p className="text-xs font-medium text-slate-300">No lyrics attached to this track yet.</p>
          <p className="text-[11px] text-slate-500">
            Load an .LRC file for time-synced highlight & click-to-seek, or paste plain lyrics.
          </p>
        </div>
      ) : (
        <div className="overflow-y-auto max-h-64 pr-1 space-y-1">
          {parsed.lines.map((line) => {
            const isActive = line.index === activeIdx;
            const canSeek = Boolean(onSeek && line.timeSeconds !== null);
            return canSeek ? (
              <button
                key={`${line.index}-${line.timeSeconds}`}
                ref={isActive ? (el) => { activeLineRef.current = el; } : undefined}
                type="button"
                onClick={() => {
                  if (line.timeSeconds !== null && onSeek) onSeek(line.timeSeconds);
                }}
                className={`w-full text-left flex items-baseline gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-emerald-500/20 text-emerald-200 font-semibold border border-emerald-500/40'
                    : 'text-slate-300 hover:bg-slate-900 border border-transparent'
                }`}
              >
                <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                  {formatLyricTimestamp(line.timeSeconds)}
                </span>
                <span className="leading-relaxed">{line.text}</span>
              </button>
            ) : (
              <div
                key={`${line.index}-${line.timeSeconds ?? 'plain'}`}
                ref={isActive ? (el) => { activeLineRef.current = el; } : undefined}
                className={`flex items-baseline gap-2.5 px-2.5 py-1.5 rounded-lg text-xs ${
                  isActive
                    ? 'bg-emerald-500/20 text-emerald-200 font-semibold border border-emerald-500/40'
                    : 'text-slate-300'
                }`}
              >
                {line.timeSeconds !== null && (
                  <span className="font-mono tabular-nums text-[10px] text-slate-500 shrink-0">
                    {formatLyricTimestamp(line.timeSeconds)}
                  </span>
                )}
                <span className="leading-relaxed">{line.text}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  if (embedded) {
    return isOpen ? content : null;
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="music-lyrics-drawer"
          initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 18, scale: prefersReducedMotion ? 1 : 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 14, scale: prefersReducedMotion ? 1 : 0.95 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.2 }}
        >
          {content}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
