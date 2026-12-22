import type { SmartPlaylist, SmartPlaylistRules, MediaCollection } from '../../types';
import { generateId } from '../../utils/idGenerator';
import type { DbContext } from './thumbnailRepo';
import { queryRows } from './sqlHelpers';

interface SmartPlaylistRow {
  id: string;
  name: string;
  description?: string | null;
  rules_json?: string | null;
  created_at?: string | null;
}

interface MediaCollectionRow {
  id: string;
  name: string;
  description?: string | null;
  poster_url?: string | null;
  fanart_url?: string | null;
  source?: string | null;
  folder_path?: string | null;
  item_ids_json?: string | null;
  excluded_item_ids_json?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export type SaveSmartPlaylistInput = Pick<SmartPlaylist, 'id' | 'name'> & Partial<Omit<SmartPlaylist, 'id' | 'name'>>;
export type SaveCollectionInput = Partial<MediaCollection> & { title?: string };

export function createCollectionsRepo(ctx: DbContext) {
  const { getDatabase, persistDbToDisk } = ctx;

  // SMART PLAYLISTS
  async function getAllSmartPlaylists(): Promise<SmartPlaylist[]> {
    const db = await getDatabase();
    const rows = queryRows<SmartPlaylistRow>(
      db,
      'SELECT id, name, description, rules_json, created_at FROM smart_playlists ORDER BY created_at DESC'
    );

    return rows.map((row) => {
      let rules: SmartPlaylistRules = {};
      try {
        const parsed: unknown = JSON.parse(row.rules_json || '{}');
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          rules = parsed as SmartPlaylistRules;
        }
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing smart playlist rules for', row.id, err);
      }
      return {
        id: String(row.id),
        name: String(row.name),
        description: row.description || '',
        rules,
        createdAt: String(row.created_at || new Date().toISOString()),
      };
    });
  }

  async function saveSmartPlaylist(playlist: SaveSmartPlaylistInput): Promise<void> {
    const db = await getDatabase();
    db.run(
      `INSERT OR REPLACE INTO smart_playlists (id, name, description, rules_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        playlist.id,
        playlist.name,
        playlist.description || '',
        JSON.stringify(playlist.rules || {}),
        playlist.createdAt || new Date().toISOString(),
      ]
    );
    persistDbToDisk();
  }

  async function deleteSmartPlaylist(id: string): Promise<void> {
    const db = await getDatabase();
    db.run('DELETE FROM smart_playlists WHERE id = ?', [id]);
    persistDbToDisk();
  }

  // MEDIA COLLECTIONS / UNIVERSES
  async function getAllCollectionsFromDb(): Promise<MediaCollection[]> {
    const db = await getDatabase();
    const rows = queryRows<MediaCollectionRow>(
      db,
      'SELECT id, name, description, poster_url, fanart_url, source, folder_path, item_ids_json, excluded_item_ids_json, created_at, updated_at FROM media_collections ORDER BY created_at DESC'
    );

    return rows.map((row) => {
      let itemIds: string[] = [];
      let excludedItemIds: string[] = [];
      try {
        const parsed: unknown = JSON.parse(row.item_ids_json || '[]');
        if (Array.isArray(parsed)) itemIds = parsed.map((entry) => String(entry));
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing item_ids_json for collection', row.id, err);
      }
      try {
        const parsed: unknown = JSON.parse(row.excluded_item_ids_json || '[]');
        if (Array.isArray(parsed)) excludedItemIds = parsed.map((entry) => String(entry));
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing excluded_item_ids_json for collection', row.id, err);
      }
      return {
        id: String(row.id),
        name: String(row.name),
        description: row.description || '',
        posterUrl: row.poster_url || undefined,
        fanartUrl: row.fanart_url || undefined,
        source: row.source === 'folder' ? 'folder' : 'custom',
        folderPath: row.folder_path || undefined,
        itemIds,
        excludedItemIds,
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: row.updated_at ? String(row.updated_at) : undefined,
      };
    });
  }

  async function saveCollectionToDb(collection: SaveCollectionInput): Promise<MediaCollection> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    const id = collection.id || generateId('col');
    const resolvedName = String(collection.name || collection.title || 'Untitled Collection').trim();
    const normalized: MediaCollection = {
      id,
      name: resolvedName,
      description: collection.description || '',
      posterUrl: collection.posterUrl || undefined,
      fanartUrl: collection.fanartUrl || undefined,
      source: collection.source === 'folder' ? 'folder' : 'custom',
      folderPath: collection.folderPath || undefined,
      itemIds: Array.isArray(collection.itemIds) ? collection.itemIds.map((entry) => String(entry)) : [],
      excludedItemIds: Array.isArray(collection.excludedItemIds)
        ? collection.excludedItemIds.map((entry) => String(entry))
        : [],
      createdAt: collection.createdAt || now,
      updatedAt: now,
    };
    db.run(
      `INSERT OR REPLACE INTO media_collections
        (id, name, description, poster_url, fanart_url, source, folder_path, item_ids_json, excluded_item_ids_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        normalized.id,
        normalized.name,
        normalized.description || '',
        normalized.posterUrl || null,
        normalized.fanartUrl || null,
        normalized.source,
        normalized.folderPath || null,
        JSON.stringify(normalized.itemIds),
        JSON.stringify(normalized.excludedItemIds || []),
        normalized.createdAt,
        normalized.updatedAt || now,
      ]
    );
    persistDbToDisk();
    return normalized;
  }

  async function deleteCollectionFromDb(id: string): Promise<void> {
    const db = await getDatabase();
    db.run('DELETE FROM media_collections WHERE id = ?', [id]);
    persistDbToDisk();
  }

  return {
    getAllSmartPlaylists,
    saveSmartPlaylist,
    deleteSmartPlaylist,
    getAllCollectionsFromDb,
    saveCollectionToDb,
    deleteCollectionFromDb,
  };
}
