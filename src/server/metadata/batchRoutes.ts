import { Router, Request, Response } from 'express';
import { MetadataRouterDeps, parseAiJsonSafe, toOptionalInt } from './types';

export function registerBatchMetadataRoutes(router: Router, deps: MetadataRouterDeps): void {
  const { resolveMediaKnowledge, fetchFromOMDb, callGeminiWithTimeout, getGenAI } = deps;

  // Batch Categorizer for multiple raw media titles or filenames
  router.post('/api/metadata/batch-categorize', async (req: Request, res: Response) => {
    try {
      const { items } = req.body || {};
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'items array is required' });
      }

      const ai = getGenAI();
      if (!ai) {
        const results = items.map((item: any, idx: number) => {
          const title = typeof item === 'string' ? item : String(item?.title || item?.name || 'Untitled');
          const lower = title.toLowerCase();
          let genres = ['Drama'];
          let type: 'movie' | 'series' | 'album' = 'movie';

          if (/star|alien|space|matrix|cyber|dune|interstellar|robot|avatar|severance/i.test(lower)) genres = ['Sci-Fi', 'Drama'];
          else if (/comedy|funny|office|ted|friends|hangover/i.test(lower)) genres = ['Comedy'];
          else if (/bad|crime|godfather|sopranos|wire|dexter|fargo/i.test(lower)) genres = ['Crime', 'Thriller'];
          else if (/horror|conjuring|halloween|saw|scream/i.test(lower)) genres = ['Horror'];
          else if (/action|mission|wick|batman|avengers/i.test(lower)) genres = ['Action', 'Thriller'];

          if (/s\d{1,2}e\d{1,2}|season|series|breaking bad|severance|stranger things/i.test(lower)) type = 'series';

          return {
            id: `batch-cat-${idx}-${Date.now()}`,
            originalInput: title,
            title,
            type,
            year: 2024,
            primaryCategory: genres[0],
            genres,
            status: 'categorized',
          };
        });

        return res.json({ success: true, results, source: 'local-categorizer' });
      }

      const prompt = `Categorize the following media titles into standard genres (Sci-Fi, Drama, Comedy, Action, Thriller, Crime, Horror, Animation, Documentary, Romance, Fantasy):
Titles:
${JSON.stringify(items.slice(0, 20), null, 2)}

Return a JSON array where each object has:
[
  {
    "originalInput": "raw_string",
    "title": "Official Title",
    "type": "movie" or "series" or "album",
    "year": 2024,
    "primaryCategory": "CategoryName",
    "genres": ["Genre1", "Genre2"],
    "rating": 8.5
  }
]`;

      const localFallbackResults = items.map((item: any) => {
        const itemTitle = typeof item === 'string' ? item : String(item?.title || item?.name || 'Unknown');
        const itemType = typeof item === 'object' && item ? item.type : 'all';
        const resolved = resolveMediaKnowledge(itemTitle, itemType);
        return {
          originalInput: itemTitle,
          title: resolved.title,
          type: resolved.type,
          year: resolved.year,
          primaryCategory: resolved.primaryCategory,
          genres: resolved.genres,
          rating: resolved.rating,
        };
      });

      const aiText = await callGeminiWithTimeout(prompt, 4500);
      if (aiText) {
        const results = parseAiJsonSafe<any[]>(aiText, 'metadataRoutes:batch-categorize');
        if (Array.isArray(results) && results.length > 0) {
          return res.json({
            success: true,
            results,
            source: 'gemini-ai-batch',
          });
        }
      }

      return res.json({
        success: true,
        results: localFallbackResults,
        source: 'local-batch-resolver',
      });
    } catch (error: any) {
      console.error('Batch categorize fallback:', error);
      return res.json({
        success: true,
        results: [],
        source: 'fallback',
      });
    }
  });

  // Batch processing endpoint to enrich multiple media items with missing metadata/artwork
  router.post('/api/metadata/batch-enrich', async (req: Request, res: Response) => {
    try {
      const { items } = req.body || {};
      if (!items || !Array.isArray(items)) {
        return res.status(400).json({ error: 'Items array is required' });
      }

      const results: any[] = [];
      const ai = getGenAI();

      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        let enrichedData: any = null;

        if (!item.hasPoster || !item.hasSynopsis || item.forcePosterRepair) {
          const omdb = await fetchFromOMDb(String(item.title || ''), item.type, toOptionalInt(item.year));
          if (omdb && omdb.Response !== 'False') {
            enrichedData = {
              id: item.id,
              title: omdb.Title || item.title,
              year: parseInt(omdb.Year, 10) || toOptionalInt(item.year) || item.year,
              overview: item.hasSynopsis && !item.forcePosterRepair ? undefined : omdb.Plot,
              posterUrl: omdb.Poster !== 'N/A' ? omdb.Poster : undefined,
              rating: parseFloat(omdb.imdbRating) || undefined,
              genres: omdb.Genre ? omdb.Genre.split(', ') : undefined,
              cast: omdb.Actors ? omdb.Actors.split(', ').map((a: string) => ({ name: a, role: 'Cast' })) : undefined,
              source: 'omdb-batch',
            };
          }
        }

        if (ai) {
          if (!enrichedData) enrichedData = { id: item.id, title: item.title, source: 'ai-pending' };
          enrichedData.triggerAiFanart = (item.forcePosterRepair || !item.hasPoster) && (!enrichedData || !enrichedData.posterUrl);
          enrichedData.triggerAiSynopsis = !item.hasSynopsis && (!enrichedData || !enrichedData.overview);
        }

        if (enrichedData) {
          results.push(enrichedData);
        }
      }

      return res.json({ success: true, results });
    } catch (err) {
      console.error('Batch enrich error:', err);
      return res.status(500).json({ error: 'Batch processing failed' });
    }
  });
}
