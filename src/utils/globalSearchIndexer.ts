import { MediaMetadata, MediaType, SambaShareNode, SeasonMetadata } from '../types';
import { buildLocalPosterDataUri, buildLocalFanartDataUri } from './artworkFallback';
import { CURATED_MEDIA_DATABASE } from '../data/curatedMedia';
import { resolveMediaWithFallback } from './clientMediaResolver';
import { metadataSearchWorkerClient } from '../services/metadataSearchWorkerClient';

export interface SmartSearchSuggestion {
  id: string;
  title: string;
  originalTitle?: string;
  year?: number;
  type: MediaType;
  confidence: number; // 0 - 100
  source: 'TVMaze' | 'TMDB' | 'iTunes' | 'Encyclopedic Vault' | 'Alias Match';
  overview?: string;
  posterUrl?: string;
  genres?: string[];
  rating?: number;
  matchedAlias?: string;
  preloadedMetadata?: MediaMetadata;
}

export interface IndexerTelemetry {
  status: 'idle' | 'indexing' | 'ready';
  totalIndexedItems: number;
  totalAliases: number;
  lastIndexedAt: number;
  lastQueryTimeMs: number;
  activeSources: string[];
}

// Common industry alias and abbreviation mappings
const COMMON_ALIASES: Record<string, { canonical: string; year?: number; type: MediaType }> = {
  '24': { canonical: '24', year: 2001, type: 'series' },
  'twenty four': { canonical: '24', year: 2001, type: 'series' },
  'jack bauer': { canonical: '24', year: 2001, type: 'series' },
  '24 lad': { canonical: '24: Live Another Day', year: 2014, type: 'series' },
  '24 live another day': { canonical: '24: Live Another Day', year: 2014, type: 'series' },
  '24 legacy': { canonical: '24: Legacy', year: 2017, type: 'series' },
  'bsg': { canonical: 'Battlestar Galactica', year: 2004, type: 'series' },
  'battlestar': { canonical: 'Battlestar Galactica', year: 2004, type: 'series' },
  'battlestar galactica 2004': { canonical: 'Battlestar Galactica', year: 2004, type: 'series' },
  'battlestar galactica 1978': { canonical: 'Battlestar Galactica (1978)', year: 1978, type: 'series' },
  'caprica': { canonical: 'Caprica', year: 2010, type: 'series' },
  'got': { canonical: 'Game of Thrones', year: 2011, type: 'series' },
  'game of thrones': { canonical: 'Game of Thrones', year: 2011, type: 'series' },
  'hotd': { canonical: 'House of the Dragon', year: 2022, type: 'series' },
  'house of the dragon': { canonical: 'House of the Dragon', year: 2022, type: 'series' },
  'bb': { canonical: 'Breaking Bad', year: 2008, type: 'series' },
  'breaking bad': { canonical: 'Breaking Bad', year: 2008, type: 'series' },
  'bcs': { canonical: 'Better Call Saul', year: 2015, type: 'series' },
  'better call saul': { canonical: 'Better Call Saul', year: 2015, type: 'series' },
  'twd': { canonical: 'The Walking Dead', year: 2010, type: 'series' },
  'the walking dead': { canonical: 'The Walking Dead', year: 2010, type: 'series' },
  'ftwd': { canonical: 'Fear the Walking Dead', year: 2015, type: 'series' },
  'lotr': { canonical: 'The Lord of the Rings', year: 2001, type: 'movie' },
  'lord of the rings': { canonical: 'The Lord of the Rings', year: 2001, type: 'movie' },
  'sw': { canonical: 'Star Wars', year: 1977, type: 'movie' },
  'star wars': { canonical: 'Star Wars', year: 1977, type: 'movie' },
  'mando': { canonical: 'The Mandalorian', year: 2019, type: 'series' },
  'the mandalorian': { canonical: 'The Mandalorian', year: 2019, type: 'series' },
  'andor': { canonical: 'Andor', year: 2022, type: 'series' },
  'st': { canonical: 'Star Trek', year: 1966, type: 'series' },
  'st tng': { canonical: 'Star Trek: The Next Generation', year: 1987, type: 'series' },
  'tng': { canonical: 'Star Trek: The Next Generation', year: 1987, type: 'series' },
  'ds9': { canonical: 'Star Trek: Deep Space Nine', year: 1993, type: 'series' },
  'snw': { canonical: 'Star Trek: Strange New Worlds', year: 2022, type: 'series' },
  'interstellar': { canonical: 'Interstellar', year: 2014, type: 'movie' },
  'dune': { canonical: 'Dune', year: 2021, type: 'movie' },
  'dune 2': { canonical: 'Dune - Part Two', year: 2024, type: 'movie' },
  'dune part two': { canonical: 'Dune - Part Two', year: 2024, type: 'movie' },
  'avatar': { canonical: 'Avatar', year: 2009, type: 'movie' },
  'avatar 2': { canonical: 'Avatar: The Way of Water', year: 2022, type: 'movie' },
  'avatar the way of water': { canonical: 'Avatar: The Way of Water', year: 2022, type: 'movie' },
  'severance': { canonical: 'Severance', year: 2022, type: 'series' },
  'stranger things': { canonical: 'Stranger Things', year: 2016, type: 'series' },
  'the wire': { canonical: 'The Wire', year: 2002, type: 'series' },
  'the sopranos': { canonical: 'The Sopranos', year: 1999, type: 'series' },
  'sopranos': { canonical: 'The Sopranos', year: 1999, type: 'series' },
};

