import { MediaMetadata, MediaType } from '../types';

export interface CategorizeRequestPayload {
  name: string;
  type?: MediaType | 'all';
  year?: number;
  title?: string;
  query?: string;
}

export interface CategorizeResponse {
  success: boolean;
  source: string;
  data: MediaMetadata;
  error?: string;
  warning?: string;
}

export interface CategorizerDiagnosticLog {
  method: string;
  url: string;
  requestBody?: unknown;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  responseBody?: unknown;
  error?: string;
}

/**
 * Computes deterministic, repeatable retry backoff jitter from a seed string and attempt number.
 */
export function computeDeterministicJitterMs(seed: string, attempt: number, maxMs = 150): number {
  if (maxMs <= 0) return 0;
  let hash = (attempt + 1) * 2654435761;
  for (let i = 0; i < seed.length; i++) {
    hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  }
  return Math.abs(hash) % maxMs;
}

export interface RetryOptions {
  maxRetries?: number;
  initialDelayMs?: number;
  backoffFactor?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  skipCache?: boolean;
  onDiagnosticLog?: (entry: CategorizerDiagnosticLog) => void;
}

const DEFAULT_RETRY_OPTIONS = {
  maxRetries: 3,
  initialDelayMs: 400,
  backoffFactor: 2,
  timeoutMs: 8000,
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 60;

interface CachedCategorizeEntry {
  data: MediaMetadata;
  expiresAt: number;
}

const categorizeResultCache = new Map<string, CachedCategorizeEntry>();
const inFlightCategorizeRequests = new Map<string, Promise<MediaMetadata | null>>();

function getCacheKey(cleanTitle: string, sanitizedType: MediaType | 'all', year?: number): string {
  return `${cleanTitle.toLowerCase()}|${sanitizedType}|${year && !isNaN(Number(year)) ? Number(year) : ''}`;
}

function setBoundedCache(key: string, data: MediaMetadata): void {
  if (categorizeResultCache.has(key)) {
    categorizeResultCache.delete(key);
  } else if (categorizeResultCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = categorizeResultCache.keys().next().value;
    if (oldestKey !== undefined) {
      categorizeResultCache.delete(oldestKey);
    }
  }
  categorizeResultCache.set(key, {
    data,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Robust categorizer client with bounded LRU response cache, in-flight deduplication,
 * exponential backoff, abort support, and diagnostic logging.
 */
export async function categorizeMediaWithRetry(
  rawTitle: string,
  type: MediaType | 'all' = 'all',
  year?: number,
  options?: RetryOptions
): Promise<MediaMetadata | null> {
  const maxRetries = options?.maxRetries ?? DEFAULT_RETRY_OPTIONS.maxRetries;
  const initialDelayMs = options?.initialDelayMs ?? DEFAULT_RETRY_OPTIONS.initialDelayMs;
  const backoffFactor = options?.backoffFactor ?? DEFAULT_RETRY_OPTIONS.backoffFactor;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_RETRY_OPTIONS.timeoutMs;
  const externalSignal = options?.signal;
  const onDiagnosticLog = options?.onDiagnosticLog;

  if (externalSignal?.aborted) {
    return null;
  }

  // 1. Validation Check: Ensure 'name' is correctly populated as a non-empty string
  const cleanTitle = (typeof rawTitle === 'string' ? rawTitle : String(rawTitle || ''))
    .replace(/\s*\(\d{4}\).*$/, '')
    .trim();

  if (!cleanTitle || cleanTitle.length === 0) {
    onDiagnosticLog?.({
      method: 'PREFLIGHT',
      url: '/api/metadata/categorize',
      requestBody: { rawTitle, type, year },
      status: 400,
      statusText: 'Validation Failed (Empty Title)',
      headers: {},
      error: "Pre-flight validation failed: 'name'/title field is empty or missing.",
    });
    return null;
  }

  // 2. Normalize type
  let sanitizedType: MediaType | 'all' = 'all';
  const rawTypeLower = String(type || '').toLowerCase();
  if (rawTypeLower === 'movie' || rawTypeLower === 'series' || rawTypeLower === 'album') {
    sanitizedType = rawTypeLower as MediaType;
  } else if (rawTypeLower === 'music' || rawTypeLower === 'audio' || rawTypeLower === 'track') {
    sanitizedType = 'album';
  } else if (rawTypeLower === 'show' || rawTypeLower === 'tv' || rawTypeLower === 'anime') {
    sanitizedType = 'series';
  }

  const parsedYear = year && !isNaN(Number(year)) ? Number(year) : undefined;
  const cacheKey = getCacheKey(cleanTitle, sanitizedType, parsedYear);

  // 3. Check in-memory LRU cache first
  if (!options?.skipCache) {
    const cached = categorizeResultCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      // Refresh LRU position
      categorizeResultCache.delete(cacheKey);
      categorizeResultCache.set(cacheKey, cached);
      onDiagnosticLog?.({
        method: 'CACHE_HIT',
        url: '/api/metadata/categorize',
        requestBody: { name: cleanTitle, type: sanitizedType, year: parsedYear },
        status: 200,
        statusText: '200 OK (Memory Cache Hit, 0ms)',
        headers: { 'x-cache': 'HIT' },
        responseBody: {
          title: cached.data.title,
          type: cached.data.type,
          genres: cached.data.genres,
          year: cached.data.year,
        },
      });
      return cached.data;
    }
    if (cached) {
      categorizeResultCache.delete(cacheKey);
    }

    const inFlight = inFlightCategorizeRequests.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }
  }

  const payload: CategorizeRequestPayload = {
    name: cleanTitle,
    title: cleanTitle,
    query: cleanTitle,
    type: sanitizedType !== 'all' ? sanitizedType : undefined,
    year: parsedYear,
  };

  const executeRequest = async (): Promise<MediaMetadata | null> => {
    const startTime = Date.now();
    let lastError: unknown = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (externalSignal?.aborted) return null;

      const isRetry = attempt > 0;
      const attemptStart = Date.now();

      if (isRetry) {
        const delay =
          Math.min(6000, initialDelayMs * Math.pow(backoffFactor, attempt - 1)) +
          computeDeterministicJitterMs(cacheKey, attempt, 150);
        try {
          await waitWithAbort(delay, externalSignal);
        } catch {
          return null;
        }
      }

      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch('/api/metadata/categorize', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);

        const attemptDuration = Date.now() - attemptStart;
        const headersObj: Record<string, string> = {};
        res.headers.forEach((val, key) => {
          headersObj[key] = val;
        });

        if (!res.ok) {
          let errorText = '';
          let parsedErrBody: unknown = null;
          try {
            const errJson = (await res.json()) as { error?: string; details?: string };
            parsedErrBody = errJson;
            errorText = errJson.error || errJson.details || JSON.stringify(errJson);
          } catch {
            errorText = await res.text();
            parsedErrBody = errorText;
          }

          const isServerError = res.status >= 500;
          onDiagnosticLog?.({
            method: 'POST',
            url: '/api/metadata/categorize',
            requestBody: payload,
            status: res.status,
            statusText: `${res.statusText || 'Error'} (Attempt ${attempt + 1}, ${attemptDuration}ms)`,
            headers: headersObj,
            responseBody: parsedErrBody,
            error: errorText,
          });

          lastError = new Error(`HTTP ${res.status}: ${errorText}`);
          if (!isServerError && res.status !== 429) {
            break;
          }
          continue;
        }

        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          onDiagnosticLog?.({
            method: 'POST',
            url: '/api/metadata/categorize',
            requestBody: payload,
            status: res.status,
            statusText: `Non-JSON (${contentType || 'unknown'})`,
            headers: headersObj,
            error: `Expected JSON but got ${contentType}`,
          });
          lastError = new Error(`Expected JSON but got ${contentType}`);
          continue;
        }

        const data: CategorizeResponse = await res.json();
        if (data && data.success && data.data) {
          setBoundedCache(cacheKey, data.data);
          onDiagnosticLog?.({
            method: 'POST',
            url: '/api/metadata/categorize',
            requestBody: payload,
            status: res.status,
            statusText: `200 OK (${data.source || 'categorizer'}, ${attemptDuration}ms)`,
            headers: headersObj,
            responseBody: {
              success: true,
              source: data.source,
              title: data.data.title,
              type: data.data.type,
              genres: data.data.genres,
              year: data.data.year,
            },
          });
          return data.data;
        }

        onDiagnosticLog?.({
          method: 'POST',
          url: '/api/metadata/categorize',
          requestBody: payload,
          status: res.status,
          statusText: `Invalid Response Payload (${attemptDuration}ms)`,
          headers: headersObj,
          responseBody: data,
          error: data?.error || 'Invalid response structure',
        });
        lastError = new Error('Invalid response structure');
      } catch (err: unknown) {
        clearTimeout(timer);
        externalSignal?.removeEventListener('abort', onExternalAbort);
        if (externalSignal?.aborted) return null;

        const isAbort = err instanceof Error && err.name === 'AbortError';
        const errMsg = isAbort
          ? `Request timed out after ${timeoutMs}ms`
          : err instanceof Error
          ? err.message
          : String(err);
        onDiagnosticLog?.({
          method: 'POST',
          url: '/api/metadata/categorize',
          requestBody: payload,
          status: isAbort ? 408 : 500,
          statusText: isAbort ? 'Request Timeout' : 'Network Error',
          headers: {},
          error: errMsg,
        });
        lastError = err;
      }
    }

    if (lastError) {
      console.warn(
        `[Categorizer] All ${maxRetries + 1} categorize attempts exhausted for "${cleanTitle}" (${Date.now() - startTime}ms).`
      );
    }
    return null;
  };

  if (options?.skipCache) {
    return executeRequest();
  }

  const promise = executeRequest().finally(() => {
    inFlightCategorizeRequests.delete(cacheKey);
  });
  inFlightCategorizeRequests.set(cacheKey, promise);
  return promise;
}

export function clearCategorizeCache(): void {
  categorizeResultCache.clear();
}
