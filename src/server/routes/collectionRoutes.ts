import { Router, Request, Response } from 'express';
import {
  getAllSmartPlaylists,
  saveSmartPlaylist,
  deleteSmartPlaylist,
  getAllCollectionsFromDb,
  saveCollectionToDb,
  deleteCollectionFromDb,
} from '../database';
import { getErrorMessage } from '../errorUtils';

export const collectionRouter = Router();

// SMART PLAYLISTS API
collectionRouter.get('/api/playlists', async (_req: Request, res: Response) => {
  try {
    const playlists = await getAllSmartPlaylists();
    res.json({ success: true, playlists });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

collectionRouter.post('/api/playlists', async (req: Request, res: Response) => {
  try {
    const playlist = req.body;
    if (!playlist || typeof playlist !== 'object' || Array.isArray(playlist)) {
      return res.status(400).json({ success: false, error: 'Valid playlist object is required' });
    }
    if (!playlist.id || typeof playlist.id !== 'string' || !playlist.name || typeof playlist.name !== 'string') {
      return res.status(400).json({ success: false, error: 'Playlist id and name are required' });
    }
    await saveSmartPlaylist(playlist);
    res.json({ success: true });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

collectionRouter.delete('/api/playlists/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || !id.trim()) {
      return res.status(400).json({ success: false, error: 'Playlist id is required' });
    }
    await deleteSmartPlaylist(id);
    res.json({ success: true });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

// MEDIA COLLECTIONS / UNIVERSES API
collectionRouter.get('/api/collections', async (_req: Request, res: Response) => {
  try {
    const collections = await getAllCollectionsFromDb();
    res.json({ success: true, collections });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

collectionRouter.post('/api/collections', async (req: Request, res: Response) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ success: false, error: 'Valid collection object is required' });
    }
    if (!body.name && !body.title) {
      return res.status(400).json({ success: false, error: 'Collection name is required' });
    }
    const saved = await saveCollectionToDb(body);
    res.json({ success: true, collection: saved });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

collectionRouter.put('/api/collections/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || !id.trim()) {
      return res.status(400).json({ success: false, error: 'Collection id is required' });
    }
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const saved = await saveCollectionToDb({ ...body, id });
    res.json({ success: true, collection: saved });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});

collectionRouter.delete('/api/collections/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || !id.trim()) {
      return res.status(400).json({ success: false, error: 'Collection id is required' });
    }
    await deleteCollectionFromDb(id);
    res.json({ success: true });
  } catch (err: unknown) {
    res.status(500).json({ success: false, message: getErrorMessage(err) });
  }
});
