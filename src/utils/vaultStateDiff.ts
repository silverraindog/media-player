export interface VaultStateSections {
  mediaLibrary?: unknown[];
  sambaTree?: unknown[];
  syncLogs?: unknown[];
  sambaConfig?: object;
  classifierSettings?: object;
  mediaExtensionConfig?: object;
  transcodeConfig?: object;
  customCollections?: unknown[];
  removedMediaIds?: string[];
  mediaLibrarySummary?: {
    totalItems: number;
    syncedSeriesCount: number;
  };
  customData?: Record<string, unknown>;
  version?: number;
  lastSavedAt?: string;
}

export interface IdDelta<T = Record<string, unknown>> {
  upserted: T[];
  removedIds: string[];
  order?: string[];
}

export interface SyncLogsDelta {
  added?: Record<string, unknown>[];
  removedIds?: string[];
  replace?: Record<string, unknown>[];
  maxEntries?: number;
}

export interface StringListDelta {
  added: string[];
  removed: string[];
}

export interface ConfigObjectPatch {
  __partial: true;
  set?: Record<string, unknown>;
  deletedKeys?: string[];
}

export interface VaultStatePatch {
  __incremental: true;
  mediaLibraryDelta?: IdDelta<Record<string, unknown>>;
  sambaTreeDelta?: IdDelta<Record<string, unknown>>;
  customCollectionsDelta?: IdDelta<Record<string, unknown>>;
  syncLogsDelta?: SyncLogsDelta;
  removedMediaIdsDelta?: StringListDelta;
  sambaConfigPatch?: ConfigObjectPatch;
  classifierSettingsPatch?: ConfigObjectPatch;
  mediaExtensionConfigPatch?: ConfigObjectPatch;
  transcodeConfigPatch?: ConfigObjectPatch;
  mediaLibrary?: unknown[];
  sambaTree?: unknown[];
  syncLogs?: unknown[];
  customCollections?: unknown[];
  removedMediaIds?: string[];
  sambaConfig?: Record<string, unknown>;
  classifierSettings?: Record<string, unknown>;
  mediaExtensionConfig?: Record<string, unknown>;
  transcodeConfig?: Record<string, unknown>;
}

const DEFAULT_MAX_SYNC_LOGS = 200;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Fast deep structural equality with early exit for comparing config objects and tree nodes.
 */
export function areValuesEqual(a: unknown, b: unknown, depth = 0, budget?: { remaining: number }): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (depth > 16) return false;
  const counter = budget ?? { remaining: 2500 };
  if (--counter.remaining <= 0) return false;

  const aIsArr = Array.isArray(a);
  const bIsArr = Array.isArray(b);
  if (aIsArr !== bIsArr) return false;

  if (aIsArr && bIsArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!areValuesEqual(a[i], b[i], depth + 1, counter)) return false;
    }
    return true;
  }

  const aObj = a as Record<string, unknown>;
  const bObj = b as Record<string, unknown>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  if (aKeys.length !== bKeys.length) return false;

  for (let i = 0; i < aKeys.length; i++) {
    const key = aKeys[i];
    if (!Object.prototype.hasOwnProperty.call(bObj, key)) return false;
    if (!areValuesEqual(aObj[key], bObj[key], depth + 1, counter)) return false;
  }
  return true;
}

/**
 * Compacts a MediaMetadata entry before saving to vault_state.json by stripping
 * session-only blob: URLs and bulky raw text blobs already stored or regenerable.
 */
