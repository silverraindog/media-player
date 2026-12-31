import { GoogleGenAI } from '@google/genai';

// Lazy Google GenAI client
let genAIClient: GoogleGenAI | null = null;

export function getGenAI(): GoogleGenAI | null {
  if (!genAIClient && process.env.GEMINI_API_KEY) {
    genAIClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return genAIClient;
}

export function getOmdbApiKey(): string {
  return (process.env.OMDB_API_KEY || '').trim();
}

export function hasOmdbApiKey(): boolean {
  return Boolean(getOmdbApiKey());
}

// Robust helper to call Gemini with a strict timeout so it never stalls endpoints
export async function callGeminiWithTimeout(prompt: string, timeoutMs: number = 2500): Promise<string | null> {
  const ai = getGenAI();
  if (!ai) return null;
  try {
    let timer: NodeJS.Timeout;
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const aiPromise = ai.models
      .generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      })
      .then((res) => {
        clearTimeout(timer);
        return res?.text || null;
      })
      .catch((err) => {
        clearTimeout(timer);
        console.warn('Gemini Flash returned error, seamlessly using knowledge resolver:', err?.message || err);
        return null;
      });

    return await Promise.race([aiPromise, timeoutPromise]);
  } catch (err: unknown) {
    console.warn('Gemini invocation error:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

// Helper for HTTP requests with strict timeouts to prevent hanging endpoints
export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 2500
): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export interface OmdbResponse {
  Response?: string;
  Title?: string;
  Year?: string;
  Plot?: string;
  Genre?: string;
  Poster?: string;
  imdbRating?: string;
  Actors?: string;
  [key: string]: unknown;
}

export interface NormalizedEpisodeMetadata {
  seasonNumber: number;
  episodeNumber: number;
  title?: string;
  airDate?: string;
  plot: string;
  rating: number;
  thumbUrl?: string;
}

interface TvMazeCastEntry {
  person?: { name?: string };
  character?: { name?: string };
}

interface TvMazeEpisodeEntry {
  season?: number;
  number?: number;
  name?: string;
  airdate?: string;
  summary?: string;
  rating?: { average?: number };
  image?: { original?: string; medium?: string };
}

interface TvMazeShowResponse {
  name?: string;
  summary?: string;
  image?: { original?: string; medium?: string };
  rating?: { average?: number };
  premiered?: string;
  genres?: string[];
  network?: { name?: string };
  webChannel?: { name?: string };
  _embedded?: {
    cast?: TvMazeCastEntry[];
    episodes?: TvMazeEpisodeEntry[];
  };
}

interface ItunesSearchItem {
  artworkUrl100?: string;
  trackName?: string;
  collectionName?: string;
  releaseDate?: string;
  longDescription?: string;
  description?: string;
  primaryGenreName?: string;
}

interface ItunesSearchResponse {
  resultCount?: number;
  results?: ItunesSearchItem[];
}

// Helper to fetch metadata from OMDb API (set OMDB_API_KEY in environment / secrets)
export async function fetchFromOMDb(
  title: string,
  type: string = 'movie',
  year?: number,
  season?: number,
  episode?: number
): Promise<OmdbResponse | null> {
  const apiKey = getOmdbApiKey();
  if (!apiKey) return null;

  try {
    const cleanTitle = title.replace(/\s*\(\d{4}\).*$/, '').trim();
    let url = `https://www.omdbapi.com/?apikey=${encodeURIComponent(apiKey)}&t=${encodeURIComponent(cleanTitle)}&plot=full`;
    if (type === 'series' || type === 'tv shows' || type === 'tv' || type === 'anime') url += '&type=series';
    if (year) url += `&y=${encodeURIComponent(String(year))}`;
    if (season) url += `&Season=${encodeURIComponent(String(season))}`;
    if (episode) url += `&Episode=${encodeURIComponent(String(episode))}`;

    const res = await fetchWithTimeout(url, {}, 2500);
    if (!res.ok) return null;
    const data = (await res.json()) as OmdbResponse;
    if (data.Response === 'False') return null;
    return data;
  } catch (err) {
    console.warn('OMDb API fetch error:', err);
    return null;
  }
}

export interface SecondaryMetadataResult {
  title?: string;
  year?: number;
  overview?: string;
  genres?: string[];
  rating?: number;
  posterUrl?: string;
  fanartUrl?: string;
  cast?: { name: string; role: string }[];
  episodes?: NormalizedEpisodeMetadata[];
  studio?: string;
  source: string;
}

// Secondary metadata fetcher acting as a fallback when OMDb is unset or returns not found
export async function fetchSecondaryMetadataFromTVMazeOrTMDB(
  title: string,
  type: string = 'movie',
  year?: number
): Promise<SecondaryMetadataResult | null> {
  const cleanTitle = title.replace(/\s*\(\d{4}\).*$/, '').trim();
  const lowerType = (type || 'movie').toLowerCase();
  const isSeries =
    lowerType === 'series' ||
    lowerType === 'tv shows' ||
    lowerType === 'tv' ||
    lowerType === 'anime' ||
    /24|breaking bad|season|stranger/i.test(cleanTitle);

  if (isSeries) {
    try {
      const tvmazeRes = await fetchWithTimeout(
        `https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(cleanTitle)}&embed[]=episodes&embed[]=cast`,
        {},
        2500
      );
      if (tvmazeRes.ok) {
        const data = (await tvmazeRes.json()) as TvMazeShowResponse;
        if (data && data.name) {
          const overview = (data.summary || '')
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&')
            .trim();
          const poster = data.image?.original || data.image?.medium;
          const rating = data.rating?.average || 8.4;
          const premiered = data.premiered ? parseInt(data.premiered.substring(0, 4), 10) : year || 2001;
          const genres = data.genres && data.genres.length > 0 ? data.genres : ['Action', 'Drama', 'Thriller'];
          const cast = (data._embedded?.cast || []).slice(0, 12).map((c) => ({
            name: c.person?.name || 'Cast Member',
            role: c.character?.name || 'Cast',
          }));
          const episodes: NormalizedEpisodeMetadata[] = (data._embedded?.episodes || []).slice(0, 50).map((e) => ({
            seasonNumber: e.season || 1,
            episodeNumber: e.number || 1,
            title: e.name,
            airDate: e.airdate,
            plot: (e.summary || '').replace(/<[^>]*>/g, '').trim(),
            rating: e.rating?.average || rating,
            thumbUrl: e.image?.original || poster,
          }));

          return {
            title: data.name,
            year: premiered,
            overview,
            genres,
            rating,
            posterUrl: poster,
            fanartUrl: poster,
            cast,
            episodes,
            studio: data.network?.name || data.webChannel?.name || 'Television Network',
            source: 'tvmaze-secondary-fallback',
          };
        }
      }
    } catch (err) {
      console.warn('TVMaze secondary metadata resolution warning:', err);
    }
  }

  try {
    const itunesRes = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=movie&limit=1`,
      {},
      2500
    );
    if (itunesRes.ok) {
      const data = (await itunesRes.json()) as ItunesSearchResponse;
      if ((data.resultCount ?? 0) > 0 && data.results?.[0]) {
        const item = data.results[0];
        const poster = (item.artworkUrl100 || '').replace('/100x100bb.jpg', '/1000x1000bb.jpg');
        return {
          title: item.trackName || cleanTitle,
          year: item.releaseDate ? parseInt(item.releaseDate.substring(0, 4), 10) : year || 2024,
          overview: item.longDescription || item.description || `Theatrical film ${cleanTitle}`,
          genres: item.primaryGenreName ? [item.primaryGenreName] : ['Drama'],
          rating: 8.5,
          posterUrl: poster,
          fanartUrl: poster,
          source: 'itunes-secondary-fallback',
        };
      }
    }
  } catch (err) {
    console.warn('iTunes movie secondary metadata resolution warning:', err);
  }

  return null;
}

export interface MediaArtResult {
  posterUrl?: string;
  fanartUrl?: string;
  source?: string;
  title?: string;
  year?: number;
  overview?: string;
  genres?: string[];
  rating?: number;
  cast?: { name: string; role: string }[];
  episodes?: NormalizedEpisodeMetadata[];
}

// Comprehensive artwork and media asset resolver across OMDb, TVMaze, and iTunes
export async function fetchMediaArt(
  title: string,
  type: string = 'movie',
  year?: number
): Promise<MediaArtResult> {
  const cleanTitle = title.replace(/\s*\(\d{4}\).*$/, '').trim();
  const lowerType = (type || 'movie').toLowerCase();

  if (lowerType === 'album' || lowerType === 'music') {
    try {
      const itunesRes = await fetchWithTimeout(
        `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&entity=album&limit=1`,
        {},
        2500
      );
      if (itunesRes.ok) {
        const itunesData = (await itunesRes.json()) as ItunesSearchResponse;
        const firstResult = itunesData.results?.[0];
        if ((itunesData.resultCount ?? 0) > 0 && firstResult?.artworkUrl100) {
          const highResArtwork = firstResult.artworkUrl100.replace('/100x100bb.jpg', '/1000x1000bb.jpg');
          return {
            posterUrl: highResArtwork,
            fanartUrl: highResArtwork,
            source: 'itunes',
            title: firstResult.collectionName || cleanTitle,
            genres: firstResult.primaryGenreName ? [firstResult.primaryGenreName] : undefined,
          };
        }
      }
    } catch (err) {
      console.warn('iTunes art search warning:', err);
    }
  }

  const [omdbResult, secondaryResult] = await Promise.allSettled([
    fetchFromOMDb(
      cleanTitle,
      lowerType === 'series' || lowerType === 'tv shows' || lowerType === 'tv' || lowerType === 'anime'
        ? 'series'
        : 'movie',
      year
    ),
    fetchSecondaryMetadataFromTVMazeOrTMDB(cleanTitle, lowerType, year),
  ]);

  const omdbData = omdbResult.status === 'fulfilled' ? omdbResult.value : null;
  const secondaryData = secondaryResult.status === 'fulfilled' ? secondaryResult.value : null;

  let posterUrl: string | undefined;
  let fanartUrl: string | undefined;

  if (omdbData && omdbData.Response !== 'False' && omdbData.Poster && omdbData.Poster !== 'N/A') {
    posterUrl = omdbData.Poster;
  }

  if (secondaryData) {
    if (!posterUrl && secondaryData.posterUrl) {
      posterUrl = secondaryData.posterUrl;
    }
    if (secondaryData.fanartUrl) {
      fanartUrl = secondaryData.fanartUrl;
    }
  }

  if (posterUrl && !fanartUrl) {
    fanartUrl = posterUrl;
  }

  return {
    posterUrl,
    fanartUrl,
    source: omdbData?.Title ? 'omdb' : secondaryData?.source || (posterUrl ? 'tvmaze' : 'fallback'),
    title: omdbData?.Title || secondaryData?.title || cleanTitle,
    year: omdbData?.Year ? parseInt(omdbData.Year, 10) : secondaryData?.year || year,
    overview: omdbData?.Plot && omdbData.Plot !== 'N/A' ? omdbData.Plot : secondaryData?.overview,
    genres: omdbData?.Genre && omdbData.Genre !== 'N/A' ? omdbData.Genre.split(', ') : secondaryData?.genres,
    rating: omdbData?.imdbRating && omdbData.imdbRating !== 'N/A' ? parseFloat(omdbData.imdbRating) : secondaryData?.rating,
    cast:
      omdbData?.Actors && omdbData.Actors !== 'N/A'
        ? omdbData.Actors.split(', ').map((a: string) => ({ name: a, role: 'Cast' }))
        : secondaryData?.cast,
    episodes: secondaryData?.episodes,
  };
}
