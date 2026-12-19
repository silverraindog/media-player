import { SambaConfig, SambaShareNode } from '../types';
import {
  sanitizeSambaPath,
  diagnoseSambaPath,
  PathDiagnosticReport,
} from './pathSanitizer';

export type SambaSortField = 'name' | 'size' | 'modified' | 'type';
export type SambaSortOrder = 'asc' | 'desc';

export interface BreadcrumbSegment {
  label: string;
  path: string;
  isRoot: boolean;
  isFolder: boolean;
  nodeId?: string;
}

export interface ScanPerformanceMetrics {
  lastScanDurationMs: number;
  itemsDiscovered: number;
  foldersScanned: number;
  filesScanned: number;
  networkLatencyMs: number;
  scanPath: string;
  scanMode: string;
  timestamp: string;
  responsivenessRating: string;
}

/**
 * Recursively filters sambaTree nodes by a real-time search query matching filename,
 * folder name, path, or matched media title/overview.
 */
export const filterTreeBySearchQuery = (
  nodes: SambaShareNode[],
  query: string
): { filteredNodes: SambaShareNode[]; matchCount: number; matchingIds: Set<string> } => {
  if (!query || !query.trim()) {
    return { filteredNodes: nodes, matchCount: 0, matchingIds: new Set() };
  }

  const q = query.toLowerCase().trim();
  let totalMatches = 0;
  const matchingIds = new Set<string>();

  const filterNode = (node: SambaShareNode): SambaShareNode | null => {
    const nameMatches = node.name.toLowerCase().includes(q);
    const pathMatches = node.path ? node.path.toLowerCase().includes(q) : false;
    const mediaTitleMatches = node.matchedMedia?.title ? node.matchedMedia.title.toLowerCase().includes(q) : false;
    const mediaOverviewMatches = node.matchedMedia?.overview ? node.matchedMedia.overview.toLowerCase().includes(q) : false;
    const directMatch = nameMatches || pathMatches || mediaTitleMatches || mediaOverviewMatches;

    const filteredChildren: SambaShareNode[] = [];
    let childHasMatch = false;

    if (node.children && node.children.length > 0) {
      for (const child of node.children) {
        const filteredChild = filterNode(child);
        if (filteredChild) {
          filteredChildren.push(filteredChild);
          childHasMatch = true;
        }
      }
    }

    if (directMatch || childHasMatch) {
      if (directMatch) {
        totalMatches++;
        matchingIds.add(node.id);
      }
      return {
        ...node,
        children: node.children ? filteredChildren : undefined,
      };
    }

    return null;
  };

  const filteredNodes: SambaShareNode[] = [];
  for (const node of nodes) {
    const fn = filterNode(node);
    if (fn) {
      filteredNodes.push(fn);
    }
  }

  return { filteredNodes, matchCount: totalMatches, matchingIds };
};

/**
 * Parses human-readable file size strings (e.g. "1.4 GB", "500 MB", "24 KB", "1024 B") to bytes.
 */
export const parseFileSizeToBytes = (sizeStr?: string): number => {
  if (!sizeStr) return 0;
  const cleaned = sizeStr.trim().replace(/,/g, '');
  const match = cleaned.match(/^([\d.]+)\s*([a-zA-Z]+)?$/);
  if (!match) return 0;
  const num = parseFloat(match[1]) || 0;
  const unit = (match[2] || 'b').toLowerCase();
  if (unit.startsWith('tb') || unit === 't') return num * 1024 * 1024 * 1024 * 1024;
  if (unit.startsWith('gb') || unit === 'g') return num * 1024 * 1024 * 1024;
  if (unit.startsWith('mb') || unit === 'm') return num * 1024 * 1024;
  if (unit.startsWith('kb') || unit === 'k') return num * 1024;
  return num;
};

/**
 * Recursively sorts Samba directory tree nodes by Name, Size, Date Modified, or File Type.
 */