/**
 * Normalizes release names, scene tags, and punctuation for robust indexing
 */
export function normalizeMediaSearchQuery(raw: string): string {
  if (!raw) return '';
  let clean = raw.trim();
  // Strip resolution tags, audio formats, codec tags, rip sources
  clean = clean.replace(/\[\s*(?:2160p|1080p|720p|480p|4k|uhd|hdr|dvd|bluray|remux)[^\]]*\]/gi, ' ');
  clean = clean.replace(/\b(?:2160p|1080p|720p|480p|4k|uhd|hdr10\+?|hdr|dvdrip|bluray|web-?dl|remux|x264|x265|hevc|aac|dts|ddp5\.1|atmos)\b/gi, ' ');
  clean = clean.replace(/\b(?:season|staffel|saison|series|s)\s*\d+/gi, ' ');
  clean = clean.replace(/\b(?:e|ep|episode)\s*\d+/gi, ' ');
  clean = clean.replace(/\b(?:proper|repack|internal|unrated|extended|directors\.cut|remastered)\b/gi, ' ');
  // Replace dots, underscores, dashes with space
  clean = clean.replace(/[\._\-+]/g, ' ');
  // Clean whitespace
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean;
}

/**
 * Levenshtein distance calculation for fuzzy search scoring
 */
function calculateSimilarity(s1: string, s2: string): number {
  const l1 = s1.length;
  const l2 = s2.length;
  if (l1 === 0 && l2 === 0) return 1.0;
  if (l1 === 0 || l2 === 0) return 0;

  const longer = l1 > l2 ? s1.toLowerCase() : s2.toLowerCase();
  const shorter = l1 > l2 ? s2.toLowerCase() : s1.toLowerCase();
  const longerLength = longer.length;
  const shorterLength = shorter.length;

  if (longer.includes(shorter)) {
    return Math.min(1.0, 0.7 + (shorterLength / longerLength) * 0.3);
  }

  // Fast upper-bound bailout: edit distance >= length difference, so max similarity <= shorterLength / longerLength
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
        if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) {
          newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
        }
        costs[j - 1] = lastValue;
        lastValue = newValue;
      }
    }
    if (i > 0) costs[shorterLength] = lastValue;
  }
  const editDistance = costs[shorterLength];
  return (longerLength - editDistance) / longerLength;
}

/**
 * Global Search & Discovery Indexer Engine
 */
class GlobalSearchIndexerService {
  private indexedItemsMap = new Map<string, MediaMetadata>();
  private indexedByIdMap = new Map<string, MediaMetadata>();
  private aliasLookupMap = new Map<string, string>();
  private telemetry: IndexerTelemetry = {
    status: 'idle',
    totalIndexedItems: 0,
    totalAliases: Object.keys(COMMON_ALIASES).length,
    lastIndexedAt: Date.now(),
    lastQueryTimeMs: 0,
    activeSources: ['TVMaze API', 'TMDB Fallback', 'Encyclopedic Knowledge Vault', 'Samba Network Share'],
  };

