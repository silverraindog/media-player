import type {
  ClassifierSettings,
  MediaCollection,
  MediaMetadata,
  MediaScanExtensionConfig,
  MediaType,
  SambaConfig,
  SambaShareNode,
  SyncLog,
} from '../types';
import { generateId } from './idGenerator';

export interface ParsedBackupPayload {
  sourceFormat: 'json' | 'csv';
  exportedAt?: string;
  mediaLibrary?: MediaMetadata[];
  customCollections?: MediaCollection[];
  sambaTree?: SambaShareNode[];
  syncLogs?: SyncLog[];
  sambaConfig?: SambaConfig;
  classifierSettings?: ClassifierSettings;
  mediaExtensionConfig?: MediaScanExtensionConfig;
}

export interface BackupPreviewCounts {
  sourceFormat: 'json' | 'csv';
  exportedAt?: string;
  mediaCount: number;
  collectionsCount: number;
  sambaTreeCount: number;
  syncLogsCount: number;
  hasSambaConfig: boolean;
  hasSettings: boolean;
}

export interface BackupSectionSelection {
  mediaLibrary: boolean;
  customCollections: boolean;
  sambaTree: boolean;
  syncLogs: boolean;
  sambaConfig: boolean;
  settings: boolean;
}

export type BackupRestoreMode = 'merge' | 'replace';

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((cell) => cell.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) {
    rows.push(row);
  }
  return rows;
}

function normalizeCsvMediaType(raw: string | undefined): MediaType {
  const v = (raw || '').trim().toLowerCase();
  if (v === 'series' || v === 'tv' || v === 'show') return 'series';
  if (v === 'album' || v === 'music' || v === 'audio') return 'album';
  return 'movie';
}

export function parseBackupFileContent(fileName: string, content: string): {
  payload: ParsedBackupPayload;
  preview: BackupPreviewCounts;
} {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('The selected backup file is empty.');
  }

  const looksCsv = /\.csv$/i.test(fileName) || (!trimmed.startsWith('{') && !trimmed.startsWith('[') && trimmed.includes(','));

  if (looksCsv) {
    const rows = parseCsvRows(trimmed);
    if (rows.length < 2) {
      throw new Error('CSV backup must contain a header row and at least one item row.');
    }
    const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
    const findCol = (...candidates: string[]) =>
      headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

    const idxId = findCol('mediaid', 'id');
    const idxTitle = findCol('title', 'name');
    const idxType = findCol('mediatype', 'type');
    const idxYear = findCol('year');
    const idxRating = findCol('rating');
    const idxGenres = findCol('genres', 'genre');
    const idxOverview = findCol('overview', 'synopsis', 'plot');
    const idxFolder = findCol('recommendedfolder', 'folder', 'path');

    if (idxTitle < 0) {
      throw new Error('CSV header missing a recognizable "Title" column.');
    }

    const mediaItems: MediaMetadata[] = [];
    for (let r = 1; r < rows.length; r += 1) {
      const cols = rows[r];
      const title = (cols[idxTitle] || '').trim();
      if (!title) continue;
      const genresRaw = idxGenres >= 0 ? cols[idxGenres] || '' : '';
      const genres = genresRaw
        .split(/[;|,]/)
        .map((g) => g.trim())
        .filter(Boolean);
      const yearNum = idxYear >= 0 ? Number(cols[idxYear]) : 0;
      const ratingNum = idxRating >= 0 ? Number(cols[idxRating]) : 0;
      const type = idxType >= 0 ? normalizeCsvMediaType(cols[idxType]) : 'movie';
      const folder = idxFolder >= 0 && cols[idxFolder]?.trim() ? cols[idxFolder].trim() : title;

      mediaItems.push({
        id: (idxId >= 0 && cols[idxId]?.trim()) || generateId('csv'),
        type,
        title,
        year: Number.isFinite(yearNum) ? yearNum : 0,
        overview: idxOverview >= 0 ? cols[idxOverview]?.trim() || '' : '',
        genres,
        rating: Number.isFinite(ratingNum) ? ratingNum : 0,
        posterUrl: '',
        recommendedFolderStructure: folder,
        recommendedFilenames: [],
      });
    }

    if (mediaItems.length === 0) {
      throw new Error('No valid media rows found in the CSV file.');
    }

    const payload: ParsedBackupPayload = {
      sourceFormat: 'csv',
      mediaLibrary: mediaItems,
    };

    return {
      payload,
      preview: {
        sourceFormat: 'csv',
        mediaCount: mediaItems.length,
        collectionsCount: 0,
        sambaTreeCount: 0,
        syncLogsCount: 0,
        hasSambaConfig: false,
        hasSettings: false,
      },
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(trimmed);
  } catch {
    throw new Error('Invalid JSON backup file format.');
  }

  if (!parsedRaw || typeof parsedRaw !== 'object') {
    throw new Error('Backup JSON must be an object.');
  }

  const root = parsedRaw as Record<string, unknown>;
  const stateObj =
    root.state && typeof root.state === 'object' && !Array.isArray(root.state)
      ? (root.state as Record<string, unknown>)
      : root;

  const mediaLibrary = Array.isArray(stateObj.mediaLibrary)
    ? (stateObj.mediaLibrary as MediaMetadata[])
    : Array.isArray(root.mediaLibrary)
    ? (root.mediaLibrary as MediaMetadata[])
    : undefined;
  const customCollections = Array.isArray(stateObj.customCollections)
    ? (stateObj.customCollections as MediaCollection[])
    : Array.isArray(root.customCollections)
    ? (root.customCollections as MediaCollection[])
    : undefined;
  const sambaTree = Array.isArray(stateObj.sambaTree) ? (stateObj.sambaTree as SambaShareNode[]) : undefined;
  const syncLogs = Array.isArray(stateObj.syncLogs) ? (stateObj.syncLogs as SyncLog[]) : undefined;
  const sambaConfig =
    stateObj.sambaConfig && typeof stateObj.sambaConfig === 'object'
      ? (stateObj.sambaConfig as SambaConfig)
      : undefined;
  const classifierSettings =
    stateObj.classifierSettings && typeof stateObj.classifierSettings === 'object'
      ? (stateObj.classifierSettings as ClassifierSettings)
      : undefined;
  const mediaExtensionConfig =
    stateObj.mediaExtensionConfig && typeof stateObj.mediaExtensionConfig === 'object'
      ? (stateObj.mediaExtensionConfig as MediaScanExtensionConfig)
      : undefined;

  if (
    !mediaLibrary &&
    !customCollections &&
    !sambaTree &&
    !syncLogs &&
    !sambaConfig &&
    !classifierSettings &&
    !mediaExtensionConfig
  ) {
    throw new Error('No recognizable SambaVault backup sections found in this JSON file.');
  }

  const payload: ParsedBackupPayload = {
    sourceFormat: 'json',
    exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : undefined,
    mediaLibrary,
    customCollections,
    sambaTree,
    syncLogs,
    sambaConfig,
    classifierSettings,
    mediaExtensionConfig,
  };

  return {
    payload,
    preview: {
      sourceFormat: 'json',
      exportedAt: payload.exportedAt,
      mediaCount: mediaLibrary?.length ?? 0,
      collectionsCount: customCollections?.length ?? 0,
      sambaTreeCount: sambaTree?.length ?? 0,
      syncLogsCount: syncLogs?.length ?? 0,
      hasSambaConfig: Boolean(sambaConfig),
      hasSettings: Boolean(classifierSettings || mediaExtensionConfig),
    },
  };
}

