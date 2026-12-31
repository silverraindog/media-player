import { isTauriEnvironment } from './coreBridge';

export interface VolumeMountInfo {
  isMounted: boolean;
  mountPath: string;
  files: string[];
  permissionDenied?: boolean;
  errorDetails?: string | null;
}

export interface NetworkProbeResult {
  reachable: boolean;
  latencyMs: number;
  message: string;
}

export interface MountActionResult {
  success: boolean;
  message: string;
  stdout?: string;
  stderr?: string;
}

export interface PathValidationResult {
  resolvedPath: string;
  protocol: 'file' | 'smb' | 'http' | 'custom';
  platform: 'macos' | 'windows' | 'linux' | 'browser';
  isAbsolute: boolean;
  valid: boolean;
  message: string;
}

interface TauriVolumeResult {
  is_mounted?: boolean;
  isMounted?: boolean;
  permission_denied?: boolean;
  permissionDenied?: boolean;
  error_details?: string | null;
  errorDetails?: string | null;
  mount_path?: string;
  mountPath?: string;
  files?: string[];
}

interface TauriMountResult {
  success?: boolean;
  message?: string;
  stdout?: string;
  stderr?: string;
}

interface TauriProbeResult {
  reachable?: boolean;
  latency_ms?: number;
  latencyMs?: number;
  message?: string;
}

const getErrText = (err: unknown, fallback: string): string =>
  err instanceof Error ? err.message : typeof err === 'string' ? err : fallback;

export const checkMacVolume = async (shareName: string): Promise<VolumeMountInfo> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<TauriVolumeResult>('check_volume_mounted', { shareName });

      const isMounted = Boolean(result?.is_mounted ?? result?.isMounted);
      const permissionDenied = Boolean(result?.permission_denied ?? result?.permissionDenied);
      const errorDetails = result?.error_details ?? result?.errorDetails ?? null;
      const mountPath = result?.mount_path ?? result?.mountPath ?? `/Volumes/${shareName}`;
      const files = result?.files ?? [];

      if (permissionDenied) {
        console.error(
          `[SambaVault Volume Scanner] Permission Denied accessing /Volumes or ${mountPath}. ` +
          `macOS sandbox or privacy settings blocked filesystem read. Details: ${errorDetails}`
        );
      } else if (errorDetails && !isMounted) {
        console.info(`[SambaVault Volume Scanner] Share inspection: ${errorDetails}`);
      }

      return {
        isMounted,
        mountPath,
        files,
        permissionDenied,
        errorDetails,
      };
    } catch (e: unknown) {
      console.error('[SambaVault Volume Scanner] Tauri invoke check_volume_mounted error:', e);
      return {
        isMounted: false,
        mountPath: `/Volumes/${shareName}`,
        files: [],
        permissionDenied: true,
        errorDetails: getErrText(e, 'Unknown IPC failure during volume scan'),
      };
    }
  }

  return {
    isMounted: false,
    mountPath: `/Volumes/${shareName}`,
    files: [],
    permissionDenied: false,
    errorDetails: 'Running in browser preview mode; native filesystem not attached.',
  };
};

export const attemptMountSambaShare = async (params: {
  server: string;
  share: string;
  port?: number;
  username?: string;
  password?: string;
  isGuest?: boolean;
}): Promise<MountActionResult> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<TauriMountResult>('mount_samba_share', {
        server: params.server,
        share: params.share,
        port: params.port || 445,
        username: params.username || '',
        password: params.password || '',
        isGuest: Boolean(params.isGuest),
      });

      return {
        success: Boolean(result?.success),
        message: result?.message || (result?.success ? 'Mounted share successfully' : 'Mount command failed'),
        stdout: result?.stdout || '',
        stderr: result?.stderr || '',
      };
    } catch (e: unknown) {
      console.error('[SambaVault Mount] Tauri invoke mount_samba_share error:', e);
      return {
        success: false,
        message: `Mount invocation failed: ${getErrText(e, String(e))}`,
        stderr: String(e),
      };
    }
  }

  return {
    success: false,
    message:
      'Direct SMB mounting requires the native desktop runtime. In browser preview mode, point Host Path to an already-mounted directory (/Volumes, /mnt, or /media).',
    stderr: 'TAURI_UNAVAILABLE',
  };
};

