import type { DbContext } from './thumbnailRepo';

export function createCollectionsRepo(ctx: DbContext) {
  const { getDatabase, persistDbToDisk } = ctx;

  // SMART PLAYLISTS
  async function getAllSmartPlaylists() {
    const db = await getDatabase();
    const res = db.exec('SELECT * FROM smart_playlists ORDER BY created_at DESC');
    if (res.length === 0) return [];

    return res[0].values.map((row: any) => {
      let rules: any = {};
      try {
        rules = JSON.parse(row[3] || '{}');
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing smart playlist rules for', row[0], err);
      }
      return {
        id: row[0],
        name: row[1],
        description: row[2],
        rules,
        createdAt: row[4],
      };
    });
  }

  async function saveSmartPlaylist(playlist: any) {
    const db = await getDatabase();
    db.run(
      `INSERT OR REPLACE INTO smart_playlists (id, name, description, rules_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        playlist.id,
        playlist.name,
        playlist.description || '',
        JSON.stringify(playlist.rules),
        playlist.createdAt || new Date().toISOString(),
      ]
    );
    persistDbToDisk();
  }

  async function deleteSmartPlaylist(id: string) {
    const db = await getDatabase();
    db.run('DELETE FROM smart_playlists WHERE id = ?', [id]);
    persistDbToDisk();
  }

  // MEDIA COLLECTIONS / UNIVERSES
  async function getAllCollectionsFromDb() {
    const db = await getDatabase();
    const res = db.exec(
      'SELECT id, name, description, poster_url, fanart_url, source, folder_path, item_ids_json, excluded_item_ids_json, created_at, updated_at FROM media_collections ORDER BY created_at DESC'
    );
    if (res.length === 0) return [];

    return res[0].values.map((row: any) => {
      let itemIds: string[] = [];
      let excludedItemIds: string[] = [];
      try {
        itemIds = JSON.parse(row[7] || '[]');
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing item_ids_json for collection', row[0], err);
      }
      try {
        excludedItemIds = JSON.parse(row[8] || '[]');
      } catch (err) {
        console.warn('[collectionsRepo] Failed parsing excluded_item_ids_json for collection', row[0], err);
      }
      return {
        id: String(row[0]),
        name: String(row[1]),
        description: row[2] || '',
        posterUrl: row[3] || undefined,
        fanartUrl: row[4] || undefined,
        source: row[5] === 'folder' ? 'folder' : 'custom',
        folderPath: row[6] || undefined,
        itemIds: Array.isArray(itemIds) ? itemIds : [],
        excludedItemIds: Array.isArray(excludedItemIds) ? excludedItemIds : [],
        createdAt: String(row[9] || new Date().toISOString()),
        updatedAt: row[10] ? String(row[10]) : undefined,
      };
    });
  }

  async function saveCollectionToDb(collection: any) {
    const db = await getDatabase();
    const now = new Date().toISOString();
    const id = collection.id || `col-${Date.now()}`;
    const normalized = {
      id,
      name: String(collection.name || 'Untitled Collection').trim(),
      description: collection.description || '',
      posterUrl: collection.posterUrl || null,
      fanartUrl: collection.fanartUrl || null,
      source: collection.source === 'folder' ? 'folder' : 'custom',
      folderPath: collection.folderPath || null,
      itemIds: Array.isArray(collection.itemIds) ? collection.itemIds : [],
      excludedItemIds: Array.isArray(collection.excludedItemIds) ? collection.excludedItemIds : [],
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
        normalized.description,
        normalized.posterUrl,
        normalized.fanartUrl,
        normalized.source,
        normalized.folderPath,
        JSON.stringify(normalized.itemIds),
        JSON.stringify(normalized.excludedItemIds),
        normalized.createdAt,
        normalized.updatedAt,
      ]
    );
    persistDbToDisk();
    return normalized;
  }

  async function deleteCollectionFromDb(id: string) {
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