  private listeners: Set<() => void> = new Set();
  private backgroundTaskTimer: ReturnType<typeof setTimeout> | null = null;
  private indexingGeneration = 0;
  private indexingAbortController: AbortController | null = null;
  private lastIndexedLibraryRef: MediaMetadata[] | null = null;
  private lastIndexedTreeRef: SambaShareNode[] | null = null;
  private searchCache = new Map<string, { suggestions: SmartSearchSuggestion[]; bestMatch: MediaMetadata | null }>();
  private activeAbortController: AbortController | null = null;

  constructor() {
    this.initAliases();
    this.telemetry.totalIndexedItems = CURATED_MEDIA_DATABASE.length;
  }

  private initAliases() {
    for (const [alias, data] of Object.entries(COMMON_ALIASES)) {
      this.aliasLookupMap.set(alias.toLowerCase(), data.canonical.toLowerCase());
    }
  }

  public subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public getTelemetry(): IndexerTelemetry {
    return { ...this.telemetry };
  }

  /**
   * Schedules background asynchronous indexing without blocking the UI thread
   */
  public scheduleBackgroundIndexing(mediaLibrary: MediaMetadata[], sambaTree: SambaShareNode[]) {
    if (
      this.telemetry.status === 'ready' &&
      this.lastIndexedLibraryRef === mediaLibrary &&
      this.lastIndexedTreeRef === sambaTree
    ) {
      return;
    }

    if (this.backgroundTaskTimer) clearTimeout(this.backgroundTaskTimer);
    if (this.indexingAbortController) {
      this.indexingAbortController.abort();
      this.indexingAbortController = null;
    }
    this.telemetry.status = 'indexing';
    const generation = ++this.indexingGeneration;

    const runIdle = () => {
      if (generation !== this.indexingGeneration) return;
      this.lastIndexedLibraryRef = mediaLibrary;
      this.lastIndexedTreeRef = sambaTree;
      void this.runIndexingPass(mediaLibrary, sambaTree, generation);
    };

    const winIdle =
      typeof window !== 'undefined'
        ? (window as unknown as {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          })
        : null;
    if (winIdle && typeof winIdle.requestIdleCallback === 'function') {
      const idleFn = winIdle.requestIdleCallback;
      this.backgroundTaskTimer = setTimeout(() => {
        idleFn.call(window, runIdle, { timeout: 2000 });
      }, 600);
    } else {
      this.backgroundTaskTimer = setTimeout(runIdle, 600);
    }
  }

