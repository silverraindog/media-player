import fs from 'fs';
import os from 'os';
import type { Database } from 'sql.js';
import { applyVaultStatePatch, type VaultStatePatch } from '../../utils/vaultStateDiff';

export interface PersistentVaultState {
  version: number;
  lastSavedAt: string;
  sambaTree?: unknown[];
  mediaLibrary?: unknown[];
  customCollections?: unknown[];
  removedMediaIds?: string[];
  syncLogs?: unknown[];
  sambaConfig?: Record<string, unknown>;
  classifierSettings?: Record<string, unknown>;
  mediaExtensionConfig?: Record<string, unknown>;
  transcodeConfig?: Record<string, unknown>;
  mediaLibrarySummary?: {
    totalItems: number;
    syncedSeriesCount: number;
  };
  customData?: Record<string, unknown>;
}

interface SambaTreeSanitizeNode {
  path?: string | null;
  name?: string | null;
  url?: string | null;
  recommendedFolder?: string | null;
  children?: SambaTreeSanitizeNode[];
}

interface VaultStateStoreDeps {
  dataDir: string;
  dbPath: string;
  vaultStateFile: string;
  getDatabase: () => Promise<Database>;
  persistDbToDisk: () => void;
  persistDbToDiskSync: () => void;
}

export function createVaultStateStore({
  dataDir,
  dbPath,
  vaultStateFile,
  getDatabase,
  persistDbToDisk,
  persistDbToDiskSync,
}: VaultStateStoreDeps) {
  let cachedVaultState: PersistentVaultState | null | undefined = undefined;
  let vaultStatePersistTimer: NodeJS.Timeout | null = null;
  let pendingVaultState: PersistentVaultState | null = null;
  let isWritingVaultState = false;
  let rerunVaultStateWrite = false;

  function getPersistentStorageInfo() {
    const homeDir = os.homedir();
    const existsDb = fs.existsSync(dbPath);
    const existsState = fs.existsSync(vaultStateFile);
    let dbSizeBytes = 0;
    let stateSizeBytes = 0;
    let stateModifiedAt: string | null = null;

    try {
      if (existsDb) {
        dbSizeBytes = fs.statSync(dbPath).size;
      }
      if (existsState) {
        const st = fs.statSync(vaultStateFile);
        stateSizeBytes = st.size;
        stateModifiedAt = st.mtime.toISOString();
      }
    } catch (err) {
      console.warn('[Storage] Failed reading DB or vault state file stats:', err);
    }

    return {
      dataDir,
      dbPath,
      stateFilePath: vaultStateFile,
      isPermanentHomeLocation: dataDir.startsWith(homeDir),
      dbExists: existsDb,
      stateFileExists: existsState,
      dbSizeBytes,
      stateSizeBytes,
      lastSavedAt: stateModifiedAt,
    };
  }

  async function writeVaultStateAsync(snapshot: PersistentVaultState): Promise<void> {
    if (isWritingVaultState) {
      rerunVaultStateWrite = true;
      return;
    }
    isWritingVaultState = true;
    try {
      await fs.promises.mkdir(dataDir, { recursive: true });
      const tempPath = `${vaultStateFile}.tmp`;
      await fs.promises.writeFile(tempPath, JSON.stringify(snapshot), 'utf-8');
      await fs.promises.rename(tempPath, vaultStateFile);
    } catch (e) {
      console.error('[SambaVault Storage] Failed saving vault_state.json to disk:', e);
    } finally {
      isWritingVaultState = false;
      if (rerunVaultStateWrite && pendingVaultState) {
        rerunVaultStateWrite = false;
        void writeVaultStateAsync(pendingVaultState);
      }
    }
  }

  function getVaultStateFromDisk(): PersistentVaultState | null {
    if (cachedVaultState !== undefined) {
      return cachedVaultState;
    }
    try {
      if (fs.existsSync(vaultStateFile)) {
        const raw = fs.readFileSync(vaultStateFile, 'utf-8');
        const parsed = JSON.parse(raw) as PersistentVaultState;
        cachedVaultState = parsed;
        return parsed;
      }
    } catch (e) {
      console.error('[SambaVault Storage] Error reading vault_state.json:', e);
    }
    cachedVaultState = null;
    return null;
  }

  function saveVaultStateToDiskSync(
    state: Partial<PersistentVaultState> | VaultStatePatch
  ): PersistentVaultState {
    const existing = getVaultStateFromDisk() || {
      version: 1,
      lastSavedAt: new Date().toISOString(),
    };

    const merged = applyVaultStatePatch<PersistentVaultState>(existing, state);
    const updated: PersistentVaultState = {
      ...merged,
      version: 1,
      lastSavedAt: new Date().toISOString(),
    };

    cachedVaultState = updated;
    pendingVaultState = updated;
    if (vaultStatePersistTimer) {
      clearTimeout(vaultStatePersistTimer);
      vaultStatePersistTimer = null;
    }

    try {
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      const tempPath = `${vaultStateFile}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(pendingVaultState), 'utf-8');
      fs.renameSync(tempPath, vaultStateFile);
    } catch (e) {
      console.error('[SambaVault Storage] Failed saving vault_state.json synchronously to disk:', e);
    }

    return updated;
  }

  function saveVaultStateToDisk(
    state: Partial<PersistentVaultState> | VaultStatePatch
  ): PersistentVaultState {
    const existing = getVaultStateFromDisk() || {
      version: 1,
      lastSavedAt: new Date().toISOString(),
    };

    const merged = applyVaultStatePatch<PersistentVaultState>(existing, state);
    const updated: PersistentVaultState = {
      ...merged,
      version: 1,
      lastSavedAt: new Date().toISOString(),
    };

    cachedVaultState = updated;
    pendingVaultState = updated;

    if (vaultStatePersistTimer) clearTimeout(vaultStatePersistTimer);
    vaultStatePersistTimer = setTimeout(() => {
      vaultStatePersistTimer = null;
      if (pendingVaultState) {
        void writeVaultStateAsync(pendingVaultState);
      }
    }, 150);

    return updated;
  }

  function flushPendingVaultWritesSync(): void {
    persistDbToDiskSync();
    if (vaultStatePersistTimer) {
      clearTimeout(vaultStatePersistTimer);
      vaultStatePersistTimer = null;
    }
    if (pendingVaultState) {
      try {
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        const tempPath = `${vaultStateFile}.tmp`;
        fs.writeFileSync(tempPath, JSON.stringify(pendingVaultState), 'utf-8');
        fs.renameSync(tempPath, vaultStateFile);
      } catch (e) {
        console.error('[SambaVault Storage] Failed flushing pending vault_state.json on exit:', e);
      }
    }
  }

  function resetVaultStateCache(): void {
    cachedVaultState = null;
    pendingVaultState = null;
    if (vaultStatePersistTimer) {
      clearTimeout(vaultStatePersistTimer);
      vaultStatePersistTimer = null;
    }
  }

  async function globalSanitizeVaultPaths(): Promise<{
    success: boolean;
    fixedCount: number;
    details: {
      thumbnailCacheFixed: number;
      mediaItemsFixed: number;
      watchHistoryFixed: number;
      watchlistFixed: number;
      vaultStateTreeFixed: boolean;
    };
    message: string;
  }> {
    const db = await getDatabase();
    let fixedCount = 0;
    let thumbnailCacheFixed = 0;
    let mediaItemsFixed = 0;
    let watchHistoryFixed = 0;
    let watchlistFixed = 0;

    const clean = (p: string | null | undefined): [string | null, boolean] => {
      if (!p || typeof p !== 'string') return [p || null, false];
      let s = p.replace(/%20/g, ' ');
      s = s.replace(/([^:]\/)\/+/g, '$1');
      return [s, s !== p];
    };

    const selectAllRows = <T extends Record<string, unknown>>(sql: string): T[] => {
      const stmt = db.prepare(sql);
      const rows: T[] = [];
      try {
        while (stmt.step()) {
          rows.push(stmt.getAsObject() as T);
        }
      } finally {
        stmt.free();
      }
      return rows;
    };

    // 1. thumbnail_metadata_cache
    try {
      const rows = selectAllRows<{
        id: string;
        media_path: string | null;
        thumbnail_url: string | null;
        fanart_url: string | null;
      }>(`SELECT id, media_path, thumbnail_url, fanart_url FROM thumbnail_metadata_cache`);
      for (const row of rows) {
        const [newPath, pChanged] = clean(row.media_path);
        const [newThumb, tChanged] = clean(row.thumbnail_url);
        const [newFanart, fChanged] = clean(row.fanart_url);

        if (pChanged || tChanged || fChanged) {
          db.run(
            `UPDATE thumbnail_metadata_cache SET media_path = ?, thumbnail_url = ?, fanart_url = ? WHERE id = ?`,
            [newPath, newThumb, newFanart, row.id]
          );
          thumbnailCacheFixed++;
          fixedCount++;
        }
      }
    } catch (e) {
      console.error('Error sanitizing thumbnail_metadata_cache:', e);
    }

    // 2. media_items
    try {
      const rows = selectAllRows<{
        id: string;
        recommended_folder: string | null;
        poster_url: string | null;
        fanart_url: string | null;
      }>(`SELECT id, recommended_folder, poster_url, fanart_url FROM media_items`);
      for (const row of rows) {
        const [newRec, rChanged] = clean(row.recommended_folder);
        const [newPoster, pChanged] = clean(row.poster_url);
        const [newFanart, fChanged] = clean(row.fanart_url);

        if (rChanged || pChanged || fChanged) {
          db.run(
            `UPDATE media_items SET recommended_folder = ?, poster_url = ?, fanart_url = ? WHERE id = ?`,
            [newRec, newPoster, newFanart, row.id]
          );
          mediaItemsFixed++;
          fixedCount++;
        }
      }
    } catch (e) {
      console.error('Error sanitizing media_items:', e);
    }

    // 3. watch_history_log
    try {
      const rows = selectAllRows<{ id: string; poster_url: string | null }>(
        `SELECT id, poster_url FROM watch_history_log`
      );
      for (const row of rows) {
        const [newPoster, changed] = clean(row.poster_url);
        if (changed) {
          db.run(`UPDATE watch_history_log SET poster_url = ? WHERE id = ?`, [newPoster, row.id]);
          watchHistoryFixed++;
          fixedCount++;
        }
      }
    } catch (e) {
      console.error('Error sanitizing watch_history_log:', e);
    }

    // 4. user_watchlist
    try {
      const rows = selectAllRows<{ id: string; poster_url: string | null }>(
        `SELECT id, poster_url FROM user_watchlist`
      );
      for (const row of rows) {
        const [newPoster, changed] = clean(row.poster_url);
        if (changed) {
          db.run(`UPDATE user_watchlist SET poster_url = ? WHERE id = ?`, [newPoster, row.id]);
          watchlistFixed++;
          fixedCount++;
        }
      }
    } catch (e) {
      console.error('Error sanitizing user_watchlist:', e);
    }

    persistDbToDisk();

    // 5. vault_state.json (sambaTree)
    let vaultStateTreeFixed = false;
    try {
      const vaultState = getVaultStateFromDisk();
      if (vaultState && Array.isArray(vaultState.sambaTree)) {
        const sanitizeNode = (node: SambaTreeSanitizeNode): boolean => {
          let nodeChanged = false;
          if (node.path) {
            const [newP, c] = clean(node.path);
            if (c) {
              node.path = newP;
              nodeChanged = true;
            }
          }
          if (node.name) {
            const [newN, c] = clean(node.name);
            if (c) {
              node.name = newN;
              nodeChanged = true;
            }
          }
          if (node.url) {
            const [newU, c] = clean(node.url);
            if (c) {
              node.url = newU;
              nodeChanged = true;
            }
          }
          if (node.recommendedFolder) {
            const [newR, c] = clean(node.recommendedFolder);
            if (c) {
              node.recommendedFolder = newR;
              nodeChanged = true;
            }
          }
          if (Array.isArray(node.children)) {
            for (const child of node.children) {
              if (sanitizeNode(child)) {
                nodeChanged = true;
              }
            }
          }
          return nodeChanged;
        };

        let treeChanged = false;
        for (const topNode of vaultState.sambaTree as SambaTreeSanitizeNode[]) {
          if (sanitizeNode(topNode)) {
            treeChanged = true;
          }
        }

        if (treeChanged) {
          saveVaultStateToDisk(vaultState);
          vaultStateTreeFixed = true;
          fixedCount++;
        }
      }
    } catch (e) {
      console.error('Error sanitizing vault_state.json sambaTree:', e);
    }

    return {
      success: true,
      fixedCount,
      details: {
        thumbnailCacheFixed,
        mediaItemsFixed,
        watchHistoryFixed,
        watchlistFixed,
        vaultStateTreeFixed,
      },
      message: `Global Path Sanitizer successfully swept SQLite database and vault state, fixing ${fixedCount} path entries.`,
    };
  }

  return {
    getPersistentStorageInfo,
    getVaultStateFromDisk,
    saveVaultStateToDiskSync,
    saveVaultStateToDisk,
    flushPendingVaultWritesSync,
    resetVaultStateCache,
    globalSanitizeVaultPaths,
  };
}
