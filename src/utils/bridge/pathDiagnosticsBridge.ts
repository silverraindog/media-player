import { logger } from '../loggerService';
import { generateId } from '../idGenerator';
import { isTauriEnvironment } from './coreBridge';

export interface VerbosePathResolutionResult {
  raw_input: string;
  raw_bytes_hex: string;
  has_carriage_return: boolean;
  has_newline: boolean;
  has_trailing_spaces: boolean;
  has_leading_spaces: boolean;
  has_non_breaking_spaces: boolean;
  has_zero_width_spaces: boolean;
  has_control_chars: boolean;
  hidden_character_details: string[];
  sanitized_out: string[];
  normalized_string: string;
  std_path: string;
  raw_path_exists: boolean;
  normalized_path_exists: boolean;
  is_dir: boolean;
  is_file: boolean;
  parent_path: string | null;
  parent_exists: boolean;
  permissions: string;
  file_count: number;
  error: string | null;
}

export interface OsStringArtifactReport {
  name: string;
  raw_os_string: string;
  is_valid_unicode: boolean;
  is_dir: boolean;
  is_file: boolean;
  size_bytes: number;
  permissions: string;
  hex_bytes: string;
  has_hidden_control_chars: boolean;
  has_trailing_space: boolean;
  is_appledouble: boolean;
}

export interface DebugPathResolutionReport {
  target_path: string;
  resolved_path: string;
  exists: boolean;
  is_dir: boolean;
  is_file: boolean;
  permissions: string;
  size_bytes: number;
  file_count: number;
  metadata_error: string | null;
  read_dir_error: string | null;
  parent_path: string | null;
  parent_exists: boolean;
  inspected_dir: string;
  artifacts: OsStringArtifactReport[];
  raw_input_hex: string;
  encountered_artifacts_count: number;
  diagnostic_notes: string[];
  timestamp: string;
}

export interface PathExistsResult {
  exists: boolean;
  isDirectory?: boolean;
  fileCount?: number;
  readable?: boolean;
  writable?: boolean;
  accessible?: boolean;
  accessDenied?: boolean;
  errorCode?: string | null;
  path: string;
  rawInput?: string;
  resolvedPath?: string;
  firstPlayableFullPath?: string | null;
  firstPlayableRelPath?: string | null;
  mode?: string;
  message?: string;
  error?: string | null;
  details?: unknown;
}

interface TauriPathCheckResponse {
  exists?: boolean;
  is_mounted?: boolean;
  isMounted?: boolean;
  is_directory?: boolean;
  isDirectory?: boolean;
  file_count?: number;
  fileCount?: number;
  files?: string[];
  readable?: boolean;
  writable?: boolean;
  resolved_path?: string;
  resolvedPath?: string;
  first_playable_full_path?: string | null;
  firstPlayableFullPath?: string | null;
  first_playable_rel_path?: string | null;
  firstPlayableRelPath?: string | null;
  error_code?: string | null;
}

export interface PathAnalysisRecord {
  id: string;
  timestamp: string;
  rawInput: string;
  resolvedPath: string;
  exists: boolean;
  accessible: boolean;
  accessDenied: boolean;
  readable: boolean;
  writable: boolean;
  isDirectory: boolean;
  fileCount: number;
  errorCode: string | null;
  mode?: string;
  message: string;
}

const PATH_ANALYSIS_STORAGE_KEY = 'samba_vault_path_analysis_history';
let inMemoryPathAnalysisHistory: PathAnalysisRecord[] = [];

try {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(PATH_ANALYSIS_STORAGE_KEY);
    if (saved) {
      inMemoryPathAnalysisHistory = JSON.parse(saved);
    }
  }
} catch (err) {
  console.warn('[pathDiagnosticsBridge] Failed reading stored path analysis history:', err);
}

const pathAnalysisListeners = new Set<(history: PathAnalysisRecord[]) => void>();

export const getPathAnalysisHistory = (): PathAnalysisRecord[] => {
  return [...inMemoryPathAnalysisHistory];
};

export const clearPathAnalysisHistory = () => {
  inMemoryPathAnalysisHistory = [];
  try {
    localStorage.removeItem(PATH_ANALYSIS_STORAGE_KEY);
  } catch (err) {
    console.warn('[pathDiagnosticsBridge] Failed clearing stored path analysis history:', err);
  }
  pathAnalysisListeners.forEach((l) => l([]));
  logger.info('Path Analysis history cleared.', 'Mount');
};

