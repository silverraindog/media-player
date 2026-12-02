import { SambaShareNode } from '../types';
import { diagnoseSambaPath, sanitizeSambaPath } from './pathSanitizer';

export interface SanitizationLogEntry {
  id: string;
  timestamp: number;
  nodeName: string;
  nodeType: 'folder' | 'file';
  rawPath: string;
  sanitizedPath: string;
  wasCorrected: boolean;
  dirtyReasons: string[];
  transformationsApplied: string[];
  source: string;
}

export interface AnalyzePathOptions {
  nodeName?: string;
  nodeType?: 'folder' | 'file';
  source?: string;
  reason?: string;
}

export function analyzePathSanitization(
  rawPath: string,
  options?: AnalyzePathOptions
): SanitizationLogEntry {
  const input = rawPath || '';
  const diag = diagnoseSambaPath(input);
  const sanitizedPath = sanitizeSambaPath(input);

  const dirtyReasons: string[] = [...diag.issues];
  const transformationsApplied: string[] = [];

  if (/%[0-9a-fA-F]{2}/.test(input)) {
    dirtyReasons.push('Contains percent-encoded URL characters');
  }
  const colonCheckTarget = input.replace(/^(?:smb|https?):\/\//i, '').replace(/^[a-zA-Z]:[\\/]/, '');
  if (colonCheckTarget.includes(':')) {
    dirtyReasons.push('Contains colon (:) characters incompatible with SMB/Windows');
  }
  if (/[<>?"*|]/.test(input)) {
    dirtyReasons.push('Contains reserved SMB/filesystem characters (< > ? " * |)');
  }
  if (/\/+$/.test(input) && input.length > 1) {
    dirtyReasons.push('Contains trailing slash');
  }

  if (diag.hasDoubleSlash || /\/{2,}/.test(input.replace(/^(?:smb|https?):\/\//i, ''))) {
    transformationsApplied.push('Normalized redundant slashes');
  }
  if (diag.hasMixedSlashes || input.includes('\\')) {
    transformationsApplied.push('Normalized backslashes to POSIX forward slashes');
  }
  if (diag.hasUnclosedParens) {
    transformationsApplied.push('Balanced unclosed parentheses');
  }
  if (colonCheckTarget.includes(':')) {
    transformationsApplied.push('Replaced colons with spaced hyphens');
  }
  if (/[<>?"*|]/.test(input)) {
    transformationsApplied.push('Stripped illegal SMB characters');
  }
  if (/%[0-9a-fA-F]{2}/.test(input)) {
    transformationsApplied.push('Normalized percent-encoded sequences');
  }

  const wasCorrected = sanitizedPath !== input || dirtyReasons.length > 0;
  if (!wasCorrected) {
    transformationsApplied.push('Verified compliant with Samba POSIX standards');
  } else if (transformationsApplied.length === 0) {
    transformationsApplied.push('Applied sanitizeSambaPath normalization');
  }

  const segments = input.replace(/\\/g, '/').split('/').filter(Boolean);
  const derivedName = options?.nodeName || segments[segments.length - 1] || input || 'root';

  return {
    id: `san-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    nodeName: derivedName,
    nodeType: options?.nodeType || 'folder',
    rawPath: input,
    sanitizedPath,
    wasCorrected,
    dirtyReasons: Array.from(new Set(dirtyReasons)),
    transformationsApplied: Array.from(new Set(transformationsApplied)),
    source: options?.source || options?.reason || 'Path Audit',
  };
}

/**
 * Sanitization tracker for file system sanitization operations
 * Provides history, subscription support, and audit functionality
 */
export class SanitizationTracker {
  private readonly MAX_HISTORY_SIZE = 1000;
  private history: SanitizationLogEntry[] = [];
  private currentPath: string | null = null;
  private listeners: Set<(logs: SanitizationLogEntry[]) => void> = new Set();

  public getHistory(): SanitizationLogEntry[] {
    return [...this.history];
  }

  public getCurrentPath(): string | null {
    return this.currentPath;
  }

  public recordTransform(path: string, options?: AnalyzePathOptions): SanitizationLogEntry {
    const entry = analyzePathSanitization(path, options);

    this.history.unshift(entry);
    if (this.history.length > this.MAX_HISTORY_SIZE) {
      this.history.length = this.MAX_HISTORY_SIZE;
    }

    this.currentPath = entry.sanitizedPath || path;
    this.notifyListeners();
    return entry;
  }

  public clearHistory(): void {
    this.history = [];
    this.currentPath = null;
    this.notifyListeners();
  }

  public auditTreeNodes(sambaTree: SambaShareNode | SambaShareNode[]): void {
    const newEntries: SanitizationLogEntry[] = [];

    const traverse = (node: SambaShareNode) => {
      if (!node) return;
      if (node.path || node.name) {
        newEntries.push(
          analyzePathSanitization(node.path || node.name, {
            nodeName: node.name,
            nodeType: node.type,
            source: 'Tree Audit',
          })
        );
      }
      if (node.children && node.children.length > 0) {
        for (const child of node.children) {
          traverse(child);
        }
      }
    };

    if (Array.isArray(sambaTree)) {
      for (const node of sambaTree) {
        traverse(node);
      }
    } else if (sambaTree) {
      traverse(sambaTree);
    }

    if (newEntries.length === 0) return;

    this.history = [...newEntries, ...this.history].slice(0, this.MAX_HISTORY_SIZE);
    this.notifyListeners();
  }

  public subscribe(callback: (logs: SanitizationLogEntry[]) => void): () => void {
    this.listeners.add(callback);
    callback([...this.history]);
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(): void {
    const snapshot = [...this.history];
    this.listeners.forEach((callback) => {
      try {
        callback(snapshot);
      } catch (err) {
        console.error('SanitizationTracker listener error:', err);
      }
    });
  }
}

export const sanitizationTracker = new SanitizationTracker();