export function compactVaultMediaItem<T extends object>(item: T): T {
  if (!item || typeof item !== 'object') return item;

  const src = item as unknown as Record<string, unknown>;
  let changed = false;
  let copy: Record<string, unknown> = src;
  const ensureCopy = () => {
    if (!changed) {
      copy = { ...src };
      changed = true;
    }
    return copy;
  };

  if (typeof src.localBlobUrl === 'string' && src.localBlobUrl.startsWith('blob:')) {
    delete ensureCopy().localBlobUrl;
  }
  if (typeof src.playbackUrl === 'string' && src.playbackUrl.startsWith('blob:')) {
    const c = ensureCopy();
    if (c.path) {
      c.playbackUrl = c.path;
    } else {
      delete c.playbackUrl;
    }
  }
  if ('nfoContent' in src && src.nfoContent !== undefined) {
    delete ensureCopy().nfoContent;
  }
  if ('fileContent' in src && src.fileContent !== undefined) {
    delete ensureCopy().fileContent;
  }

  if (Array.isArray(copy.seasons)) {
    let seasonsChanged = false;
    const nextSeasons = (copy.seasons as Array<Record<string, unknown>>).map((season) => {
      if (!season || !Array.isArray(season.episodes)) return season;
      let epsChanged = false;
      const nextEps = (season.episodes as Array<Record<string, unknown>>).map((ep) => {
        if (!ep || typeof ep !== 'object') return ep;
        if (typeof ep.playbackUrl === 'string' && ep.playbackUrl.startsWith('blob:')) {
          epsChanged = true;
          const nextEp = { ...ep };
          if (nextEp.path) {
            nextEp.playbackUrl = nextEp.path;
          } else {
            delete nextEp.playbackUrl;
          }
          return nextEp;
        }
        return ep;
      });
      if (epsChanged) {
        seasonsChanged = true;
        return { ...season, episodes: nextEps };
      }
      return season;
    });
    if (seasonsChanged) {
      ensureCopy().seasons = nextSeasons;
    }
  }

  if (Array.isArray(copy.tracks)) {
    let tracksChanged = false;
    const nextTracks = (copy.tracks as Array<Record<string, unknown>>).map((tr) => {
      if (!tr || typeof tr !== 'object') return tr;
      if (typeof tr.playbackUrl === 'string' && tr.playbackUrl.startsWith('blob:')) {
        tracksChanged = true;
        const nextTr = { ...tr };
        if (nextTr.path) {
          nextTr.playbackUrl = nextTr.path;
        } else {
          delete nextTr.playbackUrl;
        }
        return nextTr;
      }
      return tr;
    });
    if (tracksChanged) {
      ensureCopy().tracks = nextTracks;
    }
  }

  return (changed ? copy : item) as T;
}

export function compactVaultSnapshot(payload: VaultStateSections): VaultStateSections {
  return {
    ...payload,
    mediaLibrary: Array.isArray(payload.mediaLibrary)
      ? payload.mediaLibrary.map((item) =>
          item && typeof item === 'object' ? compactVaultMediaItem(item) : item
        )
      : [],
    removedMediaIds: Array.isArray(payload.removedMediaIds) ? [...payload.removedMediaIds] : [],
  };
}

function getTreeNodeKey(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as Record<string, unknown>;
  return String(n.id || n.path || n.name || '');
}

function diffKeyedCollection<T extends Record<string, unknown>>(
  prevArr: T[] | unknown[] | undefined,
  nextArr: T[] | unknown[] | undefined,
  getKey: (item: T) => string,
  transformItem?: (item: T) => T,
  deepCheckOnRefMismatch = false
): IdDelta<T> | null {
  const prevList = (Array.isArray(prevArr) ? prevArr : []) as T[];
  const nextList = (Array.isArray(nextArr) ? nextArr : []) as T[];

  if (prevList === nextList) return null;

  const prevMap = new Map<string, T>();
  for (let i = 0; i < prevList.length; i++) {
    const k = getKey(prevList[i]);
    if (k) prevMap.set(k, prevList[i]);
  }

  const nextKeys: string[] = [];
  const nextKeySet = new Set<string>();
  const upserted: T[] = [];
  const newlyAddedKeys: string[] = [];

  for (let i = 0; i < nextList.length; i++) {
    const item = nextList[i];
    const k = getKey(item);
    if (!k) continue;
    nextKeys.push(k);
    nextKeySet.add(k);

    const prevItem = prevMap.get(k);
    if (!prevItem) {
      newlyAddedKeys.push(k);
      upserted.push(transformItem ? transformItem(item) : item);
    } else if (prevItem !== item) {
      if (!deepCheckOnRefMismatch || !areValuesEqual(prevItem, item)) {
        upserted.push(transformItem ? transformItem(item) : item);
      }
    }
  }

  const removedIds: string[] = [];
  for (const k of prevMap.keys()) {
    if (!nextKeySet.has(k)) {
      removedIds.push(k);
    }
  }

  // Simulate default prepend-new + update-in-place order on prevList to check if explicit order is needed
  const simulatedKeys: string[] = [...newlyAddedKeys];
  for (let i = 0; i < prevList.length; i++) {
    const k = getKey(prevList[i]);
    if (k && nextKeySet.has(k)) {
      simulatedKeys.push(k);
    }
  }

  let orderChanged = simulatedKeys.length !== nextKeys.length;
  if (!orderChanged) {
    for (let i = 0; i < nextKeys.length; i++) {
      if (simulatedKeys[i] !== nextKeys[i]) {
        orderChanged = true;
        break;
      }
    }
  }

  if (upserted.length === 0 && removedIds.length === 0 && !orderChanged) {
    return null;
  }

  const delta: IdDelta<T> = { upserted, removedIds };
  if (orderChanged) {
    delta.order = nextKeys;
  }
  return delta;
}

