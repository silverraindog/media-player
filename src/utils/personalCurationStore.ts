import { useEffect, useState } from 'react';
import {
  clampUserRating,
  normalizeCustomTags,
  sanitizePersonalNotes,
  type PersonalCurationData,
} from './mediaCurationHelpers';

type Listener = (map: Record<string, PersonalCurationData>) => void;

let curationMapState: Record<string, PersonalCurationData> = {};
let hasFetched = false;
let fetchInFlight: Promise<void> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  const snapshot = curationMapState;
  listeners.forEach((listener) => listener(snapshot));
}

export function getPersonalCurationSnapshot(): Record<string, PersonalCurationData> {
  return curationMapState;
}

export function setPersonalCurationEntry(mediaId: string, entry: PersonalCurationData): void {
  if (!mediaId) return;
  const normalized: PersonalCurationData = {
    userRating: clampUserRating(entry.userRating),
    customTags: normalizeCustomTags(entry.customTags),
    personalNotes: sanitizePersonalNotes(entry.personalNotes),
  };
  const isEmpty =
    normalized.userRating === 0 &&
    normalized.customTags.length === 0 &&
    normalized.personalNotes.length === 0;

  if (isEmpty) {
    if (!(mediaId in curationMapState)) return;
    const next = { ...curationMapState };
    delete next[mediaId];
    curationMapState = next;
  } else {
    curationMapState = {
      ...curationMapState,
      [mediaId]: normalized,
    };
  }
  emit();
}

export async function refreshPersonalCurationMap(force = false): Promise<void> {
  if (typeof fetch === 'undefined') return;
  if (hasFetched && !force) return;
  if (fetchInFlight) return fetchInFlight;

  fetchInFlight = (async () => {
    try {
      const res = await fetch('/api/media/curation/all');
      if (!res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.success && data.curation && typeof data.curation === 'object') {
        const cleaned: Record<string, PersonalCurationData> = {};
        for (const [id, raw] of Object.entries(data.curation as Record<string, Partial<PersonalCurationData>>)) {
          if (!raw) continue;
          cleaned[id] = {
            userRating: clampUserRating(raw.userRating ?? 0),
            customTags: normalizeCustomTags(raw.customTags ?? []),
            personalNotes: sanitizePersonalNotes(raw.personalNotes ?? ''),
          };
        }
        curationMapState = cleaned;
        hasFetched = true;
        emit();
      }
    } catch {
      // Ignore offline/startup errors gracefully
    } finally {
      fetchInFlight = null;
    }
  })();

  return fetchInFlight;
}

export function extractUniquePersonalTags(
  map: Record<string, PersonalCurationData>
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const entry of Object.values(map)) {
    for (const tag of entry.customTags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));
}

export function usePersonalCurationMap(): Record<string, PersonalCurationData> {
  const [map, setMap] = useState<Record<string, PersonalCurationData>>(() => curationMapState);

  useEffect(() => {
    listeners.add(setMap);
    void refreshPersonalCurationMap(false);
    return () => {
      listeners.delete(setMap);
    };
  }, []);

  return map;
}