export const subscribePathAnalysis = (listener: (history: PathAnalysisRecord[]) => void): (() => void) => {
  pathAnalysisListeners.add(listener);
  listener([...inMemoryPathAnalysisHistory]);
  return () => {
    pathAnalysisListeners.delete(listener);
  };
};

export const recordPathAnalysis = (record: PathAnalysisRecord) => {
  inMemoryPathAnalysisHistory.unshift(record);
  if (inMemoryPathAnalysisHistory.length > 100) {
    inMemoryPathAnalysisHistory = inMemoryPathAnalysisHistory.slice(0, 100);
  }
  try {
    localStorage.setItem(PATH_ANALYSIS_STORAGE_KEY, JSON.stringify(inMemoryPathAnalysisHistory.slice(0, 50)));
  } catch (err) {
    console.warn('[pathDiagnosticsBridge] Failed persisting path analysis history:', err);
  }
  pathAnalysisListeners.forEach((l) => l([...inMemoryPathAnalysisHistory]));
};

export const checkPathExists = async (targetPath: string): Promise<PathExistsResult> => {
  return verifyPath(targetPath);
};

const fetchBackendCheckPath = async (cleanPath: string, rawInput: string): Promise<PathExistsResult> => {
  try {
    const res = await fetch('/api/samba/check-path', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: cleanPath }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        ...data,
        rawInput,
        resolvedPath: data.resolvedPath || cleanPath,
        firstPlayableFullPath: data.firstPlayableFullPath || null,
        firstPlayableRelPath: data.firstPlayableRelPath || null,
      };
    }
    return {
      exists: false,
      isDirectory: false,
      fileCount: 0,
      readable: false,
      writable: false,
      accessible: false,
      accessDenied: res.status === 403,
      errorCode: `HTTP_${res.status}`,
      rawInput,
      path: cleanPath,
      resolvedPath: cleanPath,
      message: `Backend path check failed with status ${res.status}`,
    };
  } catch (err: unknown) {
    console.warn('[checkPathExists] fetch /api/samba/check-path error:', err);
    return {
      exists: false,
      isDirectory: false,
      fileCount: 0,
      readable: false,
      writable: false,
      accessible: false,
      accessDenied: false,
      errorCode: 'BACKEND_UNAVAILABLE',
      rawInput,
      path: cleanPath,
      resolvedPath: cleanPath,
      message: `Unable to verify host path "${cleanPath}": backend diagnostics service unavailable.`,
    };
  }
};