function diffSyncLogs(
  prevArr: unknown[] | undefined,
  nextArr: unknown[] | undefined,
  maxEntries = DEFAULT_MAX_SYNC_LOGS
): SyncLogsDelta | null {
  const prevList = (Array.isArray(prevArr) ? prevArr : []) as Array<Record<string, unknown>>;
  const nextList = (Array.isArray(nextArr) ? nextArr : []) as Array<Record<string, unknown>>;

  if (prevList === nextList) return null;
  if (nextList.length === 0) {
    return prevList.length === 0 ? null : { replace: [] };
  }

  const prevIds = new Set(prevList.map((l) => (typeof l?.id === 'string' ? l.id : '')).filter(Boolean));
  const added: Record<string, unknown>[] = [];
  for (let i = 0; i < nextList.length; i++) {
    const entry = nextList[i];
    const id = typeof entry?.id === 'string' ? entry.id : '';
    if (id && !prevIds.has(id)) {
      added.push(entry);
    }
  }

  // Check whether any existing log disappeared unexpectedly (other than tail truncation at maxEntries)
  const nextIds = new Set(nextList.map((l) => (typeof l?.id === 'string' ? l.id : '')).filter(Boolean));
  const removedIds: string[] = [];
  const expectedSurviving = Math.max(0, maxEntries - added.length);
  for (let i = 0; i < prevList.length; i++) {
    const id = typeof prevList[i]?.id === 'string' ? (prevList[i].id as string) : '';
    if (id && !nextIds.has(id) && i < expectedSurviving) {
      removedIds.push(id);
    }
  }

  if (added.length === 0 && removedIds.length === 0) {
    // Only consider unchanged if lengths match or tail truncation happened naturally
    if (prevList.length === nextList.length) return null;
  }

  const delta: SyncLogsDelta = { maxEntries };
  if (added.length > 0) delta.added = added;
  if (removedIds.length > 0) delta.removedIds = removedIds;

  if (!delta.added && !delta.removedIds) {
    return null;
  }
  return delta;
}

function diffStringList(
  prevArr: string[] | undefined,
  nextArr: string[] | undefined
): StringListDelta | null {
  const prevList = Array.isArray(prevArr) ? prevArr : [];
  const nextList = Array.isArray(nextArr) ? nextArr : [];
  if (prevList === nextList) return null;

  const prevSet = new Set(prevList);
  const nextSet = new Set(nextList);

  const added: string[] = [];
  const removed: string[] = [];

  for (const id of nextSet) {
    if (!prevSet.has(id)) added.push(id);
  }
  for (const id of prevSet) {
    if (!nextSet.has(id)) removed.push(id);
  }

  if (added.length === 0 && removed.length === 0) return null;
  return { added, removed };
}

function diffConfigObject(
  prevObj: object | undefined,
  nextObj: object | undefined
): ConfigObjectPatch | null {
  if (prevObj === nextObj) return null;
  if (!isPlainObject(nextObj)) return null;

  if (!isPlainObject(prevObj)) {
    return { __partial: true, set: { ...nextObj } };
  }

  const set: Record<string, unknown> = {};
  const deletedKeys: string[] = [];

  for (const key of Object.keys(nextObj)) {
    if (!Object.prototype.hasOwnProperty.call(prevObj, key) || !areValuesEqual(prevObj[key], nextObj[key])) {
      set[key] = nextObj[key];
    }
  }

  for (const key of Object.keys(prevObj)) {
    if (!Object.prototype.hasOwnProperty.call(nextObj, key)) {
      deletedKeys.push(key);
    }
  }

  if (Object.keys(set).length === 0 && deletedKeys.length === 0) {
    return null;
  }

  const patch: ConfigObjectPatch = { __partial: true };
  if (Object.keys(set).length > 0) patch.set = set;
  if (deletedKeys.length > 0) patch.deletedKeys = deletedKeys;
  return patch;
}

