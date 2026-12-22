import { Router, Request, Response } from 'express';
import {
  getMediaPlaybackSettings,
  saveMediaPlaybackSettings,
  getMediaChapterBookmarks,
  addMediaChapterBookmark,
  deleteMediaChapterBookmark,
} from '../database';
import { getErrorMessage } from '../errorUtils';

export const mediaSettingsRouter = Router();

mediaSettingsRouter.get('/api/media/settings/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!id || !id.trim()) {
      return res.status(400).json({ error: 'Media id is required' });
    }
    const settings = await getMediaPlaybackSettings(id);
    res.json({ success: true, settings });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to fetch settings', details: getErrorMessage(err) });
  }
});

mediaSettingsRouter.post('/api/media/settings/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!id || !id.trim()) {
      return res.status(400).json({ error: 'Media id is required' });
    }
    const { subtitleOffsetMs, lastWatchedSeconds } = req.body || {};
    const safeOffset =
      subtitleOffsetMs !== undefined && Number.isFinite(Number(subtitleOffsetMs))
        ? Math.max(-600000, Math.min(600000, Number(subtitleOffsetMs)))
        : subtitleOffsetMs;
    const safeSeconds =
      lastWatchedSeconds !== undefined && Number.isFinite(Number(lastWatchedSeconds))
        ? Math.max(0, Number(lastWatchedSeconds))
        : lastWatchedSeconds;
    await saveMediaPlaybackSettings(id, safeOffset, safeSeconds);
    res.json({ success: true });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to save settings', details: getErrorMessage(err) });
  }
});

mediaSettingsRouter.get('/api/media/settings/:id/bookmarks', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!id || !id.trim()) {
      return res.status(400).json({ error: 'Media id is required' });
    }
    const bookmarks = await getMediaChapterBookmarks(id.trim());
    res.json({ success: true, bookmarks });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to load chapter bookmarks', details: getErrorMessage(err) });
  }
});

mediaSettingsRouter.post('/api/media/settings/:id/bookmarks', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!id || !id.trim()) {
      return res.status(400).json({ error: 'Media id is required' });
    }
    const { title, timestampSeconds } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Bookmark title is required' });
    }
    const parsedTs = Number(timestampSeconds);
    if (!Number.isFinite(parsedTs) || parsedTs < 0) {
      return res.status(400).json({ error: 'Valid non-negative timestampSeconds is required' });
    }
    const bookmark = await addMediaChapterBookmark(id.trim(), title.trim(), parsedTs);
    res.status(201).json({ success: true, bookmark });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to save chapter bookmark', details: getErrorMessage(err) });
  }
});

mediaSettingsRouter.delete('/api/media/settings/:id/bookmarks/:bookmarkId', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const bookmarkId = req.params.bookmarkId;
    if (!id || !id.trim() || !bookmarkId || !bookmarkId.trim()) {
      return res.status(400).json({ error: 'Media id and bookmark id are required' });
    }
    const removed = await deleteMediaChapterBookmark(id.trim(), bookmarkId.trim());
    if (!removed) {
      return res.status(404).json({ error: 'Bookmark not found' });
    }
    res.json({ success: true, id: bookmarkId.trim() });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to delete chapter bookmark', details: getErrorMessage(err) });
  }
});