export const verifyPath = async (targetPath: string): Promise<PathExistsResult> => {
  const rawInput = (targetPath || '').trim();
  if (!rawInput) {
    return {
      exists: false,
      isDirectory: false,
      fileCount: 0,
      readable: false,
      writable: false,
      accessible: false,
      accessDenied: false,
      errorCode: 'EMPTY_PATH',
      rawInput: '',
      resolvedPath: '',
      path: '',
      message: 'No path specified',
    };
  }

  const cleanPath = rawInput.replace(/^file:\/\//, '');
  let result: PathExistsResult;

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<boolean | TauriPathCheckResponse>('check_path_exists', { path: cleanPath })
        .catch(() => invoke<boolean | TauriPathCheckResponse>('path_exists', { path: cleanPath }))
        .catch(() => invoke<boolean | TauriPathCheckResponse>('checkPathExists', { path: cleanPath }));

      const obj: TauriPathCheckResponse = typeof res === 'object' && res !== null ? res : {};
      const exists = typeof res === 'boolean' ? res : Boolean(obj.exists ?? obj.is_mounted ?? obj.isMounted);
      const isDirectory = obj.is_directory ?? obj.isDirectory ?? false;
      const fileCount = obj.file_count ?? obj.fileCount ?? (obj.files?.length || 0);
      const readable = obj.readable ?? exists;
      const writable = obj.writable ?? false;
      const resolved = obj.resolved_path || obj.resolvedPath || cleanPath;
      let firstPlayableFullPath = obj.first_playable_full_path || obj.firstPlayableFullPath || null;
      let firstPlayableRelPath = obj.first_playable_rel_path || obj.firstPlayableRelPath || null;

      if (isDirectory && !firstPlayableFullPath) {
        try {
          const backendCheck = await fetchBackendCheckPath(cleanPath, rawInput);
          if (backendCheck.firstPlayableFullPath) {
            firstPlayableFullPath = backendCheck.firstPlayableFullPath;
            firstPlayableRelPath = backendCheck.firstPlayableRelPath;
          }
        } catch (err) {
          console.warn('[verifyPath] Optional backend playable-file lookup failed:', err);
        }
      }

      result = {
        exists,
        isDirectory,
        fileCount,
        readable,
        writable,
        accessible: readable,
        accessDenied: exists && !readable,
        rawInput,
        path: cleanPath,
        resolvedPath: resolved,
        errorCode: obj.error_code || null,
        firstPlayableFullPath,
        firstPlayableRelPath,
        message: exists
          ? `Host path "${resolved}" exists on system (${isDirectory ? `${fileCount} items found` : 'file'})`
          : `Host path "${cleanPath}" does not exist on local filesystem (resolved: "${resolved}")`,
      };
    } catch (e: unknown) {
      console.warn('[checkPathExists] Tauri invoke error, falling back to backend:', e);
      result = await fetchBackendCheckPath(cleanPath, rawInput);
    }
  } else {
    result = await fetchBackendCheckPath(cleanPath, rawInput);
  }

  const record: PathAnalysisRecord = {
    id: generateId('pa'),
    timestamp: new Date().toISOString(),
    rawInput,
    resolvedPath: result.resolvedPath || cleanPath,
    exists: result.exists,
    accessible: result.accessible ?? (result.readable || false),
    accessDenied: result.accessDenied ?? false,
    readable: result.readable ?? false,
    writable: result.writable ?? false,
    isDirectory: result.isDirectory ?? false,
    fileCount: result.fileCount ?? 0,
    errorCode: result.errorCode ?? null,
    mode: result.mode,
    message: result.message || '',
  };

  recordPathAnalysis(record);

  logger.log(
    result.accessDenied || (!result.exists && !result.readable) ? 'warn' : 'info',
    'Mount',
    `[VerifyPath:PathAnalysis] Raw: "${rawInput}" -> Resolved: "${result.resolvedPath || cleanPath}" | Exists: ${result.exists ? 'Yes' : 'No'} | Access: ${result.accessDenied ? 'Denied' : (result.accessible ? 'Verified' : 'Missing')}`,
    {
      type: 'path_analysis',
      rawInput,
      resolvedPath: result.resolvedPath || cleanPath,
      exists: result.exists,
      accessible: result.accessible ?? (result.readable || false),
      accessDenied: result.accessDenied ?? false,
      readable: result.readable ?? false,
      writable: result.writable ?? false,
      errorCode: result.errorCode ?? null,
      fileCount: result.fileCount ?? 0,
      isDirectory: result.isDirectory ?? false,
      message: result.message,
      verifiedAt: new Date().toISOString(),
    }
  );

  if (!result.exists || result.accessDenied) {
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('sambavault-path-error', {
            detail: {
              path: rawInput || cleanPath,
              resolvedPath: result.resolvedPath || cleanPath,
              message: result.message,
              errorCode: result.errorCode,
            },
          })
        );
      }
    } catch (err) {
      console.warn('[verifyPath] Failed dispatching sambavault-path-error event:', err);
    }
  }

  return result;
};