  private async runIndexingPass(
    mediaLibrary: MediaMetadata[],
    sambaTree: SambaShareNode[],
    generation: number
  ) {
    const startTime = performance.now();
    const abortController = new AbortController();
    this.indexingAbortController = abortController;
    const nextIndexedMap = new Map<string, MediaMetadata>();
    const nextByIdMap = new Map<string, MediaMetadata>();
    const CHUNK_SIZE = 350;
    let ops = 0;

    const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    // 1. Index media library in non-blocking chunks
    for (let i = 0; i < mediaLibrary.length; i++) {
      if (generation !== this.indexingGeneration) return;
      const item = mediaLibrary[i];
      if (!item || !item.title) continue;
      nextIndexedMap.set(item.title.toLowerCase(), item);
      nextByIdMap.set(item.id, item);
      if (item.originalTitle) {
        nextIndexedMap.set(item.originalTitle.toLowerCase(), item);
      }
      if (++ops >= CHUNK_SIZE) {
        ops = 0;
        await yieldToEventLoop();
      }
    }

    // 2. Index curated database
    for (const item of CURATED_MEDIA_DATABASE) {
      if (generation !== this.indexingGeneration) return;
      const lower = item.title.toLowerCase();
      if (!nextIndexedMap.has(lower)) {
        nextIndexedMap.set(lower, item);
      }
      if (!nextByIdMap.has(item.id)) {
        nextByIdMap.set(item.id, item);
      }
    }

    // 3. Index Samba Tree nodes iteratively in non-blocking chunks
    const stack: SambaShareNode[] = [...(sambaTree || [])];
    while (stack.length > 0) {
      if (generation !== this.indexingGeneration) return;
      const node = stack.pop()!;
      if (node.matchedMedia?.title) {
        nextIndexedMap.set(node.matchedMedia.title.toLowerCase(), node.matchedMedia);
        nextByIdMap.set(node.matchedMedia.id, node.matchedMedia);
      }
      if (Array.isArray(node.children) && node.children.length > 0) {
        for (let i = 0; i < node.children.length; i++) {
          stack.push(node.children[i]);
        }
      }
      if (++ops >= CHUNK_SIZE) {
        ops = 0;
        await yieldToEventLoop();
      }
    }

    if (generation !== this.indexingGeneration) return;

    this.indexedItemsMap = nextIndexedMap;
    this.indexedByIdMap = nextByIdMap;
    this.searchCache.clear();
    this.telemetry.status = 'ready';
    this.telemetry.totalIndexedItems = this.indexedItemsMap.size;
    this.telemetry.lastIndexedAt = Date.now();
    this.telemetry.lastQueryTimeMs = Math.round(performance.now() - startTime);
    this.notify();

    // Stream compact index entries into the dedicated metadata search Web Worker in rAF chunks
    const uniqueItems = Array.from(nextByIdMap.values());
    if (uniqueItems.length > 0 && generation === this.indexingGeneration) {
      const workerTotal = await metadataSearchWorkerClient.indexLibraryChunked(
        uniqueItems,
        abortController.signal
      );
      if (workerTotal !== null && generation === this.indexingGeneration) {
        this.telemetry.totalIndexedItems = Math.max(this.telemetry.totalIndexedItems, workerTotal);
        this.telemetry.lastIndexedAt = Date.now();
        this.notify();
      }
    }
    if (this.indexingAbortController === abortController) {
      this.indexingAbortController = null;
    }
  }

