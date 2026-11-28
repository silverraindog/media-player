import { SanitizeEvent } from '../types';

/**
 * Sanitization tracker for file system sanitization operations
 * Provides history, subscription support, and audit functionality
 */

interface SanitizerState {
  history: SanitizeEvent[];
  currentPath: string | null;
}

const sanitizerState: SanitizerState = {
  history: [],
  currentPath: null,
};

export class SanitizationTracker {
  private readonly MAX_HISTORY_SIZE = 1000;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.notifyListeners();
  }

  public getHistory(): SanitizeEvent[] {
    return [...sanitizerState.history];
  }

  public getCurrentPath(): string | null {
    return sanitizerState.currentPath;
  }

  public recordTransform(path: string, options?: { reason?: string }): void {
    const state = {
      path,
      timestamp: Date.now(),
      reason: options?.reason || 'unknown',
      previousPath: sanitizerState.currentPath,
    };

    sanitizerState.history.unshift(state);

    // Trim history to MAX_SIZE
    if (sanitizerState.history.length > this.MAX_HISTORY_SIZE) {
      sanitizerState.history.shift();
    }

    sanitizerState.currentPath = path;

    this.notifyListeners();
  }

  public clearHistory(): void {
    sanitizerState.history = [];
    sanitizerState.currentPath = null;
    this.notifyListeners();
  }

  public auditTreeNodes(sambaTree: any): void {
    const newEntries: SanitizeEvent[] = [];

    function traverse(node: any) {
      if (node.type === 'file' && node.name) {
        newEntries.push({
          type: 'file-processed',
          path: node.path,
          name: node.name,
          reason: 'sanitized',
          timestamp: Date.now(),
        });
      } else if (node.children?.length > 0) {
        node.children.forEach((child: any) => traverse(child));
      }
    }

    traverse(sambaTree);

    sanitizerState.history = [
      ...sanitizerState.history,
      ...newEntries,
    ];

    // Trim history to MAX_SIZE
    if (sanitizerState.history.length > this.MAX_HISTORY_SIZE) {
      sanitizerState.history.splice(0, sanitizerState.history.length - this.MAX_HISTORY_SIZE);
    }

    this.notifyListeners();
  }

  public subscribe(callback: () => void): () => void {
    this.listeners.add(callback);
    callback();
    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(): void {
    this.listeners.forEach((callback) => callback());
  }
}
