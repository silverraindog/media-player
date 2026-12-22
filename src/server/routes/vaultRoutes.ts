import { Router, Request, Response } from 'express';
import {
  getPersistentStorageInfo,
  getVaultStateFromDisk,
  saveVaultStateToDisk,
  globalSanitizeVaultPaths,
  runVaultIntegrityCheck,
  cleanVaultIntegrityIssues,
} from '../database';
import { isVaultStatePatch } from '../../utils/vaultStateDiff';
import { getErrorMessage } from '../errorUtils';

export const vaultRouter = Router();

// Get persistent storage system diagnostics and directory path
vaultRouter.get('/api/vault/storage-info', (_req: Request, res: Response) => {
  try {
    const info = getPersistentStorageInfo();
    res.json({ success: true, ...info });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to read storage info', message: getErrorMessage(err) });
  }
});

// Load persistent vault state (synced series, folder trees, sync logs, settings)
vaultRouter.get('/api/vault/state', (_req: Request, res: Response) => {
  try {
    const state = getVaultStateFromDisk();
    const storageInfo = getPersistentStorageInfo();
    res.json({
      success: true,
      hasSavedState: Boolean(state),
      state: state || null,
      storageInfo,
    });
  } catch (err: unknown) {
    console.error('Error reading vault state:', err);
    res.status(500).json({ error: 'Failed to load vault state', message: getErrorMessage(err) });
  }
});

// Save persistent vault state (full snapshot or incremental patch) to disk
const handleSaveVaultState = (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({ error: 'Invalid vault state payload' });
    }
    const saved = saveVaultStateToDisk(payload);
    res.json({
      success: true,
      savedAt: saved.lastSavedAt,
      version: saved.version,
      incremental: isVaultStatePatch(payload),
    });
  } catch (err: unknown) {
    console.error('Error saving vault state:', err);
    res.status(500).json({ error: 'Failed to save vault state', message: getErrorMessage(err) });
  }
};

vaultRouter.post('/api/vault/state', handleSaveVaultState);
vaultRouter.patch('/api/vault/state', handleSaveVaultState);

// Download a full backup JSON snapshot of the persistent vault
vaultRouter.get('/api/vault/backup/export', (_req: Request, res: Response) => {
  try {
    const state = getVaultStateFromDisk();
    const storageInfo = getPersistentStorageInfo();
    const backupSnapshot = {
      exportVersion: 1,
      exportedAt: new Date().toISOString(),
      storageInfo,
      state: state || {},
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sambavault-backup-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(backupSnapshot, null, 2));
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to export backup snapshot', message: getErrorMessage(err) });
  }
});

// Restore vault state from an uploaded JSON snapshot
vaultRouter.post('/api/vault/backup/restore', (req: Request, res: Response) => {
  try {
    const { snapshot } = req.body;
    if (!snapshot) {
      return res.status(400).json({ error: 'Missing snapshot payload' });
    }
    const stateToRestore = snapshot.state || snapshot;
    const restored = saveVaultStateToDisk(stateToRestore);
    res.json({
      success: true,
      message: 'Vault state restored successfully from backup',
      restoredAt: restored.lastSavedAt,
      state: restored,
    });
  } catch (err: unknown) {
    res.status(500).json({ error: 'Failed to restore vault backup', message: getErrorMessage(err) });
  }
});

// Global Path Sanitizer endpoint: bulk sweep of SQLite database and vault state for %20 and double slashes
vaultRouter.post('/api/vault/sanitize-paths', async (_req: Request, res: Response) => {
  try {
    const result = await globalSanitizeVaultPaths();
    res.json(result);
  } catch (error: unknown) {
    console.error('Error in global path sanitization:', error);
    res.status(500).json({ error: 'Failed to sanitize paths', message: getErrorMessage(error) });
  }
});

// Library Integrity Check endpoint: scans SQLite vault for broken paths & orphaned metadata
vaultRouter.post('/api/vault/integrity-check', async (req: Request, res: Response) => {
  try {
    const { mountPath } = req.body || {};
    const report = await runVaultIntegrityCheck({
      mountPath: typeof mountPath === 'string' ? mountPath : undefined,
    });
    res.json({ success: true, report });
  } catch (error: unknown) {
    console.error('Error running SQLite vault integrity check:', error);
    res.status(500).json({ error: 'Failed to run library integrity check', message: getErrorMessage(error) });
  }
});

// Library Integrity Cleanup endpoint: purges orphaned metadata, prunes dangling refs, removes broken media records
vaultRouter.post('/api/vault/integrity-cleanup', async (req: Request, res: Response) => {
  try {
    const { removeAllOrphans, removeBrokenMediaIds, clearStaleBlobUrls } = req.body || {};
    const result = await cleanVaultIntegrityIssues({
      removeAllOrphans: Boolean(removeAllOrphans),
      removeBrokenMediaIds: Array.isArray(removeBrokenMediaIds) ? removeBrokenMediaIds : undefined,
      clearStaleBlobUrls: Boolean(clearStaleBlobUrls),
    });
    res.json(result);
  } catch (error: unknown) {
    console.error('Error cleaning SQLite vault integrity issues:', error);
    res.status(500).json({ error: 'Failed to clean integrity issues', message: getErrorMessage(error) });
  }
});

