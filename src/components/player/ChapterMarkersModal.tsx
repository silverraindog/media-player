import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { Bookmark, Trash2, X, Plus, Film, RefreshCw } from 'lucide-react';
import { resolveBackendUrl } from '../../lib/api';
import {
  isTauriEnvironment,
  getChapterBookmarksTauri,
  addChapterBookmarkTauri,
  deleteChapterBookmarkTauri,
} from '../../utils/tauriBridge';

export interface ProbeChapterItem {
  id: number;
  start_time: number;
  end_time: number;
  tags?: {
    title?: string;
    [key: string]: unknown;
  };
}

interface SavedBookmark {
  id: string;
  media_id: string;
  title: string;
  timestamp_seconds: number;
  created_at: string;
}

interface ChapterMarkersModalProps {
  isOpen: boolean;
  onClose: () => void;
  mediaId: string;
  mediaTitle: string;
  probeChapters?: ProbeChapterItem[];
  currentSeconds: number;
  onSeek: (seconds: number) => void;
}

const formatTime = (secs: number): string => {
  if (!Number.isFinite(secs) || secs < 0) return '00:00';
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = Math.floor(secs % 60);
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${remSecs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${remSecs.toString().padStart(2, '0')}`;
};

export const ChapterMarkersModal: React.FC<ChapterMarkersModalProps> = ({
  isOpen,
  onClose,
  mediaId,
  mediaTitle,
  probeChapters = [],
  currentSeconds,
  onSeek,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [bookmarks, setBookmarks] = useState<SavedBookmark[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');

  const fetchBookmarks = useCallback(async () => {
    if (!mediaId) return;
    setLoading(true);
    setError(null);
    try {
      if (isTauriEnvironment()) {
        const tauriBookmarks = await getChapterBookmarksTauri(mediaId);
        if (tauriBookmarks) {
          setBookmarks(tauriBookmarks);
          return;
        }
      }
      const res = await fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}/bookmarks`));
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setBookmarks(Array.isArray(data.bookmarks) ? data.bookmarks : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bookmarks');
    } finally {
      setLoading(false);
    }
  }, [mediaId]);

  useEffect(() => {
    if (isOpen) {
      void fetchBookmarks();
    }
  }, [isOpen, fetchBookmarks]);

  const handleAddBookmark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !mediaId) return;
    setSaving(true);
    setError(null);
    try {
      const ts = Math.max(0, Math.floor(currentSeconds));
      if (isTauriEnvironment()) {
        const created = await addChapterBookmarkTauri(mediaId, newTitle.trim(), ts);
        if (created) {
          setBookmarks((prev) =>
            [...prev, created].sort((a, b) => a.timestamp_seconds - b.timestamp_seconds)
          );
          setNewTitle('');
          return;
        }
      }
      const res = await fetch(resolveBackendUrl(`/api/media/settings/${encodeURIComponent(mediaId)}/bookmarks`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          timestampSeconds: ts,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.bookmark) {
        setBookmarks((prev) =>
          [...prev, data.bookmark as SavedBookmark].sort((a, b) => a.timestamp_seconds - b.timestamp_seconds)
        );
      }
      setNewTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bookmark');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBookmark = async (bookmarkId: string) => {
    if (!mediaId) return;
    setError(null);
    try {
      if (isTauriEnvironment()) {
        const deleted = await deleteChapterBookmarkTauri(mediaId, bookmarkId);
        if (deleted) {
          setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
          return;
        }
      }
      const res = await fetch(
        resolveBackendUrl(
          `/api/media/settings/${encodeURIComponent(mediaId)}/bookmarks/${encodeURIComponent(bookmarkId)}`
        ),
        { method: 'DELETE' }
      );
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bookmark');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="chapters-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <motion.div
            key="chapters-dialog"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.94, y: prefersReducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.95, y: prefersReducedMotion ? 0 : 10 }}
            transition={{ duration: prefersReducedMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 text-slate-100"
          >
            <div className="flex justify-between items-start gap-3">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Bookmark className="w-4 h-4 text-indigo-400" />
                  <span>Chapters &amp; Bookmarks</span>
                </h3>
                <p className="text-slate-400 text-xs mt-0.5 truncate max-w-xs">{mediaTitle}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-800 transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="p-2.5 bg-rose-950/50 border border-rose-700/50 rounded-xl text-rose-300 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleAddBookmark} className="space-y-2.5 bg-slate-950 p-4 rounded-xl border border-slate-800">
              <label className="text-xs font-medium text-slate-300 block">
                Save Bookmark at Current Time ({formatTime(currentSeconds)})
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Scene note (e.g. Rooftop Chase)"
                  maxLength={120}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-indigo-500"
                />
                <motion.button
                  type="submit"
                  whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                  disabled={saving || !newTitle.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>Save</span>
                </motion.button>
              </div>
            </form>

            <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center justify-between">
                  <span>Saved Bookmarks ({bookmarks.length})</span>
                  {loading && <RefreshCw className="w-3 h-3 animate-spin text-indigo-400" />}
                </div>
                {bookmarks.length === 0 && !loading ? (
                  <p className="text-xs text-slate-500 bg-slate-950/60 border border-slate-800/80 rounded-xl px-3 py-3">
                    No saved bookmarks for this title yet.
                  </p>
                ) : (
                  bookmarks.map((bm) => {
                    const isCurrent = Math.abs(currentSeconds - bm.timestamp_seconds) < 5;
                    return (
                      <div
                        key={bm.id}
                        className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition-colors ${
                          isCurrent
                            ? 'bg-indigo-950/50 border-indigo-500 text-white'
                            : 'bg-slate-800/40 border-slate-800 text-slate-300 hover:bg-slate-800/80'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSeek(bm.timestamp_seconds);
                            onClose();
                          }}
                          className="flex-1 flex items-center gap-3 text-left cursor-pointer"
                        >
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-950 text-indigo-300 border border-slate-700 shrink-0">
                            {formatTime(bm.timestamp_seconds)}
                          </span>
                          <span className="text-sm font-medium truncate">{bm.title}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBookmark(bm.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer"
                          title="Delete bookmark"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Film className="w-3 h-3 text-emerald-400" />
                  <span>Embedded File Chapters ({probeChapters.length})</span>
                </div>
                {probeChapters.length === 0 ? (
                  <p className="text-xs text-slate-500 bg-slate-950/60 border border-slate-800/80 rounded-xl px-3 py-3">
                    No embedded chapters reported by ffprobe for this media file.
                  </p>
                ) : (
                  probeChapters.map((ch) => {
                    const isCurrent = currentSeconds >= ch.start_time && currentSeconds < ch.end_time;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => {
                          onSeek(ch.start_time);
                          onClose();
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-emerald-950/40 border-emerald-500/70 text-white'
                            : 'bg-slate-800/40 border-slate-800 text-slate-300 hover:bg-slate-800/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-950 text-emerald-300 border border-slate-700 shrink-0">
                            {formatTime(ch.start_time)}
                          </span>
                          <span className="text-sm font-medium truncate">
                            {String(ch.tags?.title || `Chapter ${ch.id + 1}`)}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 shrink-0 ml-2">Jump</span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
