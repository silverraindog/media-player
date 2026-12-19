/// <reference lib="webworker" />

export interface WorkerSearchableItem {
  id: string;
  title: string;
  originalTitle?: string;
  year?: number;
  type: 'movie' | 'series' | 'album';
  overview?: string;
  posterUrl?: string;
  genres?: string[];
  rating?: number;
  status?: string;
  path?: string;
  folderPath?: string;
  recommendedFolderStructure?: string;
}

export interface WorkerSearchMatch {
  id: string;
  confidence: number;
  item: WorkerSearchableItem;
}

export interface WorkerDefectFlags {
  id: string;
  inUnsorted: boolean;
  missingSyn: boolean;
  missingArt: boolean;
  missingGen: boolean;
  isUncategorized: boolean;
}

export interface WorkerBatchResultInput {
  originalInput?: string;
  title?: string;
  genres?: string[];
  year?: number;
  rating?: number;
  overview?: string;
  posterUrl?: string;
}

export interface WorkerBatchLibraryKey {
  id: string;
  title: string;
}

export type MetadataSearchWorkerRequest =
  | { type: 'INDEX_BEGIN'; generation: number; replace: boolean }
  | { type: 'INDEX_CHUNK'; generation: number; items: WorkerSearchableItem[] }
  | { type: 'INDEX_COMMIT'; generation: number }
  | {
      type: 'SEARCH';
      requestId: number;
      query: string;
      preferredType?: 'movie' | 'series' | 'album' | 'all';
      maxResults?: number;
    }
  | { type: 'CANCEL_SEARCH'; requestId: number }
  | {
      type: 'MATCH_BATCH_RESULTS';
      requestId: number;
      libraryKeys: WorkerBatchLibraryKey[];
      results: WorkerBatchResultInput[];
    }
  | {
      type: 'CLASSIFY_DEFECTS';
      requestId: number;
      items: WorkerSearchableItem[];
      chunkSize?: number;
    };

export type MetadataSearchWorkerResponse =
  | { type: 'INDEX_PROGRESS'; generation: number; indexedCount: number }
  | { type: 'INDEX_READY'; generation: number; totalIndexed: number; durationMs: number }
  | { type: 'SEARCH_RESULT'; requestId: number; matches: WorkerSearchMatch[]; durationMs: number }
  | {
      type: 'MATCH_BATCH_RESULT';
      requestId: number;
      matched: Array<{ id: string; resultIndex: number }>;
      durationMs: number;
    }
  | {
      type: 'DEFECTS_CHUNK';
      requestId: number;
      flags: WorkerDefectFlags[];
      processed: number;
      total: number;
    }
  | {
      type: 'DEFECTS_COMPLETE';
      requestId: number;
      total: number;
      durationMs: number;
    }
  | { type: 'ERROR'; requestId?: number; error: string };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

const GENERIC_GENRE_TOKENS = new Set([
  'imported',
  'imported media',
  'uncategorized',
  'unclassified',
  'file',
  'series',
  'feature film',
  'audio album',
  'lossless audio',
  'music',
  'pending',
  'draft',
]);

const GENERIC_FALLBACK_POSTER_IDS = [
  'photo-1489599849927-2ee91cede3ba',
  'photo-1522869635100-9f4c5e86aa37',
  'photo-1536440136628-849c177e76a1',
];

const UNSORTED_FOLDER_REGEX =
  /(?:^|[\\/])(sort|unsorted|in[\s._-]?flight|downloads?|incoming|temp|staging|scratch|misc)(?:[\\/]|$)/i;

interface IndexedEntry {
  key: string;
  item: WorkerSearchableItem;
  titleLower: string;
}

let activeIndexGeneration = 0;
let stagingMap: Map<string, IndexedEntry> | null = null;
let committedEntries: IndexedEntry[] = [];
let committedKeys = new Set<string>();
let indexStartedAt = 0;

let latestSearchRequestId = 0;
const cancelledSearchIds = new Set<number>();

