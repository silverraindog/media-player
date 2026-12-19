/// <reference lib="webworker" />
import {
  MediaMetadata,
  MediaScanExtensionConfig,
  SambaShareNode,
} from '../types';
import {
  DEFAULT_MEDIA_SCAN_CONFIG,
  extractMediaFromNodeEntries,
  NodeExtractionTaskEntry,
  parseTitleAndYear,
  detectMediaType,
} from '../utils/mediaParserCore';

export interface RawScannedItemInput {
  path?: string;
  rel_path?: string;
  name?: string;
  is_dir?: boolean;
  size_str?: string;
}

export type ScannerWorkerRequest =
  | {
      id: number;
      type: 'PING';
    }
  | {
      id: number;
      type: 'EXTRACT_NODES_CHUNK';
      payload: {
        entries: NodeExtractionTaskEntry[];
        config?: MediaScanExtensionConfig;
      };
    }
  | {
      id: number;
      type: 'PARSE_RAW_FILES_CHUNK';
      payload: {
        files: RawScannedItemInput[];
        effectivePrefix: string;
        config?: MediaScanExtensionConfig;
      };
    }
  | {
      id: number;
      type: 'BUILD_TREE_FROM_ITEMS';
      payload: {
        items: RawScannedItemInput[];
        effectivePrefix: string;
      };
    };

export type ScannerWorkerResponse =
  | {
      id: number;
      ok: true;
      type: 'PONG';
      durationMs: number;
    }
  | {
      id: number;
      ok: true;
      type: 'EXTRACT_RESULT';
      items: MediaMetadata[];
      processedCount: number;
      durationMs: number;
    }
  | {
      id: number;
      ok: true;
      type: 'PARSE_RAW_RESULT';
      parsedEntries: Array<{
        path: string;
        name: string;
        title: string;
        year: number;
        season?: number;
        episode?: number;
        mediaType: 'movie' | 'series' | 'album';
      }>;
      processedCount: number;
      durationMs: number;
    }
  | {
      id: number;
      ok: true;
      type: 'BUILD_TREE_RESULT';
      roots: SambaShareNode[];
      fileCount: number;
      folderCount: number;
      durationMs: number;
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<ScannerWorkerRequest>) => {
  const req = event.data;
  const startedAt = performance.now();

  try {
    if (req.type === 'PING') {
      const resp: ScannerWorkerResponse = {
        id: req.id,
        ok: true,
        type: 'PONG',
        durationMs: performance.now() - startedAt,
      };
      ctx.postMessage(resp);
      return;
    }

    if (req.type === 'EXTRACT_NODES_CHUNK') {
      const { entries, config } = req.payload;
      const items = extractMediaFromNodeEntries(entries, config || DEFAULT_MEDIA_SCAN_CONFIG);
      const resp: ScannerWorkerResponse = {
        id: req.id,
        ok: true,
        type: 'EXTRACT_RESULT',
        items,
        processedCount: entries.length,
        durationMs: performance.now() - startedAt,
      };
      ctx.postMessage(resp);
      return;
    }

    if (req.type === 'PARSE_RAW_FILES_CHUNK') {
      const { files, effectivePrefix } = req.payload;
      const parsedEntries = files.map((item) => {
        const cleanRel = (item.rel_path || item.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        const fullPath = item.path || (effectivePrefix ? `${effectivePrefix}/${cleanRel}` : cleanRel);
        const name = item.name || cleanRel.split('/').pop() || cleanRel;
        const parsed = parseTitleAndYear(name);
        const mediaType = detectMediaType(fullPath);
        return {
          path: fullPath,
          name,
          title: parsed.title,
          year: parsed.year,
          season: parsed.season,
          episode: parsed.episode,
          mediaType,
        };
      });

      const resp: ScannerWorkerResponse = {
        id: req.id,
        ok: true,
        type: 'PARSE_RAW_RESULT',
        parsedEntries,
        processedCount: files.length,
        durationMs: performance.now() - startedAt,
      };
      ctx.postMessage(resp);
      return;
    }
    if (req.type === 'BUILD_TREE_FROM_ITEMS') {
      const { items, effectivePrefix } = req.payload;
      const nodeMap = new Map<string, SambaShareNode>();
      const roots: SambaShareNode[] = [];
      let fileCount = 0;
      let folderCount = 0;

      const ensureFolderPath = (segments: string[], fullPathPrefix: string) => {
        let parentList = roots;
        let accRel = '';
        for (let s = 0; s < segments.length; s++) {
          const seg = segments[s];
          accRel = accRel ? `${accRel}/${seg}` : seg;
          let folderNode = nodeMap.get(accRel);
          if (!folderNode) {
            folderNode = {
              id: `folder-${accRel.replace(/[^a-zA-Z0-9]/g, '-')}`,
              name: seg,
              path: fullPathPrefix ? `${fullPathPrefix}/${accRel}` : accRel,
              type: 'folder',
              children: [],
            };
            nodeMap.set(accRel, folderNode);
            parentList.push(folderNode);
          }
          if (!folderNode.children) folderNode.children = [];
          parentList = folderNode.children;
        }
        return parentList;
      };

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const cleanRel = (item.rel_path || item.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleanRel) continue;
        const parts = cleanRel.split('/').filter(Boolean);
        if (item.is_dir) {
          folderCount++;
          ensureFolderPath(parts, effectivePrefix);
        } else {
          fileCount++;
          const parentSegments = parts.slice(0, -1);
          const targetList = parentSegments.length > 0 ? ensureFolderPath(parentSegments, effectivePrefix) : roots;
          targetList.push({
            id: `file-${cleanRel.replace(/[^a-zA-Z0-9]/g, '-')}`,
            name: item.name || parts[parts.length - 1],
            path: item.path || `${effectivePrefix}/${cleanRel}`,
            type: 'file',
            size: item.size_str,
          });
        }
      }

      const resp: ScannerWorkerResponse = {
        id: req.id,
        ok: true,
        type: 'BUILD_TREE_RESULT',
        roots,
        fileCount,
        folderCount,
        durationMs: performance.now() - startedAt,
      };
      ctx.postMessage(resp);
      return;
    }
  } catch (err: any) {
    const resp: ScannerWorkerResponse = {
      id: req.id,
      ok: false,
      error: err?.message || String(err),
    };
    ctx.postMessage(resp);
  }
};
