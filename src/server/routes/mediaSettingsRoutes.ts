import { Router, Request, Response } from 'express';
import { getMediaPlaybackSettings, saveMediaPlaybackSettings } from '../database';

export const mediaSettingsRouter = Router();

mediaSettingsRouter.get('/api/media/settings/:id', async (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    if (!id || !id.trim()) {
      return res.status(400).json({ error: 'Media id is required' });
    }
    const settings = await getMediaPlaybackSettings(id);
    res.json({ success: true, settings });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch settings', details: err?.message });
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
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to save settings', details: err?.message });
  }
});