function normalizeQuery(raw: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\[\s*(?:2160p|1080p|720p|480p|4k|uhd|hdr|dvd|bluray|remux)[^\]]*\]/gi, ' ')
    .replace(/\b(?:2160p|1080p|720p|480p|4k|uhd|hdr10\+?|hdr|dvdrip|bluray|web-?dl|remux|x264|x265|hevc|aac|dts|ddp5\.1|atmos)\b/gi, ' ')
    .replace(/\b(?:season|staffel|saison|series|s)\s*\d+/gi, ' ')
    .replace(/\b(?:e|ep|episode)\s*\d+/gi, ' ')
    .replace(/\b(?:proper|repack|internal|unrated|extended|directors\.cut|remastered)\b/gi, ' ')
    .replace(/[\._\-+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function calculateSimilarity(s1: string, s2: string): number {
  const l1 = s1.length;
  const l2 = s2.length;
  if (l1 === 0 && l2 === 0) return 1.0;
  if (l1 === 0 || l2 === 0) return 0;

  const longer = l1 > l2 ? s1 : s2;
  const shorter = l1 > l2 ? s2 : s1;
  const longerLength = longer.length;
  const shorterLength = shorter.length;

  if (longer.includes(shorter)) {
    return Math.min(1.0, 0.7 + (shorterLength / longerLength) * 0.3);
  }
  if (shorterLength / longerLength <= 0.55) {
    return 0;
  }

  const costs = new Array<number>(shorterLength + 1);
  for (let i = 0; i <= longerLength; i++) {
    let lastValue = i;
    for (let j = 0; j <= shorterLength; j++) {
      if (i === 0) {
        costs[j] = j;
      } else if (j > 0) {
        let newValue = costs[j - 1];
        if (longer.charCodeAt(i - 1) !== shorter.charCodeAt(j - 1)) {
          newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
        }
        costs[j - 1] = lastValue;
        lastValue = newValue;
      }
    }
    if (i > 0) costs[shorterLength] = lastValue;
  }
  return (longerLength - costs[shorterLength]) / longerLength;
}

function isImportedOrUnverified(m: WorkerSearchableItem): boolean {
  const id = String(m.id || '').toLowerCase();
  const st = String(m.status || '').toLowerCase();
  return (
    st === 'pending' ||
    st === 'draft' ||
    st === 'uncategorized' ||
    st === 'unmatched' ||
    id.startsWith('imported-') ||
    id.startsWith('batch-imported-') ||
    id.startsWith('samba-')
  );
}

function computeDefectFlags(m: WorkerSearchableItem): WorkerDefectFlags {
  const overviewText = (m.overview || '').trim();
  const overviewLower = overviewText.toLowerCase();
  const missingSyn =
    !overviewText ||
    overviewLower.includes('placeholder') ||
    overviewLower.includes('no synopsis') ||
    overviewLower.includes('no overview') ||
    (m.status !== 'categorized' &&
      (overviewLower.includes('cataloged from samba network storage') ||
        overviewLower.includes('imported via batch renamer') ||
        overviewLower.includes('catalog record')));

  const url = (m.posterUrl || '').trim();
  const unverified = isImportedOrUnverified(m);
  const missingArt =
    !url ||
    url.startsWith('data:image/svg+xml') ||
    (m.status !== 'categorized' &&
      unverified &&
      (GENERIC_FALLBACK_POSTER_IDS.some((pid) => url.includes(pid)) ||
        url.includes('photo-1514525253161-7a46d19cd819')));

  const st = String(m.status || '').toLowerCase();
  let missingGen = false;
  if (!(m.status === 'categorized' && Array.isArray(m.genres) && m.genres.length > 0)) {
    if (st === 'pending' || st === 'draft' || st === 'uncategorized' || st === 'unmatched') {
      missingGen = true;
    } else if (!Array.isArray(m.genres) || m.genres.length === 0) {
      missingGen = true;
    } else {
      missingGen = !m.genres.some((g) => !GENERIC_GENRE_TOKENS.has(String(g || '').trim().toLowerCase()));
    }
  }

  const inUnsorted =
    (m.path ? UNSORTED_FOLDER_REGEX.test(m.path) : false) ||
    (m.folderPath ? UNSORTED_FOLDER_REGEX.test(m.folderPath) : false) ||
    (m.recommendedFolderStructure ? UNSORTED_FOLDER_REGEX.test(m.recommendedFolderStructure) : false);

  const isUncategorized =
    missingSyn ||
    missingArt ||
    missingGen ||
    (inUnsorted && m.status !== 'categorized') ||
    (unverified && m.status !== 'categorized');

  return {
    id: m.id,
    inUnsorted,
    missingSyn,
    missingArt,
    missingGen,
    isUncategorized,
  };
}

function runChunkedSearch(
  requestId: number,
  query: string,
  preferredType: 'movie' | 'series' | 'album' | 'all',
  maxResults: number
): void {
  const startedAt = performance.now();
  const normalized = normalizeQuery(query);
  if (!normalized || committedEntries.length === 0) {
    ctx.postMessage({
      type: 'SEARCH_RESULT',
      requestId,
      matches: [],
      durationMs: Math.round(performance.now() - startedAt),
    } satisfies MetadataSearchWorkerResponse);
    return;
  }

  const seenTitles = new Set<string>();
  const matches: WorkerSearchMatch[] = [];
  const fuzzyCandidates: IndexedEntry[] = [];
  const normLen = normalized.length;
  let directHits = 0;

  const CHUNK_SIZE = 400;
  let cursor = 0;

  const processDirectChunk = () => {
    if (cancelledSearchIds.has(requestId) || requestId !== latestSearchRequestId) {
      cancelledSearchIds.delete(requestId);
      return;
    }

    const end = Math.min(committedEntries.length, cursor + CHUNK_SIZE);
    for (let i = cursor; i < end; i++) {
      const entry = committedEntries[i];
      if (preferredType !== 'all' && entry.item.type !== preferredType) {
        continue;
      }

      if (entry.key === normalized) {
        if (!seenTitles.has(entry.titleLower)) {
          seenTitles.add(entry.titleLower);
          directHits++;
          matches.push({ id: entry.item.id, confidence: 100, item: entry.item });
        }
      } else if (
        normLen >= 2 &&
        (entry.key.includes(normalized) || (entry.key.length >= 2 && normalized.includes(entry.key)))
      ) {
        if (!seenTitles.has(entry.titleLower)) {
          seenTitles.add(entry.titleLower);
          directHits++;
          const longerLen = Math.max(normLen, entry.key.length);
          const shorterLen = Math.min(normLen, entry.key.length);
          const sim = Math.min(1.0, 0.7 + (shorterLen / longerLen) * 0.3);
          matches.push({ id: entry.item.id, confidence: Math.round(sim * 100), item: entry.item });
        }
      } else if (
        directHits < maxResults &&
        normLen >= 3 &&
        normLen <= 40 &&
        fuzzyCandidates.length < 400 &&
        Math.min(normLen, entry.key.length) / Math.max(normLen, entry.key.length) > 0.55
      ) {
        fuzzyCandidates.push(entry);
      }

      if (directHits >= maxResults * 2) {
        cursor = committedEntries.length;
        break;
      }
    }

    cursor = end;
    if (cursor < committedEntries.length && directHits < maxResults * 2) {
      setTimeout(processDirectChunk, 0);
      return;
    }

    // Fuzzy phase only when direct hits are fewer than maxResults
    if (directHits < maxResults && fuzzyCandidates.length > 0) {
      let fuzzyCursor = 0;
      const processFuzzyChunk = () => {
        if (cancelledSearchIds.has(requestId) || requestId !== latestSearchRequestId) {
          cancelledSearchIds.delete(requestId);
          return;
        }
        const fuzzyEnd = Math.min(fuzzyCandidates.length, fuzzyCursor + 80);
        for (let i = fuzzyCursor; i < fuzzyEnd; i++) {
          const entry = fuzzyCandidates[i];
          const sim = calculateSimilarity(normalized, entry.key);
          if (sim > 0.55 && !seenTitles.has(entry.titleLower)) {
            seenTitles.add(entry.titleLower);
            matches.push({ id: entry.item.id, confidence: Math.round(sim * 100), item: entry.item });
          }
        }
        fuzzyCursor = fuzzyEnd;
        if (fuzzyCursor < fuzzyCandidates.length) {
          setTimeout(processFuzzyChunk, 0);
          return;
        }
        matches.sort((a, b) => b.confidence - a.confidence);
        ctx.postMessage({
          type: 'SEARCH_RESULT',
          requestId,
          matches: matches.slice(0, maxResults),
          durationMs: Math.round(performance.now() - startedAt),
        } satisfies MetadataSearchWorkerResponse);
      };
      setTimeout(processFuzzyChunk, 0);
      return;
    }

    matches.sort((a, b) => b.confidence - a.confidence);
    ctx.postMessage({
      type: 'SEARCH_RESULT',
      requestId,
      matches: matches.slice(0, maxResults),
      durationMs: Math.round(performance.now() - startedAt),
    } satisfies MetadataSearchWorkerResponse);
  };

  processDirectChunk();
}

function runChunkedDefectClassification(
  requestId: number,
  items: WorkerSearchableItem[],
  chunkSize: number
): void {
  const startedAt = performance.now();
  const safeChunkSize = Math.max(100, Math.min(1000, chunkSize));
  let cursor = 0;

  const step = () => {
    const end = Math.min(items.length, cursor + safeChunkSize);
    const flags: WorkerDefectFlags[] = [];
    for (let i = cursor; i < end; i++) {
      flags.push(computeDefectFlags(items[i]));
    }
    cursor = end;
    ctx.postMessage({
      type: 'DEFECTS_CHUNK',
      requestId,
      flags,
      processed: cursor,
      total: items.length,
    } satisfies MetadataSearchWorkerResponse);

    if (cursor < items.length) {
      setTimeout(step, 0);
    } else {
      ctx.postMessage({
        type: 'DEFECTS_COMPLETE',
        requestId,
        total: items.length,
        durationMs: Math.round(performance.now() - startedAt),
      } satisfies MetadataSearchWorkerResponse);
    }
  };

  step();
}

ctx.onmessage = (event: MessageEvent<MetadataSearchWorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  try {
    switch (msg.type) {
      case 'INDEX_BEGIN': {
        activeIndexGeneration = msg.generation;
        indexStartedAt = performance.now();
        stagingMap = new Map<string, IndexedEntry>();
        if (!msg.replace) {
          for (let i = 0; i < committedEntries.length; i++) {
            const e = committedEntries[i];
            stagingMap.set(e.key, e);
          }
        }
        break;
      }

      case 'INDEX_CHUNK': {
        if (msg.generation !== activeIndexGeneration || !stagingMap) return;
        const items = msg.items;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (!item || !item.title) continue;
          const titleLower = item.title.toLowerCase();
          stagingMap.set(titleLower, { key: titleLower, item, titleLower });
          if (item.originalTitle) {
            const origLower = item.originalTitle.toLowerCase();
            if (!stagingMap.has(origLower)) {
              stagingMap.set(origLower, { key: origLower, item, titleLower });
            }
          }
        }
        ctx.postMessage({
          type: 'INDEX_PROGRESS',
          generation: msg.generation,
          indexedCount: stagingMap.size,
        } satisfies MetadataSearchWorkerResponse);
        break;
      }

      case 'INDEX_COMMIT': {
        if (msg.generation !== activeIndexGeneration || !stagingMap) return;
        committedEntries = Array.from(stagingMap.values());
        committedKeys = new Set(stagingMap.keys());
        stagingMap = null;
        void committedKeys;
        ctx.postMessage({
          type: 'INDEX_READY',
          generation: msg.generation,
          totalIndexed: committedEntries.length,
          durationMs: Math.round(performance.now() - indexStartedAt),
        } satisfies MetadataSearchWorkerResponse);
        break;
      }

      case 'CANCEL_SEARCH': {
        cancelledSearchIds.add(msg.requestId);
        break;
      }

      case 'SEARCH': {
        latestSearchRequestId = msg.requestId;
        runChunkedSearch(
          msg.requestId,
          msg.query,
          msg.preferredType || 'all',
          msg.maxResults || 10
        );
        break;
      }

      case 'MATCH_BATCH_RESULTS': {
        const startedAt = performance.now();
        const byTitleLower = new Map<string, string>();
        for (let i = 0; i < msg.libraryKeys.length; i++) {
          const entry = msg.libraryKeys[i];
          const key = (entry.title || '').toLowerCase();
          if (key && !byTitleLower.has(key)) {
            byTitleLower.set(key, entry.id);
          }
        }
        const matched: Array<{ id: string; resultIndex: number }> = [];
        for (let i = 0; i < msg.results.length; i++) {
          const resItem = msg.results[i];
          const matchKey = (resItem.originalInput || resItem.title || '').toLowerCase();
          const matchedId = byTitleLower.get(matchKey);
          if (matchedId) {
            matched.push({ id: matchedId, resultIndex: i });
          }
        }
        ctx.postMessage({
          type: 'MATCH_BATCH_RESULT',
          requestId: msg.requestId,
          matched,
          durationMs: Math.round(performance.now() - startedAt),
        } satisfies MetadataSearchWorkerResponse);
        break;
      }

      case 'CLASSIFY_DEFECTS': {
        runChunkedDefectClassification(msg.requestId, msg.items, msg.chunkSize || 250);
        break;
      }
    }
  } catch (err: any) {
    ctx.postMessage({
      type: 'ERROR',
      requestId: 'requestId' in msg ? msg.requestId : undefined,
      error: err?.message || String(err),
    } satisfies MetadataSearchWorkerResponse);
  }
};
