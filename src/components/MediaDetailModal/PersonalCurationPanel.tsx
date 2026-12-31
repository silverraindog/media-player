import React, { useEffect, useState } from 'react';
import { Star, Tag, StickyNote, Plus, X, Check, AlertCircle } from 'lucide-react';
import {
  clampUserRating,
  normalizeCustomTags,
  sanitizePersonalNotes,
} from '../../utils/mediaCurationHelpers';
import { setPersonalCurationEntry } from '../../utils/personalCurationStore';

interface PersonalCurationPanelProps {
  mediaId: string;
}

export const PersonalCurationPanel: React.FC<PersonalCurationPanelProps> = ({ mediaId }) => {
  const [userRating, setUserRating] = useState(0);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [personalNotes, setPersonalNotes] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!mediaId) return;
    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    fetch(`/api/media/settings/${encodeURIComponent(mediaId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const s = data?.settings;
        if (s) {
          const loadedRating = clampUserRating(s.user_rating ?? 0);
          const loadedTags = normalizeCustomTags(s.custom_tags ?? []);
          const loadedNotes = sanitizePersonalNotes(s.personal_notes ?? '');
          setUserRating(loadedRating);
          setCustomTags(loadedTags);
          setPersonalNotes(loadedNotes);
          setPersonalCurationEntry(mediaId, {
            userRating: loadedRating,
            customTags: loadedTags,
            personalNotes: loadedNotes,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMsg('Offline or unable to load saved personal notes.');
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  const persistCuration = async (nextRating: number, nextTags: string[], nextNotes: string) => {
    setIsSaving(true);
    setErrorMsg(null);
    const cleanRating = clampUserRating(nextRating);
    const cleanTags = normalizeCustomTags(nextTags);
    const cleanNotes = sanitizePersonalNotes(nextNotes);
    try {
      const res = await fetch(`/api/media/settings/${encodeURIComponent(mediaId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userRating: cleanRating,
          customTags: cleanTags,
          personalNotes: cleanNotes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `Failed to save (HTTP ${res.status})`);
      }
      setPersonalCurationEntry(mediaId, {
        userRating: cleanRating,
        customTags: cleanTags,
        personalNotes: cleanNotes,
      });
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save personal rating or notes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetRating = (val: number) => {
    const next = userRating === val ? 0 : val;
    setUserRating(next);
    void persistCuration(next, customTags, personalNotes);
  };

  const handleAddTag = () => {
    const trimmed = tagInput.trim();
    if (!trimmed) return;
    const next = normalizeCustomTags([...customTags, trimmed]);
    setCustomTags(next);
    setTagInput('');
    void persistCuration(userRating, next, personalNotes);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const next = customTags.filter((t) => t !== tagToRemove);
    setCustomTags(next);
    void persistCuration(userRating, next, personalNotes);
  };

  return (
    <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <Star className="w-3.5 h-3.5 text-amber-400" />
          <span>Personal Rating, Tags &amp; Notes</span>
        </span>
        <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1">
          {isLoading ? (
            'Loading…'
          ) : isSaving ? (
            'Saving…'
          ) : savedNotice ? (
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <Check className="w-3 h-3" /> Saved to SQLite
            </span>
          ) : null}
        </span>
      </div>

      {errorMsg && (
        <div className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-500/30 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Rating 1-10 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-400 mr-1">Your Score:</span>
        {Array.from({ length: 10 }, (_, idx) => idx + 1).map((score) => {
          const active = score <= userRating;
          return (
            <button
              key={score}
              type="button"
              onClick={() => handleSetRating(score)}
              className={`w-6 h-6 rounded-md text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-amber-500/90 border-amber-400 text-slate-950'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-amber-300 hover:border-amber-500/40'
              }`}
              title={`Rate ${score}/10`}
            >
              {score}
            </button>
          );
        })}
        {userRating > 0 && (
          <button
            type="button"
            onClick={() => handleSetRating(0)}
            className="text-[11px] text-slate-500 hover:text-slate-300 ml-1 cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Custom Tags */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Tag className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          {customTags.length === 0 ? (
            <span className="text-[11px] text-slate-500">No personal tags yet</span>
          ) : (
            customTags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-950/70 border border-indigo-500/30 text-indigo-200 text-[11px]"
              >
                <span>{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-indigo-300 hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={tagInput}
            maxLength={32}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder="Add tag (e.g. Comfort Watch, Demo Disc, 4K Reference)…"
            className="flex-1 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            onClick={handleAddTag}
            disabled={!tagInput.trim() || isSaving}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Private Notes */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <StickyNote className="w-3.5 h-3.5 text-cyan-400" />
            Private Notes
          </span>
          <span className="font-mono text-[10px] text-slate-500">{personalNotes.length}/2000</span>
        </div>
        <textarea
          rows={2}
          maxLength={2000}
          value={personalNotes}
          onChange={(e) => setPersonalNotes(e.target.value)}
          onBlur={() => void persistCuration(userRating, customTags, personalNotes)}
          placeholder="Add viewing notes, audio track reminders, or family recommendations…"
          className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500 resize-y"
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void persistCuration(userRating, customTags, personalNotes)}
            disabled={isSaving}
            className="px-3 py-1 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-white text-[11px] font-semibold disabled:opacity-40 cursor-pointer"
          >
            Save Notes
          </button>
        </div>
      </div>
    </div>
  );
};