export const listMountedVolumes = async (): Promise<string[]> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const volumes = await invoke<string[]>('list_mounted_volumes');
      return volumes || [];
    } catch (e) {
      console.warn('Tauri invoke list_mounted_volumes failed:', e);
    }
  }
  return [];
};

export const probeLocalNetwork = async (host: string, port: number): Promise<NetworkProbeResult> => {
  if (!host || !host.trim()) {
    throw new Error('Samba server IP or hostname is required and not configured.');
  }
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const result = await invoke<TauriProbeResult>('probe_local_port', { host, port });
      return {
        reachable: Boolean(result?.reachable),
        latencyMs: Number(result?.latency_ms ?? result?.latencyMs ?? 0),
        message: result?.message || '',
      };
    } catch (e) {
      console.warn('Tauri probe_local_port failed:', e);
    }
  }

  try {
    const res = await fetch('/api/samba/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ server: host, share: 'test', port }),
    });
    const data = await res.json();
    return {
      reachable: Boolean(data.connected),
      latencyMs: data.latencyMs || 0,
      message: data.message || (data.connected ? 'Reachable' : 'Unreachable'),
    };
  } catch (err: unknown) {
    return {
      reachable: false,
      latencyMs: 0,
      message: getErrText(err, 'Failed to probe network'),
    };
  }
};

export const runSambaNetworkProbe = async (host: string, share: string): Promise<{ success: boolean; output: string }> => {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import('@tauri-apps/api/tauri');
      const output = await invoke<string>('run_samba_diagnostic', { host, share });
      return { success: true, output };
    } catch (e: unknown) {
      return { success: false, output: getErrText(e, String(e)) };
    }
  }
  return { success: false, output: 'Network probe only supported in desktop app mode.' };
};

export const resolveSambaPathToLocalMount = (
  relativeSambaPath: string,
  mountPath: string,
  shareName: string = 'media'
): {
  relativeSambaPath: string;
  configuredMountPath: string;
  resolvedLocalPath: string;
  hasMappingMismatch: boolean;
  mismatchReason?: string;
} => {
  let cleanRel = (relativeSambaPath || '').replace(/\\/g, '/').trim();

  cleanRel = cleanRel.replace(/^(smb:)?\/\/([^\/]+)\/([^\/]+)\/?/i, '');
  cleanRel = cleanRel.replace(/^\\\\([^\\]+)\\([^\\]+)\\\/?/i, '');

  const share = shareName || 'media';
  const volumeRegex = new RegExp(`^\\/?Volumes\\/${share}\\/`, 'i');
  const mntRegex = new RegExp(`^\\/?mnt\\/${share}\\/`, 'i');
  cleanRel = cleanRel.replace(volumeRegex, '');
  cleanRel = cleanRel.replace(mntRegex, '');
  cleanRel = cleanRel.replace(/^\/+/, '');

  const baseMount = (mountPath || `/Volumes/${share}`).replace(/\/+$/, '');
  const resolvedLocalPath = `${baseMount}/${cleanRel}`;

  const hasMappingMismatch =
    relativeSambaPath.startsWith('//') ||
    relativeSambaPath.startsWith('smb://') ||
    relativeSambaPath.startsWith('\\\\') ||
    (!mountPath && relativeSambaPath.includes('/Volumes/')) ||
    (mountPath && !relativeSambaPath.startsWith(mountPath));

  let mismatchReason = '';
  if (relativeSambaPath.startsWith('//') || relativeSambaPath.startsWith('smb://') || relativeSambaPath.startsWith('\\\\')) {
    mismatchReason = `Path is using raw UNC network protocol (e.g. //192.168.1.25/${share}), which cannot be directly traversed via local filesystem APIs without proper mounting under ${baseMount}.`;
  } else if (mountPath && !relativeSambaPath.startsWith(mountPath)) {
    mismatchReason = `Path does not begin with the configured mount root "${mountPath}". Scanners attempting to read it locally will fail due to relative root drift.`;
  } else if (!mountPath) {
    mismatchReason = `No mountPath configured in sambaConfig. Using fallback "${baseMount}". Please verify your mount configuration.`;
  }

  return {
    relativeSambaPath,
    configuredMountPath: baseMount,
    resolvedLocalPath,
    hasMappingMismatch: !!hasMappingMismatch && !!mismatchReason,
    mismatchReason: mismatchReason || undefined,
  };
};

