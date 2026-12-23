import { Router, Request, Response } from 'express';
import { MetadataRouterDeps, parseAiJsonSafe, toOptionalInt } from './types';

const CATEGORIZE_CACHE_TTL_MS = 15 * 60 * 1000;
const CATEGORIZE_MAX_CACHE_ENTRIES = 200;

interface LiveArtResult {
  posterUrl?: string;
  fanartUrl?: string;
  overview?: string;
  genres?: string[];
  rating?: number;
  cast?: unknown[];
  episodes?: Array<{
    seasonNumber?: number;
    episodeNumber?: number;
    title?: string;
    airDate?: string;
    plot?: string;
    rating?: number;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

type CategorizePayload = { success: boolean; source: string; data: Record<string, unknown> };

export function registerSearchAndCategorizeRoutes(router: Router, deps: MetadataRouterDeps): void {
  const {
    resolveMediaKnowledge,
    fetchMediaArt,
    fetchSecondaryMetadataFromTVMazeOrTMDB,
    callGeminiWithTimeout,
  } = deps;

  const serverCategorizeCache = new Map<string, { payload: CategorizePayload; expiresAt: number }>();
  const serverCategorizeInFlight = new Map<string, Promise<CategorizePayload>>();

  function setServerCategorizeCache(key: string, payload: CategorizePayload) {
    if (serverCategorizeCache.has(key)) {
      serverCategorizeCache.delete(key);
    } else if (serverCategorizeCache.size >= CATEGORIZE_MAX_CACHE_ENTRIES) {
      const oldest = serverCategorizeCache.keys().next().value;
      if (oldest !== undefined) serverCategorizeCache.delete(oldest);
    }
    serverCategorizeCache.set(key, { payload, expiresAt: Date.now() + CATEGORIZE_CACHE_TTL_MS });
  }

  // Search & Download Metadata for TV Shows, Movies, Music Albums
  router.post('/api/metadata/search', async (req: Request, res: Response) => {
    try {
      const { query, type = 'movie', year } = req.body || {};
      const cleanQuery = typeof query === 'string' ? query.trim() : query ? String(query).trim() : '';
      if (!cleanQuery) {
        return res.status(400).json({ error: 'Query is required' });
      }

      const parsedYear = toOptionalInt(year);
      const fallbackKnowledge: Record<string, unknown> = (resolveMediaKnowledge(cleanQuery, type, parsedYear) || {}) as Record<string, unknown>;
      let liveArt: LiveArtResult = {};

      // Pre-fetch authentic poster & fanart from OMDb / TVMaze / iTunes safely
      try {
        liveArt = ((await fetchMediaArt(cleanQuery, type, parsedYear)) || {}) as LiveArtResult;
        if (liveArt?.posterUrl) fallbackKnowledge.posterUrl = liveArt.posterUrl;
        if (liveArt?.fanartUrl) fallbackKnowledge.fanartUrl = liveArt.fanartUrl;
        if (liveArt?.overview) fallbackKnowledge.overview = liveArt.overview;
        if (liveArt?.genres) fallbackKnowledge.genres = liveArt.genres;
        if (liveArt?.rating) fallbackKnowledge.rating = liveArt.rating;
        if (liveArt?.cast) fallbackKnowledge.cast = liveArt.cast;
      } catch (artErr) {
        console.warn('Live art pre-fetch warning in search:', artErr);
      }

      const prompt = `You are a professional media metadata database scraper and tagger for Kodi, Jellyfin, Plex, Emby, and MusicBrainz.
Extract complete and accurate metadata for the requested ${type}: "${cleanQuery}" ${year ? `(released around ${year})` : ''}.

Return ONLY valid JSON matching this exact structure:
{
  "title": "Exact Official Title",
  "originalTitle": "Original language title if different",
  "type": "${type}",
  "year": 2024,
  "premiered": "YYYY-MM-DD",
  "overview": "Detailed synopsis / plot summary (2-3 paragraphs)",
  "tagline": "Memorable tagline if any",
  "genres": ["Genre1", "Genre2", "Genre3"],
  "rating": 8.5,
  "votes": 125000,
  "runtime": "120 min",
  "directors": ["Director Name"],
  "artists": ["Artist Name"],
  "studio": "Production Studio / Network or Record Label",
  "certification": "PG-13",
  "country": "Country",
  "language": "Language",
  "imdbId": "tt1234567",
  "tmdbId": "12345",
  "recommendedFolderStructure": "e.g. Movies/Title (Year)/ or TV Shows/Title (Year)/Season 01/",
  "recommendedFilenames": [
    "Clean File Naming 1.mkv"
  ]
}
Ensure high factual accuracy.`;

      const aiText = await callGeminiWithTimeout(prompt, 4500);
      if (aiText) {
        const parsedData = parseAiJsonSafe<Record<string, unknown>>(aiText, 'metadataRoutes:search');
        if (parsedData && parsedData.title) {
          parsedData.id = `${type}-${Date.now()}`;
          parsedData.source = liveArt?.posterUrl ? 'omdb-gemini' : 'gemini-ai';
          if (liveArt?.posterUrl) parsedData.posterUrl = liveArt.posterUrl;
          if (liveArt?.fanartUrl) parsedData.fanartUrl = liveArt.fanartUrl;
          const castArr = Array.isArray(parsedData.cast) ? parsedData.cast : [];
          if (liveArt?.cast && castArr.length === 0) parsedData.cast = liveArt.cast;

          return res.json({
            success: true,
            data: { ...fallbackKnowledge, ...parsedData },
          });
        }
      }

      return res.json({
        success: true,
        source: liveArt?.posterUrl ? 'omdb-engine' : 'knowledge-engine',
        data: {
          id: `${type}-${Date.now()}`,
          ...fallbackKnowledge,
        },
      });
    } catch (error: unknown) {
      console.error('Metadata search endpoint fallback:', error);
      const cleanQuery = String(req.body?.query || 'Unknown Media').trim();
      const fallback = (resolveMediaKnowledge(cleanQuery, req.body?.type || 'movie') || {}) as Record<string, unknown>;
      return res.json({
        success: true,
        source: 'error-safe-fallback',
        data: {
          id: `media-${Date.now()}`,
          ...fallback,
        },
      });
    }
  });

  // Dedicated Web Search & AI Categorizer for Movie / Series / Media by Name
  router.post('/api/metadata/categorize', async (req: Request, res: Response) => {
    try {
      const rawName = req.body?.name || req.body?.title || req.body?.query || '';
      const cleanTitle = typeof rawName === 'string' ? rawName.trim() : String(rawName).trim();

      if (!cleanTitle) {
        return res.status(400).json({ error: 'Name/Title is required' });
      }

      const { type = 'all', year } = req.body || {};
      const validYear = toOptionalInt(year);
      const cacheKey = `${cleanTitle.toLowerCase()}|${String(type).toLowerCase()}|${validYear ?? ''}`;

      const cached = serverCategorizeCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        serverCategorizeCache.delete(cacheKey);
        serverCategorizeCache.set(cacheKey, cached);
        res.setHeader('x-categorize-cache', 'HIT');
        return res.json(cached.payload);
      }
      if (cached) serverCategorizeCache.delete(cacheKey);

      const pending = serverCategorizeInFlight.get(cacheKey);
      if (pending) {
        const result = await pending;
        res.setHeader('x-categorize-cache', 'DEDUP');
        return res.json(result);
      }

      const resolveTask = (async (): Promise<CategorizePayload> => {
        let fallbackData: Record<string, unknown> = {};
        try {
          fallbackData = (resolveMediaKnowledge(cleanTitle, type, validYear) || {}) as Record<string, unknown>;
        } catch (knowErr) {
          console.warn('Knowledge resolution fallback error:', knowErr);
          fallbackData = {
            title: cleanTitle,
            type: type !== 'all' ? type : 'movie',
            year: validYear || 2024,
            overview: `${cleanTitle} media entry.`,
            genres: ['Media'],
          };
        }

        let liveArt: LiveArtResult = {};

        try {
          liveArt = ((await fetchMediaArt(cleanTitle, type !== 'all' ? type : undefined, validYear)) || {}) as LiveArtResult;
          if (liveArt?.posterUrl) fallbackData.posterUrl = liveArt.posterUrl;
          if (liveArt?.fanartUrl) fallbackData.fanartUrl = liveArt.fanartUrl;
          if (liveArt?.overview) fallbackData.overview = liveArt.overview;
          if (liveArt?.genres) fallbackData.genres = liveArt.genres;
          if (liveArt?.rating) fallbackData.rating = liveArt.rating;
          if (liveArt?.cast) fallbackData.cast = liveArt.cast;
          if (liveArt?.episodes && liveArt.episodes.length > 0) {
            interface EpisodeItem {
              seasonNumber?: number;
              episodeNumber?: number;
              title?: string;
              airDate?: string;
              plot?: string;
              rating?: number;
              [key: string]: unknown;
            }
            const seasonMap = new Map<number, EpisodeItem[]>();
            liveArt.episodes.forEach((ep) => {
              const s = ep.seasonNumber || 1;
              if (!seasonMap.has(s)) seasonMap.set(s, []);
              seasonMap.get(s)!.push(ep);
            });
            fallbackData.seasons = Array.from(seasonMap.entries())
              .sort(([a], [b]) => a - b)
              .map(([sNum, eps]) => ({
                seasonNumber: sNum,
                name: sNum === 0 ? 'Specials' : `Season ${sNum}`,
                episodeCount: eps.length,
                episodes: eps,
              }));
          }
        } catch (artErr) {
          console.warn('Live art pre-fetch warning in categorize:', artErr);
        }

        const prompt = `You are a real-time web media scraper and encyclopedic category resolver for Kodi, Jellyfin, Plex, IMDb, and TMDB.
Perform a web search and metadata categorization for the media item named: "${cleanTitle}" ${validYear ? `(year: ${validYear})` : ''} ${type !== 'all' ? `(preferred type: ${type})` : ''}.

Standard top-level categories include:
- Sci-Fi (Science Fiction, Cyberpunk, Dystopian, Space Exploration)
- Drama (Emotional, Character-driven, Social, Historical, Prestige)
- Comedy (Humor, Satire, Sitcom, Dark Comedy, Parody)
- Action (High-energy, Martial arts, Superheroes, Explosive)
- Thriller (Suspense, Psychological, Mystery thriller, Espionage)
- Crime (True crime, Gangster, Noir, Police procedural, Heist)
- Horror (Supernatural, Psychological horror, Monster, Slasher)
- Animation (Animated films, Anime, 3D CGI, Cartoons)
- Documentary (Real-life, Science, Nature, History, Docuseries)
- Romance (Love stories, Rom-Coms, Passion, Melodrama)
- Fantasy (Mythical, Magic, Supernatural adventure)
- Mystery (Whodunit, Detective investigations, Puzzles)
- Adventure (Quests, Survival, Global journeys)
- Family (All-ages, Children, Uplifting)
- Music (Musicals, Concert films, Music albums)

Return a single JSON object with EXACT structure:
{
  "title": "Exact Official Title",
  "originalTitle": "Original title if foreign language",
  "type": "movie" or "series" or "album",
  "year": 2024,
  "primaryCategory": "Sci-Fi" or "Drama" or "Comedy" or "Action" or "Thriller" or "Crime" or "Horror" or "Animation" or "Documentary" or "Romance" or "Fantasy",
  "genres": ["PrimaryGenre", "SecondaryGenre1", "SecondaryGenre2"],
  "tags": ["keyword1", "keyword2", "keyword3"],
  "overview": "Clear 2-3 paragraph summary of the plot and premise",
  "tagline": "Official memorable tagline",
  "rating": 8.7,
  "votes": 150000,
  "runtime": "135 min" or "55 min/ep",
  "directors": ["Director or Show Creator Name"],
  "studio": "Original Network / Production Studio (e.g. HBO, Netflix, Apple TV+, Warner Bros, A24)",
  "certification": "PG-13" or "R" or "TV-MA" or "TV-14" or "PG",
  "country": "Country of origin",
  "language": "Original language",
  "imdbId": "tt0000000",
  "tmdbId": "00000",
  "recommendedFolderStructure": "Movies/Title (Year)/ or TV Shows/Title (Year)/Season 01/ or Music/Artist/Album (Year)/",
  "recommendedFilenames": [
    "Title (Year) [1080p].mkv",
    "movie.nfo",
    "poster.jpg"
  ],
  "posterUrl": "",
  "fanartUrl": "",
  "seasons": [
    {
      "seasonNumber": 1,
      "name": "Season 1",
      "episodeCount": 8,
      "episodes": [
        {
          "episodeNumber": 1,
          "seasonNumber": 1,
          "title": "Episode Title",
          "airDate": "2024-01-01",
          "plot": "Synopsis of episode 1",
          "rating": 8.5
        }
      ]
    }
  ]
}`;

        const aiText = await callGeminiWithTimeout(prompt, 4500);
        if (aiText) {
          const parsed = parseAiJsonSafe<Record<string, unknown>>(aiText, 'metadataRoutes:categorize');
          if (parsed && parsed.title) {
            parsed.id = `${parsed.type || 'media'}-${Date.now()}`;
            parsed.source = liveArt?.posterUrl ? 'omdb-gemini-categorizer' : 'gemini-ai-categorizer';
            if (liveArt?.posterUrl) parsed.posterUrl = liveArt.posterUrl;
            if (liveArt?.fanartUrl) parsed.fanartUrl = liveArt.fanartUrl;
            const parsedCast = Array.isArray(parsed.cast) ? parsed.cast : [];
            if (liveArt?.cast && parsedCast.length === 0) parsed.cast = liveArt.cast;

            const payload: CategorizePayload = {
              success: true,
              source: 'gemini-web-search',
              data: { ...fallbackData, ...parsed },
            };
            setServerCategorizeCache(cacheKey, payload);
            return payload;
          }
        }

        const fallbackPayload: CategorizePayload = {
          success: true,
          source: liveArt?.posterUrl ? 'omdb-web-resolver' : 'encyclopedic-web-resolver',
          data: {
            id: `${fallbackData.type || 'media'}-${Date.now()}`,
            ...fallbackData,
          },
        };
        setServerCategorizeCache(cacheKey, fallbackPayload);
        return fallbackPayload;
      })();

      serverCategorizeInFlight.set(cacheKey, resolveTask);
      try {
        const responsePayload = await resolveTask;
        return res.json(responsePayload);
      } finally {
        serverCategorizeInFlight.delete(cacheKey);
      }
    } catch (error: unknown) {
      console.error('Categorize endpoint fallback:', error);
      const rawName = req.body?.name || req.body?.title || req.body?.query || 'Unknown Media';
      const cleanTitle = typeof rawName === 'string' ? rawName.trim() : String(rawName).trim();
      const validYear = toOptionalInt(req.body?.year);
      let fallback: Record<string, unknown> = {};
      try {
        fallback = (resolveMediaKnowledge(cleanTitle, req.body?.type || 'all', validYear) || {}) as Record<string, unknown>;
      } catch (fallbackErr) {
        console.warn('[metadataRoutes:categorize] resolveMediaKnowledge failed:', fallbackErr);
        fallback = {
          title: cleanTitle,
          type: req.body?.type || 'movie',
          year: validYear || 2024,
          overview: `${cleanTitle} media entry.`,
          genres: ['Media'],
        };
      }
      return res.json({
        success: true,
        source: 'offline-knowledge-engine',
        data: {
          id: `media-${Date.now()}`,
          ...fallback,
        },
      });
    }
  });

  // Dedicated Secondary Fallback Provider endpoint (TVMaze / TMDB / iTunes)
  router.post('/api/metadata/secondary-fallback', async (req: Request, res: Response) => {
    try {
      const { name, title, type = 'series', year } = req.body || {};
      const query = String(name || title || '').trim();
      if (!query) {
        return res.status(400).json({ error: 'title or name parameter is required' });
      }

      const secondaryData = await fetchSecondaryMetadataFromTVMazeOrTMDB(
        query,
        type,
        toOptionalInt(year)
      );

      if (!secondaryData) {
        return res.status(404).json({
          success: false,
          error: `Secondary provider could not resolve metadata for "${query}".`,
        });
      }

      return res.json({
        success: true,
        provider: 'secondary-metadata-service',
        source: secondaryData.source,
        data: {
          id: `secondary-${Date.now()}`,
          ...secondaryData,
        },
      });
    } catch (error: unknown) {
      console.error('Secondary metadata fallback endpoint error:', error);
      const msg = error instanceof Error ? error.message : 'Server error';
      return res.status(500).json({ success: false, error: msg });
    }
  });
}