export const sortSambaNodes = (
  nodes: SambaShareNode[],
  field: SambaSortField,
  order: SambaSortOrder,
  foldersFirst: boolean = true
): SambaShareNode[] => {
  if (!nodes || nodes.length === 0) return [];

  const getExtension = (node: SambaShareNode): string => {
    if (node.type === 'folder') return '';
    const parts = node.name.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  };

  const sorted = [...nodes].sort((a, b) => {
    if (foldersFirst && a.type !== b.type) {
      return a.type === 'folder' ? -1 : 1;
    }

    let comparison = 0;

    if (field === 'name') {
      comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    } else if (field === 'size') {
      const sizeA = parseFileSizeToBytes(a.size);
      const sizeB = parseFileSizeToBytes(b.size);
      comparison = sizeA - sizeB;
      if (comparison === 0) {
        comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      }
    } else if (field === 'modified') {
      const timeA = a.modified ? new Date(a.modified).getTime() : 0;
      const timeB = b.modified ? new Date(b.modified).getTime() : 0;
      comparison = timeA - timeB;
      if (comparison === 0) {
        comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      }
    } else if (field === 'type') {
      const extA = getExtension(a);
      const extB = getExtension(b);
      comparison = extA.localeCompare(extB, undefined, { sensitivity: 'base' });
      if (comparison === 0) {
        comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      }
    }

    return order === 'asc' ? comparison : -comparison;
  });

  return sorted.map((node) => ({
    ...node,
    children: node.children ? sortSambaNodes(node.children, field, order, foldersFirst) : undefined,
  }));
};

/**
 * Computes interactive breadcrumb trail segments from the currently selected node path.
 */
export const getBreadcrumbSegments = (
  selectedNode: SambaShareNode | null,
  sambaConfig: SambaConfig,
  sambaTree: SambaShareNode[]
): BreadcrumbSegment[] => {
  const shareName = sambaConfig.share || 'media';
  const baseMount = sambaConfig.mountPath || sambaConfig.baseMountPath || `/Volumes/${shareName}`;

  const rootSegment: BreadcrumbSegment = {
    label: baseMount,
    path: '',
    isRoot: true,
    isFolder: true,
  };

  if (!selectedNode || !selectedNode.path) {
    return [rootSegment];
  }

  const cleanPath = selectedNode.path.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = cleanPath.split('/').filter(Boolean);

  const segments: BreadcrumbSegment[] = [rootSegment];
  let currentAccPath = '';

  const findNodeByPath = (targetPath: string, nodes: SambaShareNode[]): SambaShareNode | null => {
    for (const node of nodes) {
      if (node.path === targetPath || node.name === targetPath) return node;
      if (node.children) {
        const found = findNodeByPath(targetPath, node.children);
        if (found) return found;
      }
    }
    return null;
  };

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    currentAccPath = currentAccPath ? `${currentAccPath}/${part}` : part;
    const isLast = i === parts.length - 1;
    const matchingNode = findNodeByPath(currentAccPath, sambaTree);

    segments.push({
      label: part,
      path: currentAccPath,
      isRoot: false,
      isFolder: !isLast || matchingNode?.type === 'folder',
      nodeId: matchingNode?.id,
    });
  }

  return segments;
};

export const checkPathDirtyState = (
  path: string
): { isDirty: boolean; reason?: string; score: number; report: PathDiagnosticReport } => {
  if (!path) {
    const emptyReport: PathDiagnosticReport = {
      rawPath: '',
      sanitizedPath: '',
      hasDoubleSlash: false,
      hasMixedSlashes: false,
      hasUnclosedParens: false,
      issues: [],
      isSuspicious: false,
      cleanlinessScore: 100,
    };
    return { isDirty: false, score: 100, report: emptyReport };
  }
  const report = diagnoseSambaPath(path);
  return {
    isDirty: report.isSuspicious,
    reason: report.issues.join('; ') || undefined,
    score: report.cleanlinessScore,
    report,
  };
};

export const cleanPathValue = (rawPath: string): string => {
  if (!rawPath) return '';
  const cleaned = rawPath.replace(/%20/g, ' ').replace(/\/{2,}/g, '/');
  return sanitizeSambaPath(cleaned);
};
