import { isTauriEnvironment } from './coreBridge';
import { checkPathExists } from './pathDiagnosticsBridge';

export interface PathMetadata {
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  permissions: string;
  size: number;
  error?: string | null;
}

export interface FfmpegCodecDiagnostics {
  available: boolean;
  version: string;
  path?: string;
  hasH264: boolean;
  hasHevc: boolean;
  codecs: string[];
  os: string;
  error?: string;
  message?: string;
  source: 'tauri-bridge' | 'tauri-shell' | 'server-api' | 'fallback';
}

export interface FfmpegSidecarReport {
  available: boolean;
  isBundled?: boolean;
  ffmpegPath?: string;
  ffprobePath?: string;
  version?: string;
  error?: string | null;
}

interface TauriPathIntegrityResponse {
  exists?: boolean;
  is_dir?: boolean;
  isDir?: boolean;
  is_file?: boolean;
  isFile?: boolean;
  permissions?: string;
  size?: number;
  error?: string | null;
}

interface TauriFfmpegCodecsResponse {
  available?: boolean;
  version?: string;
  has_h264?: boolean;
  has_hevc?: boolean;
  codecs?: string[];
  os?: string;
  error?: string;
}

interface TauriSidecarResponse {
  available?: boolean;
  is_bundled?: boolean;
  isBundled?: boolean;
  ffmpeg_path?: string;
  ffmpegPath?: string;
  ffprobe_path?: string;
  ffprobePath?: string;
  version?: string;
  error?: string | null;
}

interface TauriShellOutput {
  code?: number | null;
  stdout?: string;
}

export const STANDARD_SYSTEM_FFMPEG_PATHS = [
  '/opt/homebrew/bin/ffmpeg',
  '/usr/local/bin/ffmpeg',
  '/usr/bin/ffmpeg',
  '/bin/ffmpeg',
  'C:\\ffmpeg\\bin\\ffmpeg.exe',
  'C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe',
];

let appStateVerifiedFFmpegPath: string | null = null;
const verifiedFFmpegPathListeners = new Set<(path: string | null) => void>();

export const cleanupTranscodedFile = async (path: string): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('cleanup_transcoded_file', { path });
    } catch (e) {
      console.error('Tauri cleanup_transcoded_file error:', e);
    }
  }
};

export const purgeTranscodeCache = async (limitGb: number): Promise<void> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('vault_purge_transcode_cache', { limitGb });
    } catch (e) {
      console.error('Tauri vault_purge_transcode_cache error:', e);
    }
  }
};

export const checkPathMetadata = async (path: string): Promise<PathMetadata | null> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<TauriPathIntegrityResponse>('check_path_integrity', { path });
      return {
        exists: Boolean(result?.exists),
        isDir: Boolean(result?.is_dir ?? result?.isDir),
        isFile: Boolean(result?.is_file ?? result?.isFile),
        permissions: result?.permissions || '',
        size: Number(result?.size ?? 0),
        error: result?.error || null,
      };
    } catch (e) {
      console.error('Tauri check_path_integrity error:', e);
      return { exists: false, isDir: false, isFile: false, permissions: '', size: 0, error: String(e) };
    }
  }
  return null;
};

export const getVerifiedFFmpegPath = (): string | null => {
  if (appStateVerifiedFFmpegPath) return appStateVerifiedFFmpegPath;
  if (typeof window !== 'undefined') {
    return localStorage.getItem('sambavault_verified_ffmpeg_path');
  }
  return null;
};

export const setVerifiedFFmpegPath = (path: string | null) => {
  appStateVerifiedFFmpegPath = path;
  if (typeof window !== 'undefined') {
    if (path) {
      localStorage.setItem('sambavault_verified_ffmpeg_path', path);
    } else {
      localStorage.removeItem('sambavault_verified_ffmpeg_path');
    }
  }
  verifiedFFmpegPathListeners.forEach((listener) => {
    try {
      listener(path);
    } catch (e) {
      console.error('[ffmpegBridge] verifiedFFmpegPath listener error:', e);
    }
  });
};

export const subscribeVerifiedFFmpegPath = (listener: (path: string | null) => void): (() => void) => {
  verifiedFFmpegPathListeners.add(listener);
  return () => {
    verifiedFFmpegPathListeners.delete(listener);
  };
};

export const detectFFmpegPath = async (forceRecheck = false): Promise<string | null> => {
  if (!forceRecheck) {
    const cached = getVerifiedFFmpegPath();
    if (cached) return cached;
  }

  const isTauri = isTauriEnvironment();
  let verifiedPath: string | null = null;

  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const detected = await invoke<string>('get_detected_ffmpeg_path');
      if (detected && typeof detected === 'string' && detected.trim()) {
        const cleanDetected = detected.trim();
        const check = await checkPathExists(cleanDetected);
        if (check.exists) {
          verifiedPath = cleanDetected;
        }
      }
    } catch (e) {
      console.warn('[detectFFmpegPath] get_detected_ffmpeg_path failed, testing system paths:', e);
    }
  }

  if (!verifiedPath) {
    for (const candidate of STANDARD_SYSTEM_FFMPEG_PATHS) {
      try {
        const check = await checkPathExists(candidate);
        if (check.exists) {
          verifiedPath = candidate;
          break;
        }
      } catch (err) {
        console.warn(`[detectFFmpegPath] Probe failed for candidate ${candidate}:`, err);
      }
    }
  }

  if (!verifiedPath) {
    try {
      const res = await fetch('/api/media/diagnostics/ffmpeg');
      if (res.ok) {
        const data = await res.json();
        if (data.available && data.path && typeof data.path === 'string') {
          verifiedPath = data.path;
        }
      }
    } catch (e) {
      console.warn('[detectFFmpegPath] Backend diagnostics query failed:', e);
    }
  }

  if (verifiedPath && isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      await invoke('set_custom_ffmpeg_path', { path: verifiedPath });
    } catch (e) {
      console.warn('[detectFFmpegPath] set_custom_ffmpeg_path failed:', e);
    }
  }

  setVerifiedFFmpegPath(verifiedPath);
  console.info('[detectFFmpegPath] Verified absolute FFmpeg path:', verifiedPath || 'None found');
  return verifiedPath;
};

