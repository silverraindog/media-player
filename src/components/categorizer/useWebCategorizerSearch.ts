import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { MediaMetadata, MediaType } from '../../types';
import { resolveMediaWithFallback } from '../../utils/clientMediaResolver';
import { fetchSecondaryMetadata } from '../../utils/mediaExtractor';
import { categorizeMediaWithRetry, type CategorizerDiagnosticLog } from '../../utils/metadataCategorizer';

interface UseWebCategorizerSearchParams {
  initialQuery: string;
  initialType: MediaType | 'all';
  mediaLibrary: MediaMetadata[];
  activeTaskAbortRef: MutableRefObject<AbortController | null>;
  appendApiLog: (entry: CategorizerDiagnosticLog) => void;
  onSaveCategorizedMedia: (media: MediaMetadata) => void;
  onPlayMedia?: (media: MediaMetadata) => void;
  onClose: () => void;
}

export function useWebCategorizerSearch({
  initialQuery,
  initialType,
  mediaLibrary,
  activeTaskAbortRef,
  appendApiLog,
  onSaveCategorizedMedia,
  onPlayMedia,
  onClose,
}: UseWebCategorizerSearchParams) {
  const [activeSourceItem, setActiveSourceItem] = useState<MediaMetadata | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [mediaType, setMediaType] = useState<MediaType | 'all'>(initialType);
  const [yearHint, setYearHint] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultData, setResultData] = useState<MediaMetadata | null>(null);
  const [detectedCategories, setDetectedCategories] = useState<string[]>([]);
  const [selectedPrimaryCategory, setSelectedPrimaryCategory] = useState<string>('Drama');
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery);
    if (initialType) setMediaType(initialType);
  }, [initialQuery, initialType]);

  const handleSearch = async (targetQuery?: string, targetType?: MediaType | 'all') => {
    const q = (targetQuery || query).trim();
    if (!q) {
      setErrorMsg('Please enter a movie or series title to categorize.');
      return;
    }

    activeTaskAbortRef.current?.abort();
    const searchAbort = new AbortController();
    activeTaskAbortRef.current = searchAbort;

    setIsSearching(true);
    setErrorMsg(null);
    setIsSaved(false);

    const effectiveType = targetType || mediaType;

    try {
      const parsedYear = yearHint ? parseInt(yearHint, 10) : undefined;
      let media: MediaMetadata | null = await categorizeMediaWithRetry(q, effectiveType, parsedYear, {
        maxRetries: 2,
        timeoutMs: 8000,
        signal: searchAbort.signal,
        onDiagnosticLog: appendApiLog,
      });
      if (searchAbort.signal.aborted) return;

      if (!media) {
        console.info(
          `[Media Resolver] Primary endpoint returned non-JSON / HTML / incomplete for "${q}". Activating secondary metadata fetcher (TVMaze)...`
        );
        try {
          const secondary = await fetchSecondaryMetadata(q, effectiveType, parsedYear, searchAbort.signal);
          if (searchAbort.signal.aborted) return;

          if (secondary) {
            media = secondary;
            appendApiLog({
              method: 'SECONDARY_FALLBACK',
              url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: yearHint || undefined },
              status: 200,
              statusText: '200 OK (TVMaze Secondary Fallback)',
              headers: { 'content-type': 'application/json', 'x-fallback-provider': 'TVMaze API' },
              responseBody: {
                success: true,
                source: secondary.source,
                title: secondary.title,
                type: secondary.type,
                genres: secondary.genres,
                year: secondary.year,
              },
            });
          } else {
            appendApiLog({
              method: 'SECONDARY_FALLBACK',
              url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: yearHint || undefined },
              status: 404,
              statusText: 'No Secondary Match',
              headers: { 'x-fallback-provider': 'TVMaze / iTunes' },
              error: `Secondary metadata providers returned no match for "${q}". Falling back to client resolver.`,
            });
            const resolved = await resolveMediaWithFallback(q, effectiveType, parsedYear, searchAbort.signal);
            if (searchAbort.signal.aborted) return;
            appendApiLog({
              method: 'CLIENT_RESOLVER',
              url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
              requestBody: { name: q, type: effectiveType, year: parsedYear },
              status: resolved ? 200 : 404,
              statusText: resolved ? `200 OK (${resolved.source || 'Client Resolver'})` : 'No Client Match',
              headers: { 'x-resolver': 'clientMediaResolver' },
              responseBody: resolved
                ? { title: resolved.title, type: resolved.type, genres: resolved.genres, source: resolved.source }
                : undefined,
              error: resolved ? undefined : `Client fallback resolver could not find metadata for "${q}".`,
            });
            if (resolved) media = resolved;
          }
        } catch (resolverErr: unknown) {
          if (searchAbort.signal.aborted) return;
          const resolverErrMsg = resolverErr instanceof Error ? resolverErr.message : String(resolverErr);
          console.warn('Secondary / universal resolver warning:', resolverErr);
          appendApiLog({
            method: 'SECONDARY_FALLBACK',
            url: `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`,
            requestBody: { name: q, type: effectiveType, year: parsedYear },
            status: 500,
            statusText: 'Secondary Provider Error',
            headers: {},
            error: resolverErrMsg,
          });
          const resolved = await resolveMediaWithFallback(q, effectiveType, parsedYear, searchAbort.signal);
          if (searchAbort.signal.aborted) return;
          appendApiLog({
            method: 'CLIENT_RESOLVER',
            url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
            requestBody: { name: q, type: effectiveType, year: parsedYear },
            status: resolved ? 200 : 404,
            statusText: resolved ? `200 OK (${resolved.source || 'Client Resolver'})` : 'No Client Match',
            headers: { 'x-resolver': 'clientMediaResolver' },
            responseBody: resolved
              ? { title: resolved.title, type: resolved.type, genres: resolved.genres, source: resolved.source }
              : undefined,
            error: resolved ? undefined : `Client fallback resolver could not find metadata for "${q}".`,
          });
          if (resolved) media = resolved;
        }
      }

      if (searchAbort.signal.aborted) return;

      if (!media) {
        const local = mediaLibrary.find(
          (m) => m.title.toLowerCase() === q.toLowerCase() || m.title.toLowerCase().includes(q.toLowerCase())
        );
        if (local) {
          appendApiLog({
            method: 'LOCAL_MATCH',
            url: `library://${local.id}`,
            requestBody: { query: q, type: effectiveType },
            status: 200,
            statusText: '200 OK (Local Library Match)',
            headers: { 'x-source': 'mediaLibrary' },
            responseBody: { title: local.title, type: local.type, genres: local.genres, year: local.year },
          });
          setResultData(local);
          setDetectedCategories(local.genres || ['Drama']);
          setSelectedPrimaryCategory(local.genres?.[0] || 'Drama');
          return;
        }
        throw new Error('Unable to retrieve media details after retries and fallbacks.');
      }

      setResultData(media);
      setDetectedCategories(media.genres || ['Drama']);
      setSelectedPrimaryCategory(media.genres?.[0] || 'Drama');
    } catch (err: unknown) {
      if (searchAbort.signal.aborted) return;
      console.error('Web categorization search error:', err);
      try {
        const resolved = await resolveMediaWithFallback(
          q,
          effectiveType,
          yearHint ? parseInt(yearHint, 10) : undefined,
          searchAbort.signal
        );
        if (searchAbort.signal.aborted) return;
        if (resolved) {
          appendApiLog({
            method: 'CLIENT_RESOLVER',
            url: `fallback://${effectiveType}/${encodeURIComponent(q)}`,
            requestBody: { query: q, type: effectiveType },
            status: 200,
            statusText: `200 OK (Recovery: ${resolved.source || 'Client Resolver'})`,
            headers: { 'x-resolver': 'clientMediaResolver' },
            responseBody: { title: resolved.title, type: resolved.type, genres: resolved.genres },
          });
          setResultData(resolved);
          setDetectedCategories(resolved.genres || ['Drama']);
          setSelectedPrimaryCategory(resolved.genres?.[0] || 'Drama');
          return;
        }
      } catch (recoveryErr) {
        console.warn('[WebSearchCategorizerModal] Client fallback resolver error:', recoveryErr);
      }

      const local = mediaLibrary.find(
        (m) => m.title.toLowerCase() === q.toLowerCase() || m.title.toLowerCase().includes(q.toLowerCase())
      );
      if (local) {
        appendApiLog({
          method: 'LOCAL_MATCH',
          url: `library://${local.id}`,
          requestBody: { query: q, type: effectiveType },
          status: 200,
          statusText: '200 OK (Local Recovery Match)',
          headers: { 'x-source': 'mediaLibrary' },
          responseBody: { title: local.title, type: local.type, genres: local.genres },
        });
        setResultData(local);
        setDetectedCategories(local.genres || ['Drama']);
        setSelectedPrimaryCategory(local.genres?.[0] || 'Drama');
      } else {
        const errMessage =
          err instanceof Error && err.message ? err.message : 'Failed to perform web categorization';
        setErrorMsg(errMessage);
      }
    } finally {
      if (!searchAbort.signal.aborted) {
        setIsSearching(false);
      }
    }
  };

  const handleSearchRef = useRef(handleSearch);
  handleSearchRef.current = handleSearch;

  const buildUpdatedMediaRecord = (baseResult: MediaMetadata): MediaMetadata => {
    const mergedGenres = Array.from(new Set([selectedPrimaryCategory, ...(baseResult.genres || [])].filter(Boolean)));
    if (activeSourceItem) {
      return {
        ...activeSourceItem,
        ...baseResult,
        id: activeSourceItem.id,
        folderPath: activeSourceItem.folderPath || baseResult.recommendedFolderStructure,
        path: activeSourceItem.path || baseResult.path,
        playbackUrl: activeSourceItem.playbackUrl || baseResult.playbackUrl,
        localBlobUrl: activeSourceItem.localBlobUrl,
        collectionNames: activeSourceItem.collectionNames || baseResult.collectionNames,
        genres: mergedGenres,
        status: 'categorized',
      };
    }
    return { ...baseResult, genres: mergedGenres, status: 'categorized' };
  };

  const handleSave = () => {
    if (!resultData) return;
    const updatedMedia = buildUpdatedMediaRecord(resultData);
    onSaveCategorizedMedia(updatedMedia);
    appendApiLog({
      method: 'POST',
      url: '/api/db/media/batch',
      requestBody: { id: updatedMedia.id, title: updatedMedia.title, media_type: updatedMedia.type },
      status: 200,
      statusText: 'Queued to SQLite & Vault State',
      headers: { 'x-persistence': 'unified-upsert' },
      responseBody: { success: true, id: updatedMedia.id, genres: updatedMedia.genres },
    });

    setActiveSourceItem(null);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  const handleCategorizeAndPlay = () => {
    if (!resultData) return;
    const updatedMedia = buildUpdatedMediaRecord(resultData);
    onSaveCategorizedMedia(updatedMedia);
    setActiveSourceItem(null);
    if (onPlayMedia) onPlayMedia(updatedMedia);
    onClose();
  };

  return {
    query,
    setQuery,
    mediaType,
    setMediaType,
    yearHint,
    setYearHint,
    isSearching,
    errorMsg,
    setErrorMsg,
    resultData,
    detectedCategories,
    selectedPrimaryCategory,
    setSelectedPrimaryCategory,
    isSaved,
    setActiveSourceItem,
    handleSearch,
    handleSearchRef,
    handleSave,
    handleCategorizeAndPlay,
  };
}