export interface SelectiveRestoreOutput {
  mediaLibrary?: MediaMetadata[];
  customCollections?: MediaCollection[];
  sambaTree?: SambaShareNode[];
  syncLogs?: SyncLog[];
  sambaConfig?: SambaConfig;
  classifierSettings?: ClassifierSettings;
  mediaExtensionConfig?: MediaScanExtensionConfig;
}

export function buildSelectiveRestorePayload(
  parsed: ParsedBackupPayload,
  selection: BackupSectionSelection,
  mode: BackupRestoreMode,
  current: {
    mediaLibrary: MediaMetadata[];
    customCollections: MediaCollection[];
    sambaTree: SambaShareNode[];
    syncLogs: SyncLog[];
  }
): SelectiveRestoreOutput {
  const out: SelectiveRestoreOutput = {};

  if (selection.mediaLibrary && parsed.mediaLibrary) {
    if (mode === 'replace') {
      out.mediaLibrary = parsed.mediaLibrary;
    } else {
      const byId = new Map<string, MediaMetadata>();
      for (const item of current.mediaLibrary) {
        if (item?.id) byId.set(item.id, item);
      }
      for (const item of parsed.mediaLibrary) {
        if (item?.id) byId.set(item.id, item);
      }
      out.mediaLibrary = Array.from(byId.values());
    }
  }

  if (selection.customCollections && parsed.customCollections) {
    if (mode === 'replace') {
      out.customCollections = parsed.customCollections;
    } else {
      const byId = new Map<string, MediaCollection>();
      for (const col of current.customCollections) {
        if (col?.id) byId.set(col.id, col);
      }
      for (const col of parsed.customCollections) {
        if (col?.id) byId.set(col.id, col);
      }
      out.customCollections = Array.from(byId.values());
    }
  }

  if (selection.sambaTree && parsed.sambaTree) {
    out.sambaTree = parsed.sambaTree;
  }

  if (selection.syncLogs && parsed.syncLogs) {
    if (mode === 'replace') {
      out.syncLogs = parsed.syncLogs;
    } else {
      const seen = new Set<string>();
      const merged: SyncLog[] = [];
      for (const entry of [...parsed.syncLogs, ...current.syncLogs]) {
        if (entry?.id && !seen.has(entry.id)) {
          seen.add(entry.id);
          merged.push(entry);
        }
      }
      out.syncLogs = merged.slice(0, 200);
    }
  }

  if (selection.sambaConfig && parsed.sambaConfig) {
    out.sambaConfig = parsed.sambaConfig;
  }

  if (selection.settings) {
    if (parsed.classifierSettings) out.classifierSettings = parsed.classifierSettings;
    if (parsed.mediaExtensionConfig) out.mediaExtensionConfig = parsed.mediaExtensionConfig;
  }

  return out;
}