export const validateSambaPlaybackPath = (
  rawPathOrUrl: string,
  sambaConfig: { server?: string; share?: string; mountPath?: string } = {}
): PathValidationResult => {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isWin = ua.includes('win');
  const isMac = ua.includes('mac');
  const platform = isWin ? 'windows' : isMac ? 'macos' : 'linux';

  if (!rawPathOrUrl) {
    return {
      resolvedPath: '',
      protocol: 'custom',
      platform,
      isAbsolute: false,
      valid: false,
      message: 'Empty path provided',
    };
  }

  if (rawPathOrUrl.startsWith('http://') || rawPathOrUrl.startsWith('https://')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'http',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Streaming via HTTP/S proxy endpoint',
    };
  }

  if (rawPathOrUrl.startsWith('/api/')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'http',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Streaming via local HTTP proxy endpoint',
    };
  }

  if (rawPathOrUrl.startsWith('smb://') || rawPathOrUrl.startsWith('smb:\\')) {
    return {
      resolvedPath: rawPathOrUrl,
      protocol: 'smb',
      platform,
      isAbsolute: true,
      valid: true,
      message: 'Direct SMB network protocol URI',
    };
  }

  let cleanInput = rawPathOrUrl
    .replace(/^(asset|tauri):\/\/(localhost\/?)?/i, '')
    .replace(/^file:\/\/{1,3}/i, '');
  try {
    if (cleanInput.includes('%')) cleanInput = decodeURIComponent(cleanInput);
  } catch (err) {
    console.warn('[sambaMountBridge] Failed decoding playback path URI component:', err);
  }

  const server = sambaConfig.server || 'nas.local';
  const share = sambaConfig.share || 'media';
  const cleanPath = cleanInput.replace(/^[/\\]+/, '');

  let resolvedPath = cleanInput;
  let isAbsolute = false;

  if (isMac) {
    if (cleanInput.startsWith('/Volumes/')) {
      resolvedPath = cleanInput;
    } else {
      const base = sambaConfig.mountPath ? sambaConfig.mountPath.replace(/\/+$/, '') : `/Volumes/${share}`;
      resolvedPath = cleanPath ? `${base}/${cleanPath}` : base;
    }
    isAbsolute = resolvedPath.startsWith('/');
  } else if (isWin) {
    const uncShare = `\\\\${server}\\${share}`;
    resolvedPath = cleanPath ? `${uncShare}\\${cleanPath.replace(/\//g, '\\')}` : uncShare;
    isAbsolute = resolvedPath.startsWith('\\\\');
  } else {
    if (cleanInput.startsWith('/mnt/') || cleanInput.startsWith('/media/')) {
      resolvedPath = cleanInput;
    } else {
      resolvedPath = `/mnt/samba/${share}/${cleanPath}`;
    }
    isAbsolute = resolvedPath.startsWith('/');
  }

  return {
    resolvedPath,
    protocol: 'file',
    platform,
    isAbsolute,
    valid: true,
    message: `Resolved for ${platform}: ${resolvedPath}`,
  };
};