/**
 * Builds an incremental patch containing only the changed segments/items/keys
 * between `prevSnapshot` and `nextPayload`. Returns `null` when nothing changed.
 */
export function buildVaultStatePatch(
  nextPayload: VaultStateSections | null | undefined,
  prevSnapshot: VaultStateSections | null | undefined
): VaultStatePatch | null {
  if (!nextPayload) return null;

  if (!prevSnapshot) {
    const compacted = compactVaultSnapshot(nextPayload);
    return {
      __incremental: true,
      mediaLibrary: compacted.mediaLibrary,
      sambaTree: compacted.sambaTree,
      syncLogs: compacted.syncLogs,
      sambaConfig: compacted.sambaConfig as Record<string, unknown> | undefined,
      classifierSettings: compacted.classifierSettings as Record<string, unknown> | undefined,
      mediaExtensionConfig: compacted.mediaExtensionConfig as Record<string, unknown> | undefined,
      transcodeConfig: compacted.transcodeConfig as Record<string, unknown> | undefined,
      customCollections: compacted.customCollections,
      removedMediaIds: compacted.removedMediaIds,
    };
  }

  const patch: VaultStatePatch = { __incremental: true };
  let hasChanges = false;

  const mediaDelta = diffKeyedCollection(
    prevSnapshot.mediaLibrary,
    nextPayload.mediaLibrary,
    (m) => String((m as Record<string, unknown>)?.id || ''),
    compactVaultMediaItem
  );
  if (mediaDelta) {
    patch.mediaLibraryDelta = mediaDelta;
    hasChanges = true;
  }

  const treeDelta = diffKeyedCollection(
    prevSnapshot.sambaTree,
    nextPayload.sambaTree,
    getTreeNodeKey,
    undefined,
    true
  );
  if (treeDelta) {
    patch.sambaTreeDelta = treeDelta;
    hasChanges = true;
  }

  const collectionsDelta = diffKeyedCollection(
    prevSnapshot.customCollections,
    nextPayload.customCollections,
    (c) => String((c as Record<string, unknown>)?.id || '')
  );
  if (collectionsDelta) {
    patch.customCollectionsDelta = collectionsDelta;
    hasChanges = true;
  }

  const logsDelta = diffSyncLogs(prevSnapshot.syncLogs, nextPayload.syncLogs, DEFAULT_MAX_SYNC_LOGS);
  if (logsDelta) {
    patch.syncLogsDelta = logsDelta;
    hasChanges = true;
  }

  const removedDelta = diffStringList(prevSnapshot.removedMediaIds, nextPayload.removedMediaIds);
  if (removedDelta) {
    patch.removedMediaIdsDelta = removedDelta;
    hasChanges = true;
  }

  const sambaCfgPatch = diffConfigObject(prevSnapshot.sambaConfig, nextPayload.sambaConfig);
  if (sambaCfgPatch) {
    patch.sambaConfigPatch = sambaCfgPatch;
    hasChanges = true;
  }

  const classifierPatch = diffConfigObject(
    prevSnapshot.classifierSettings,
    nextPayload.classifierSettings
  );
  if (classifierPatch) {
    patch.classifierSettingsPatch = classifierPatch;
    hasChanges = true;
  }

  const extPatch = diffConfigObject(
    prevSnapshot.mediaExtensionConfig,
    nextPayload.mediaExtensionConfig
  );
  if (extPatch) {
    patch.mediaExtensionConfigPatch = extPatch;
    hasChanges = true;
  }

  const transcodePatch = diffConfigObject(prevSnapshot.transcodeConfig, nextPayload.transcodeConfig);
  if (transcodePatch) {
    patch.transcodeConfigPatch = transcodePatch;
    hasChanges = true;
  }

  return hasChanges ? patch : null;
}