export const checkFfmpegCodecsViaTauri = async (): Promise<FfmpegCodecDiagnostics> => {
  const verifiedAbsolute = await detectFFmpegPath();

  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const res = await invoke<TauriFfmpegCodecsResponse>('check_ffmpeg_codecs');
      if (res && typeof res === 'object') {
        return {
          available: Boolean(res.available),
          version: res.version || 'FFmpeg (Tauri Bridge)',
          path: verifiedAbsolute || 'Native Rust Binary',
          hasH264: Boolean(res.has_h264),
          hasHevc: Boolean(res.has_hevc),
          codecs: Array.isArray(res.codecs) ? res.codecs : ['h264', 'hevc', 'aac'],
          os: res.os || navigator.platform,
          error: res.error,
          source: 'tauri-bridge',
        };
      }
    } catch (ipcErr) {
      console.warn('[TauriBridge] check_ffmpeg_codecs IPC error, attempting Tauri shell Command fallback:', ipcErr);
    }

    try {
      const { Command } = await import('@tauri-apps/api/shell');
      let versionOutput: TauriShellOutput | null = null;
      let matchedCmdName = 'ffmpeg';
      for (const cmdName of ['homebrew-ffmpeg', 'usr-local-ffmpeg', 'usr-bin-ffmpeg', 'ffmpeg']) {
        try {
          const testCmd = new Command(cmdName, ['-version']);
          const out = await testCmd.execute();
          if (out.code === 0 || out.stdout) {
            versionOutput = out;
            matchedCmdName = cmdName;
            break;
          }
        } catch (err) {
          console.warn(`[ffmpegBridge] Shell probe failed for ${cmdName}:`, err);
        }
      }
      if (versionOutput && (versionOutput.code === 0 || versionOutput.stdout)) {
        const firstLine = versionOutput.stdout.split('\n')[0] || 'FFmpeg system binary';
        let hasH264 = true;
        let hasHevc = true;

        try {
          const codecsCmd = new Command(matchedCmdName, ['-codecs']);
          const codecsOutput = await codecsCmd.execute();
          const lower = (codecsOutput.stdout || '').toLowerCase();
          hasH264 = lower.includes('h264') || lower.includes('264');
          hasHevc = lower.includes('hevc') || lower.includes('265');
        } catch (err) {
          console.warn(`[ffmpegBridge] Codec list command failed for ${matchedCmdName}:`, err);
        }

        const codecsList = ['aac', 'mp3'];
        if (hasH264) codecsList.unshift('h264');
        if (hasHevc) codecsList.unshift('hevc');

        return {
          available: true,
          version: firstLine,
          path: verifiedAbsolute || matchedCmdName,
          hasH264,
          hasHevc,
          codecs: codecsList,
          os: navigator.platform,
          source: 'tauri-shell',
        };
      }
    } catch (shellErr) {
      console.warn('[TauriBridge] Shell command failed, falling back to API:', shellErr);
    }
  }

  try {
    const res = await fetch('/api/media/diagnostics/ffmpeg');
    const data = await res.json();
    return {
      available: Boolean(data.available),
      version: data.version || 'FFmpeg API check',
      path: verifiedAbsolute || data.path || 'Server Environment',
      hasH264: Boolean(data.hasH264 ?? true),
      hasHevc: Boolean(data.hasHevc ?? true),
      codecs: Array.isArray(data.codecs) ? data.codecs : ['h264', 'hevc', 'aac'],
      os: data.os || (typeof navigator !== 'undefined' ? navigator.platform : 'unknown'),
      error: data.error,
      message: data.message,
      source: 'server-api',
    };
  } catch (apiErr: unknown) {
    return {
      available: false,
      version: '',
      hasH264: false,
      hasHevc: false,
      codecs: [],
      os: typeof navigator !== 'undefined' ? navigator.platform : 'unknown',
      error: apiErr instanceof Error ? apiErr.message : 'FFmpeg diagnostics unavailable',
      message: 'Failed to probe FFmpeg diagnostics.',
      source: 'fallback',
    };
  }
};

export const validateFfmpegSidecar = async (): Promise<FfmpegSidecarReport> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<TauriSidecarResponse>('validate_ffmpeg_sidecar');
      return {
        available: Boolean(result?.available),
        isBundled: Boolean(result?.is_bundled ?? result?.isBundled),
        ffmpegPath: result?.ffmpeg_path ?? result?.ffmpegPath ?? '',
        ffprobePath: result?.ffprobe_path ?? result?.ffprobePath ?? '',
        version: result?.version || '',
        error: result?.error || null,
      };
    } catch (e: unknown) {
      console.warn('[TauriBridge] validate_ffmpeg_sidecar invoke error:', e);
      return {
        available: false,
        isBundled: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }

  try {
    const res = await fetch('/api/media/diagnostics/ffmpeg');
    if (res.ok) {
      const data = await res.json();
      return {
        available: Boolean(data.available),
        isBundled: false,
        ffmpegPath: data.path || '',
        version: data.version || '',
        error: data.error || null,
      };
    }
  } catch (err) {
    console.warn('[ffmpegBridge] Browser FFmpeg sidecar API check failed:', err);
  }

  return {
    available: false,
    isBundled: false,
    error: 'Sidecar validation requires the native desktop runtime or active media diagnostics backend.',
  };
};