  /**
   * Smart Search with Automatic Fallback and 'Did you mean?' Suggestions
   * Runs whenever primary local search returns 0 results or when testing query resolution.
   */
  public async performSmartSearch(
    query: string,
    preferredType: MediaType | 'all' = 'all',
    signal?: AbortSignal
  ): Promise<{
    suggestions: SmartSearchSuggestion[];
    bestMatch: MediaMetadata | null;
  }> {
    const rawQuery = query.trim();
    if (!rawQuery || signal?.aborted) {
      return { suggestions: [], bestMatch: null };
    }

    const cacheKey = `${preferredType}:${rawQuery.toLowerCase()}`;
    const cached = this.searchCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const normalized = normalizeMediaSearchQuery(rawQuery).toLowerCase();
    const suggestions: SmartSearchSuggestion[] = [];
    const seenTitles = new Set<string>();

    // 1. Check Alias / Abbreviation Dictionary (e.g. '24', 'bsg', 'got', 'bb')
    const aliasCandidate = COMMON_ALIASES[normalized] || COMMON_ALIASES[rawQuery.toLowerCase()];
    if (aliasCandidate) {
      // Find or build metadata for the alias
      const resolved = await resolveMediaWithFallback(aliasCandidate.canonical, aliasCandidate.type, aliasCandidate.year);
      if (signal?.aborted) return { suggestions: [], bestMatch: null };
      seenTitles.add(aliasCandidate.canonical.toLowerCase());
      suggestions.push({
        id: `suggestion-alias-${aliasCandidate.canonical.toLowerCase()}`,
        title: aliasCandidate.canonical,
        year: aliasCandidate.year,
        type: aliasCandidate.type,
        confidence: 98,
        source: 'Alias Match',
        overview: resolved.overview,
        posterUrl: resolved.posterUrl,
        genres: resolved.genres,
        rating: resolved.rating,
        matchedAlias: rawQuery,
        preloadedMetadata: resolved,
      });
    }

    // 2. Check Local / Curated Index via dedicated Web Worker first (chunked exact + fuzzy Levenshtein)
    let usedWorkerSearch = false;
    if (this.indexedByIdMap.size > 0 && metadataSearchWorkerClient.isSupported()) {
      const workerMatches = await metadataSearchWorkerClient.search(
        normalized || rawQuery,
        preferredType,
        10,
        signal
      );
      if (signal?.aborted) {
        return { suggestions: [], bestMatch: null };
      }
      if (workerMatches !== null) {
        usedWorkerSearch = true;
        for (let i = 0; i < workerMatches.length; i++) {
          const hit = workerMatches[i];
          const media = this.indexedByIdMap.get(hit.id);
          if (!media) continue;
          const titleLower = media.title.toLowerCase();
          if (seenTitles.has(titleLower)) continue;
          seenTitles.add(titleLower);
          suggestions.push({
            id: `suggestion-local-${media.id}`,
            title: media.title,
            originalTitle: media.originalTitle,
            year: media.year,
            type: media.type,
            confidence: hit.confidence,
            source: 'Encyclopedic Vault',
            overview: media.overview,
            posterUrl: media.posterUrl,
            genres: media.genres,
            rating: media.rating,
            preloadedMetadata: media,
          });
        }
      }
    }

    // Fallback: main-thread bounded substring/prefix pass + capped fuzzy Levenshtein
    if (!usedWorkerSearch) {
      const normLen = normalized.length;
      const fuzzyCandidates: Array<[string, MediaMetadata]> = [];
      let directHits = 0;

      for (const entry of this.indexedItemsMap.entries()) {
        const [key, media] = entry;
        if (key === normalized) {
          const titleLower = media.title.toLowerCase();
          if (!seenTitles.has(titleLower)) {
            seenTitles.add(titleLower);
            directHits++;
            suggestions.push({
              id: `suggestion-local-${media.id}`,
              title: media.title,
              originalTitle: media.originalTitle,
              year: media.year,
              type: media.type,
              confidence: 100,
              source: 'Encyclopedic Vault',
              overview: media.overview,
              posterUrl: media.posterUrl,
              genres: media.genres,
              rating: media.rating,
              preloadedMetadata: media,
            });
          }
        } else if (normLen >= 2 && (key.includes(normalized) || (key.length >= 2 && normalized.includes(key)))) {
          const titleLower = media.title.toLowerCase();
          if (!seenTitles.has(titleLower)) {
            seenTitles.add(titleLower);
            directHits++;
            const longerLen = Math.max(normLen, key.length);
            const shorterLen = Math.min(normLen, key.length);
            const sim = Math.min(1.0, 0.7 + (shorterLen / longerLen) * 0.3);
            suggestions.push({
              id: `suggestion-local-${media.id}`,
              title: media.title,
              originalTitle: media.originalTitle,
              year: media.year,
              type: media.type,
              confidence: Math.round(sim * 100),
              source: 'Encyclopedic Vault',
              overview: media.overview,
              posterUrl: media.posterUrl,
              genres: media.genres,
              rating: media.rating,
              preloadedMetadata: media,
            });
          }
        } else if (
          directHits < 5 &&
          normLen >= 3 &&
          normLen <= 40 &&
          fuzzyCandidates.length < 300 &&
          Math.min(normLen, key.length) / Math.max(normLen, key.length) > 0.55
        ) {
          fuzzyCandidates.push(entry);
        }
        if (directHits >= 10) break;
      }

      if (directHits < 5 && fuzzyCandidates.length > 0) {
        for (let i = 0; i < fuzzyCandidates.length; i++) {
          const [key, media] = fuzzyCandidates[i];
          const sim = calculateSimilarity(normalized, key);
          if (sim > 0.55) {
            const titleLower = media.title.toLowerCase();
            if (!seenTitles.has(titleLower)) {
              seenTitles.add(titleLower);
              suggestions.push({
                id: `suggestion-local-${media.id}`,
                title: media.title,
                originalTitle: media.originalTitle,
                year: media.year,
                type: media.type,
                confidence: Math.round(sim * 100),
                source: 'Encyclopedic Vault',
                overview: media.overview,
                posterUrl: media.posterUrl,
                genres: media.genres,
                rating: media.rating,
                preloadedMetadata: media,
              });
            }
          }
        }
      }
    }

    const highConfidenceLocalHits = suggestions.filter((s) => s.confidence >= 80).length;

    // 3. Query External TVMaze API only when query is >= 2 chars and local matches don't already cover it
    if ((preferredType === 'series' || preferredType === 'all') && rawQuery.length >= 2 && highConfidenceLocalHits < 3) {
      if (this.activeAbortController) {
        this.activeAbortController.abort();
      }
      const controller = new AbortController();
      this.activeAbortController = controller;
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      try {
        const tvmazeRes = await fetch(
          `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(normalized || rawQuery)}`,
          { signal: controller.signal }
        );
        if (tvmazeRes.ok) {
          const shows = await tvmazeRes.json();
          if (Array.isArray(shows)) {
            for (const item of shows.slice(0, 4)) {
              const show = item.show;
              if (!show || !show.name) continue;
              const titleLower = show.name.toLowerCase();
              if (seenTitles.has(titleLower)) continue;
              seenTitles.add(titleLower);

              const year = show.premiered ? parseInt(show.premiered.substring(0, 4), 10) : undefined;
              const sim = calculateSimilarity(normalized || rawQuery.toLowerCase(), titleLower);

              const metadata: MediaMetadata = {
                id: `tvmaze-smart-${show.id}`,
                title: show.name,
                originalTitle: show.name,
                type: 'series',
                year: year || 2024,
                premiered: show.premiered || `${year || 2024}-01-01`,
                genres: show.genres && show.genres.length > 0 ? show.genres : ['Drama'],
                overview: show.summary ? show.summary.replace(/<[^>]*>?/gm, '').trim() : `Official TV series profile for ${show.name}`,
                rating: show.rating?.average || 8.2,
                posterUrl: show.image?.original || show.image?.medium || buildLocalPosterDataUri(show.name, 'series'),
                fanartUrl: show.image?.original || buildLocalFanartDataUri(show.name, 'series'),
                recommendedFolderStructure: `series/${show.name} (${year || 2024})/`,
                recommendedFilenames: [`${show.name} - S01E01.mkv`, 'tvshow.nfo', 'poster.jpg'],
                source: 'tvmaze-direct',
              };

              suggestions.push({
                id: `suggestion-tvmaze-${show.id}`,
                title: show.name,
                year,
                type: 'series',
                confidence: Math.max(75, Math.round(sim * 100)),
                source: 'TVMaze',
                overview: metadata.overview,
                posterUrl: metadata.posterUrl,
                genres: metadata.genres,
                rating: metadata.rating,
                preloadedMetadata: metadata,
              });
            }
          }
        }
      } catch (err: unknown) {
        if (!(err instanceof Error && err.name === 'AbortError')) {
          console.warn('[GlobalSearchIndexer] TVMaze query non-fatal failure:', err);
        }
      } finally {
        clearTimeout(timeoutId);
        if (this.activeAbortController === controller) {
          this.activeAbortController = null;
        }
      }
    }

    // 4. Fallback to Encyclopedic Resolver if still empty
    if (suggestions.length === 0) {
      const encyclopedic = await resolveMediaWithFallback(rawQuery, preferredType);
      if (encyclopedic && encyclopedic.title) {
        suggestions.push({
          id: `suggestion-fallback-${Date.now()}`,
          title: encyclopedic.title,
          year: encyclopedic.year,
          type: encyclopedic.type,
          confidence: 85,
          source: 'TMDB',
          overview: encyclopedic.overview,
          posterUrl: encyclopedic.posterUrl,
          genres: encyclopedic.genres,
          rating: encyclopedic.rating,
          preloadedMetadata: encyclopedic,
        });
      }
    }

    // Sort suggestions by confidence descending
    suggestions.sort((a, b) => b.confidence - a.confidence);

    const bestMatch = suggestions.length > 0 && suggestions[0].preloadedMetadata ? suggestions[0].preloadedMetadata : null;
    const result = {
      suggestions: suggestions.slice(0, 5),
      bestMatch,
    };

    if (this.searchCache.size >= 100) {
      const oldestKey = this.searchCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.searchCache.delete(oldestKey);
      }
    }
    this.searchCache.set(cacheKey, result);

    return result;
  }
}

export { GlobalSearchIndexerService };
export const globalSearchIndexer = new GlobalSearchIndexerService();