export function isVaultStatePatch(payload: unknown): payload is VaultStatePatch {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as Record<string, unknown>;
  return Boolean(
    p.__incremental === true ||
      p.mediaLibraryDelta ||
      p.sambaTreeDelta ||
      p.customCollectionsDelta ||
      p.syncLogsDelta ||
      p.removedMediaIdsDelta ||
      p.sambaConfigPatch ||
      p.classifierSettingsPatch ||
      p.mediaExtensionConfigPatch ||
      p.transcodeConfigPatch
  );
}

function applyIdDelta<T extends Record<string, unknown>>(
  existingArr: T[] | unknown[] | undefined,
  delta: IdDelta<T>,
  getKey: (item: T) => string,
  transformItem?: (item: T) => T
): T[] {
  const base = (Array.isArray(existingArr) ? existingArr : []) as T[];
  const removeSet = new Set(Array.isArray(delta.removedIds) ? delta.removedIds : []);
  const upsertedList = Array.isArray(delta.upserted) ? delta.upserted : [];

  const upsertedMap = new Map<string, T>();
  for (let i = 0; i < upsertedList.length; i++) {
    const raw = upsertedList[i];
    const item = transformItem ? transformItem(raw) : raw;
    const k = getKey(item);
    if (k) upsertedMap.set(k, item);
  }

  const mergedByKey = new Map<string, T>();
  const survivingOrder: string[] = [];

  for (let i = 0; i < base.length; i++) {
    const item = base[i];
    const k = getKey(item);
    if (!k || removeSet.has(k)) continue;
    const updated = upsertedMap.get(k);
    if (updated) {
      mergedByKey.set(k, updated);
      upsertedMap.delete(k);
    } else {
      mergedByKey.set(k, item);
    }
    survivingOrder.push(k);
  }

  // Remaining items in upsertedMap are newly added; prepend them in order
  const newKeys: string[] = [];
  for (const [k, item] of upsertedMap.entries()) {
    mergedByKey.set(k, item);
    newKeys.push(k);
  }

  const finalOrder =
    Array.isArray(delta.order) && delta.order.length > 0
      ? delta.order
      : [...newKeys, ...survivingOrder];

  const result: T[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < finalOrder.length; i++) {
    const k = finalOrder[i];
    if (seen.has(k)) continue;
    const item = mergedByKey.get(k);
    if (item) {
      result.push(item);
      seen.add(k);
    }
  }
  for (const [k, item] of mergedByKey.entries()) {
    if (!seen.has(k)) {
      result.push(item);
      seen.add(k);
    }
  }
  return result;
}

function applySyncLogsDelta(existingArr: unknown[] | undefined, delta: SyncLogsDelta): Record<string, unknown>[] {
  if (Array.isArray(delta.replace)) {
    return delta.replace;
  }

  const base = (Array.isArray(existingArr) ? existingArr : []) as Array<Record<string, unknown>>;
  const removeSet = new Set(Array.isArray(delta.removedIds) ? delta.removedIds : []);
  const added = Array.isArray(delta.added) ? delta.added : [];
  const maxEntries = typeof delta.maxEntries === 'number' && delta.maxEntries > 0
    ? delta.maxEntries
    : DEFAULT_MAX_SYNC_LOGS;

  const seen = new Set<string>();
  const merged: Record<string, unknown>[] = [];

  for (let i = 0; i < added.length; i++) {
    const entry = added[i];
    const id = typeof entry?.id === 'string' ? entry.id : '';
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    merged.push(entry);
  }

  for (let i = 0; i < base.length; i++) {
    const entry = base[i];
    const id = typeof entry?.id === 'string' ? (entry.id as string) : '';
    if (id && (removeSet.has(id) || seen.has(id))) continue;
    if (id) seen.add(id);
    merged.push(entry);
    if (merged.length >= maxEntries) break;
  }

  return merged.slice(0, maxEntries);
}

function applyStringListDelta(
  existingArr: string[] | undefined,
  delta: StringListDelta
): string[] {
  const removeSet = new Set(Array.isArray(delta.removed) ? delta.removed : []);
  const merged = new Set<string>();
  if (Array.isArray(existingArr)) {
    for (const id of existingArr) {
      if (id && !removeSet.has(id)) merged.add(id);
    }
  }
  if (Array.isArray(delta.added)) {
    for (const id of delta.added) {
      if (id && !removeSet.has(id)) merged.add(id);
    }
  }
  return Array.from(merged);
}