export const resolvePathVerbose = async (path: string): Promise<VerbosePathResolutionResult> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      return await invoke<VerbosePathResolutionResult>('resolve_path_verbose', { path });
    } catch (e) {
      console.warn('[resolvePathVerbose] Tauri invoke error, falling back to backend:', e);
    }
  }

  try {
    const res = await fetch('/api/samba/verbose-path-resolution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn('[resolvePathVerbose] fetch /api/samba/verbose-path-resolution error:', e);
  }

  const raw_input = path || '';
  const raw_bytes_hex = Array.from(new TextEncoder().encode(raw_input))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
  const has_carriage_return = raw_input.includes('\r');
  const has_newline = raw_input.includes('\n');
  const has_trailing_spaces = raw_input.endsWith(' ');
  const has_leading_spaces = raw_input.startsWith(' ');
  const has_non_breaking_spaces = raw_input.includes('\u00A0');
  const has_zero_width_spaces = /[\u200B\u200C\u200D\uFEFF]/.test(raw_input);
  const has_control_chars = /[\x00-\x1F\x7F]/.test(raw_input);

  const hidden_details: string[] = [];
  const sanitized_out: string[] = [];
  if (has_carriage_return) {
    hidden_details.push('Carriage Return (\\r / 0x0D)');
    sanitized_out.push('Stripped carriage return (\\r)');
  }
  if (has_newline) {
    hidden_details.push('Newline (\\n / 0x0A)');
    sanitized_out.push('Stripped line break (\\n)');
  }
  if (has_trailing_spaces) {
    hidden_details.push('Trailing whitespace at end of path');
    sanitized_out.push('Trimmed trailing spaces');
  }
  if (has_leading_spaces) {
    hidden_details.push('Leading whitespace at start of path');
    sanitized_out.push('Trimmed leading spaces');
  }
  if (has_non_breaking_spaces) {
    hidden_details.push('Non-breaking space (\\u00A0 / 0xC2 0xA0)');
    sanitized_out.push('Normalized non-breaking space');
  }
  if (has_zero_width_spaces) {
    hidden_details.push('Zero-width space (\\u200B / \\uFEFF)');
    sanitized_out.push('Stripped zero-width spaces');
  }
  if (has_control_chars) {
    hidden_details.push('Unprintable ASCII control character (< 0x20)');
    sanitized_out.push('Stripped control characters');
  }

  const normalized_string = raw_input.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');

  return {
    raw_input,
    raw_bytes_hex,
    has_carriage_return,
    has_newline,
    has_trailing_spaces,
    has_leading_spaces,
    has_non_breaking_spaces,
    has_zero_width_spaces,
    has_control_chars,
    hidden_character_details: hidden_details,
    sanitized_out,
    normalized_string,
    std_path: `PathBuf("${normalized_string}")`,
    raw_path_exists: false,
    normalized_path_exists: false,
    is_dir: false,
    is_file: false,
    parent_path: null,
    parent_exists: false,
    permissions: 'N/A',
    file_count: 0,
    error: 'Live filesystem stat unavailable in static browser mode',
  };
};

export const debugPathResolution = async (path: string): Promise<DebugPathResolutionReport> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      return await invoke<DebugPathResolutionReport>('debug_path_resolution', { path });
    } catch (e) {
      console.warn('[debugPathResolution] Tauri invoke error, falling back to backend:', e);
    }
  }

  try {
    const res = await fetch('/api/samba/debug-path-resolution', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn('[debugPathResolution] fetch /api/samba/debug-path-resolution error:', e);
  }

  return {
    target_path: path,
    resolved_path: path,
    exists: false,
    is_dir: false,
    is_file: false,
    permissions: 'N/A',
    size_bytes: 0,
    file_count: 0,
    metadata_error: 'Unable to reach Tauri or backend service',
    read_dir_error: null,
    parent_path: null,
    parent_exists: false,
    inspected_dir: path,
    artifacts: [],
    raw_input_hex: '',
    encountered_artifacts_count: 0,
    diagnostic_notes: ['Connection to backend diagnostic service failed.'],
    timestamp: new Date().toISOString(),
  };
};

export const checkMountFsAccess = async (
  targetPath: string,
  mode: 'read' | 'write' | 'readwrite' = 'read'
): Promise<{
  success: boolean;
  accessible: boolean;
  accessDenied: boolean;
  exists: boolean;
  readable: boolean;
  writable: boolean;
  rawInput: string;
  resolvedPath: string;
  isDirectory?: boolean;
  fileCount?: number;
  errorCode?: string;
  mode?: string;
  message: string;
}> => {
  const clean = (targetPath || '').trim();
  try {
    const res = await fetch('/api/samba/fs-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: clean, mode }),
    });
    if (res.ok) {
      const data = await res.json();
      logger.log(
        data.accessDenied ? 'warn' : 'info',
        'Mount',
        `[fs.access:Check] Target: "${clean}" (Resolved: "${data.resolvedPath}") -> ${data.accessible ? 'Verified' : 'Access Denied'}`,
        data
      );
      return data;
    }
  } catch (err: unknown) {
    console.warn('[checkMountFsAccess] Error:', err);
  }

  const verify = await verifyPath(clean);
  return {
    success: verify.exists && !verify.accessDenied,
    accessible: Boolean(verify.accessible && !verify.accessDenied),
    accessDenied: Boolean(verify.accessDenied),
    exists: verify.exists,
    readable: Boolean(verify.readable),
    writable: Boolean(verify.writable),
    rawInput: clean,
    resolvedPath: verify.resolvedPath || clean,
    isDirectory: verify.isDirectory,
    fileCount: verify.fileCount,
    errorCode: verify.errorCode || undefined,
    message: verify.message || (verify.exists ? 'Access verified' : 'Path not found'),
  };
};
