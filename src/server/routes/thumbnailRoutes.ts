import { Router, Request, Response } from 'express';
import {
  getAllCachedThumbnailsFromDb,
  getCachedThumbnailByPath,
  saveThumbnailToDb,
  batchSaveThumbnailsToDb,
  incrementThumbnailHitInDb,
  clearThumbnailCacheInDb,
  getThumbnailCacheDbStats,
} from '../database';
import { getErrorMessage } from '../errorUtils';

export const thumbnailRouter = Router();

// Get all or single cached thumbnail metadata
thumbnailRouter.get('/api/thumbnails/cache', async (req: Request, res: Response) => {
  try {
    const { path: mediaPath } = req.query;
    if (mediaPath && typeof mediaPath === 'string') {
      const item = await getCachedThumbnailByPath(mediaPath);
      if (item) {
        await incrementThumbnailHitInDb(item.id);
      }
      return res.json({ success: true, item: item || null });
    }

    const items = await getAllCachedThumbnailsFromDb();
    const stats = await getThumbnailCacheDbStats();
    res.json({ success: true, count: items.length, items, stats });
  } catch (error: unknown) {
    console.error('Error fetching thumbnail cache:', error);
    res.status(500).json({ error: 'Failed to fetch thumbnail cache', message: getErrorMessage(error) });
  }
});

// Save single or batch thumbnail metadata to SQLite cache
thumbnailRouter.post('/api/thumbnails/cache', async (req: Request, res: Response) => {
  try {
    const body = req.body;
    if (Array.isArray(body)) {
      const count = await batchSaveThumbnailsToDb(body);
      return res.json({ success: true, message: `Batch saved ${count} thumbnails to SQLite cache`, count });
    }

    if (!body || typeof body !== 'object' || !body.media_path || !body.thumbnail_url) {
      return res.status(400).json({ error: 'media_path and thumbnail_url are required' });
    }

    await saveThumbnailToDb(body);
    res.json({ success: true, message: `Cached thumbnail metadata for ${body.media_path}` });
  } catch (error: unknown) {
    console.error('Error saving thumbnail metadata to SQLite cache:', error);
    res.status(500).json({ error: 'Failed to save thumbnail metadata', message: getErrorMessage(error) });
  }
});

// Increment hit count for thumbnail
thumbnailRouter.post('/api/thumbnails/cache/hit', async (req: Request, res: Response) => {
  try {
    const { path: mediaPath, id } = req.body || {};
    if (!mediaPath && !id) {
      return res.status(400).json({ error: 'path or id is required' });
    }
    await incrementThumbnailHitInDb(mediaPath || id);
    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ error: 'Failed to increment hit', message: getErrorMessage(error) });
  }
});

// Clear or purge thumbnail cache
thumbnailRouter.delete('/api/thumbnails/cache', async (req: Request, res: Response) => {
  try {
    const { path: mediaPath, id } = req.query;
    const target = (typeof mediaPath === 'string' ? mediaPath : undefined) || (typeof id === 'string' ? id : undefined);
    await clearThumbnailCacheInDb(target);
    res.json({
      success: true,
      message: target ? `Evicted thumbnail ${target} from cache` : 'Thumbnail cache cleared successfully',
    });
  } catch (error: unknown) {
    console.error('Error clearing thumbnail cache:', error);
    res.status(500).json({ error: 'Failed to clear thumbnail cache', message: getErrorMessage(error) });
  }
});

// Get cache stats
thumbnailRouter.get('/api/thumbnails/stats', async (_req: Request, res: Response) => {
  try {
    const stats = await getThumbnailCacheDbStats();
    res.json({ success: true, stats });
  } catch (error: unknown) {
    console.error('Error fetching thumbnail cache stats:', error);
    res.status(500).json({ error: 'Failed to fetch cache stats', message: getErrorMessage(error) });
  }
});