function applyConfigObjectPatch(
  existingObj: Record<string, unknown> | undefined,
  patch: ConfigObjectPatch
): Record<string, unknown> {
  const next: Record<string, unknown> = isPlainObject(existingObj) ? { ...existingObj } : {};
  if (Array.isArray(patch.deletedKeys)) {
    for (const key of patch.deletedKeys) {
      delete next[key];
    }
  }
  if (isPlainObject(patch.set)) {
    for (const [key, val] of Object.entries(patch.set)) {
      next[key] = val;
    }
  }
  return next;
}

/**
 * Applies either an incremental VaultStatePatch or a partial/full VaultStateSections object
 * onto `existingState` and returns the updated state object.
 */
export function applyVaultStatePatch<T extends VaultStateSections>(
  existingState: T | null | undefined,
  incoming: Partial<VaultStateSections> | VaultStatePatch | null | undefined
): T {
  const base: Record<string, unknown> = isPlainObject(existingState) ? { ...existingState } : {};
  if (!incoming || typeof incoming !== 'object') {
    return base as T;
  }

  const p = incoming as Record<string, unknown>;

  // Direct section replacements (used for initial baseline, backup restore, or legacy callers)
  const directKeys = [
    'mediaLibrary',
    'sambaTree',
    'syncLogs',
    'customCollections',
    'removedMediaIds',
    'sambaConfig',
    'classifierSettings',
    'mediaExtensionConfig',
    'transcodeConfig',
    'mediaLibrarySummary',
    'customData',
  ];

  for (const key of directKeys) {
    if (Object.prototype.hasOwnProperty.call(p, key) && p[key] !== undefined) {
      const val = p[key];
      base[key] =
        key === 'mediaLibrary' && Array.isArray(val)
          ? val.map((item) => compactVaultMediaItem(item as Record<string, unknown>))
          : val;
    }
  }

  // Incremental delta sections
  if (p.mediaLibraryDelta) {
    base.mediaLibrary = applyIdDelta(
      base.mediaLibrary as Record<string, unknown>[] | undefined,
      p.mediaLibraryDelta as IdDelta<Record<string, unknown>>,
      (m) => String(m?.id || ''),
      compactVaultMediaItem
    );
  }
  if (p.sambaTreeDelta) {
    base.sambaTree = applyIdDelta(
      base.sambaTree as Record<string, unknown>[] | undefined,
      p.sambaTreeDelta as IdDelta<Record<string, unknown>>,
      getTreeNodeKey
    );
  }
  if (p.customCollectionsDelta) {
    base.customCollections = applyIdDelta(
      base.customCollections as Record<string, unknown>[] | undefined,
      p.customCollectionsDelta as IdDelta<Record<string, unknown>>,
      (c) => String(c?.id || '')
    );
  }
  if (p.syncLogsDelta) {
    base.syncLogs = applySyncLogsDelta(base.syncLogs as unknown[] | undefined, p.syncLogsDelta as SyncLogsDelta);
  }
  if (p.removedMediaIdsDelta) {
    base.removedMediaIds = applyStringListDelta(base.removedMediaIds as string[] | undefined, p.removedMediaIdsDelta as StringListDelta);
  }

  // Incremental config object patches
  if (p.sambaConfigPatch) {
    base.sambaConfig = applyConfigObjectPatch(base.sambaConfig as Record<string, unknown> | undefined, p.sambaConfigPatch as ConfigObjectPatch);
  }
  if (p.classifierSettingsPatch) {
    base.classifierSettings = applyConfigObjectPatch(
      base.classifierSettings as Record<string, unknown> | undefined,
      p.classifierSettingsPatch as ConfigObjectPatch
    );
  }
  if (p.mediaExtensionConfigPatch) {
    base.mediaExtensionConfig = applyConfigObjectPatch(
      base.mediaExtensionConfig as Record<string, unknown> | undefined,
      p.mediaExtensionConfigPatch as ConfigObjectPatch
    );
  }
  if (p.transcodeConfigPatch) {
    base.transcodeConfig = applyConfigObjectPatch(base.transcodeConfig as Record<string, unknown> | undefined, p.transcodeConfigPatch as ConfigObjectPatch);
  }

  return base as T;
}
