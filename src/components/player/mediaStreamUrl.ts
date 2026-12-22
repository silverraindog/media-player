import type { SambaConfig } from '../../types';
import type { TranscodeStatusInfo } from '../../services/TranscodeService';
import { getDirectMediaPlayUrl } from '../../utils/directMediaPlay';
import { extractCleanLocalPath } from '../../utils/pathSanitizer';
import { resolveBackendUrl } from '../../lib/api';

type ConvertFileSrcFn = (path: string, protocol?: string) => string;

function getWindowRecord(): Record<string, unknown> | null {
  return typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
}

function getConvertFileSrc(): ConvertFileSrcFn | null {
  const win = getWindowRecord();
  if (!win) return null;
  const tauri = win.__TAURI__ as { convertFileSrc?: ConvertFileSrcFn } | undefined;
  const tauriIpc = win.__TAURI_IPC__ as { convertFileSrc?: ConvertFileSrcFn } | undefined;
  const fn = tauri?.convertFileSrc ?? tauriIpc?.convertFileSrc ?? win.convertFileSrc;
  return typeof fn === 'function' ? (fn as ConvertFileSrcFn) : null;
}

export function isTauriContainerRuntime(): boolean {
  const win = getWindowRecord();
  if (!win) return false;
  return (
    window.location.protocol === 'tauri:' ||
    window.location.origin.includes('tauri.localhost') ||
    window.location.origin.includes('localhost:1420') ||
    Boolean(win.__TAURI__) ||
    Boolean(win.__TAURI_IPC__)
  );
}

export function getExpressBackendPort(): number {
  const win = getWindowRecord();
  if (!win) return 3000;
  return typeof win.__EXPRESS_PORT__ === 'number' && win.__EXPRESS_PORT__ > 0
    ? win.__EXPRESS_PORT__
    : 3000;
}

export function resolveMediaStreamUrl(params: {
  activeFilePath: string;
  sambaConfig: SambaConfig;
  useTranscode: boolean;
  transcodeStatus: TranscodeStatusInfo;
  hardwareAccel: boolean;
}): string {
  const { activeFilePath, sambaConfig, useTranscode, transcodeStatus, hardwareAccel } = params;
  if (!activeFilePath) return '';
  if (/^(blob|data|https?):/i.test(activeFilePath)) return activeFilePath;

  const cleanLocalPath = extractCleanLocalPath(activeFilePath, sambaConfig?.share || 'media');
  const hwParam = hardwareAccel ? '&hwaccel=true' : '';
  if (useTranscode || transcodeStatus.state === 'ready') {
    const readyOut = transcodeStatus.outputPath;
    if (readyOut) {
      if (/^(https?|blob|data):/i.test(readyOut) || readyOut.startsWith('/api/')) {
        return resolveBackendUrl(readyOut);
      }
      if (readyOut.includes('sambavault-transcode-')) {
        const convert = getConvertFileSrc();
        if (convert) {
          try {
            return convert(readyOut);
          } catch (err) {
            console.warn('[mediaStreamUrl] convertFileSrc failed for transcoded output:', err);
          }
        }
        return getDirectMediaPlayUrl(readyOut, sambaConfig);
      }
    }
    const targetPath = readyOut || cleanLocalPath || activeFilePath;
    return resolveBackendUrl(`/api/samba/transcode?path=${encodeURIComponent(targetPath)}${hwParam}`);
  }

  const relativeProxy = `/api/samba/stream?path=${encodeURIComponent(cleanLocalPath)}`;
  if (isTauriContainerRuntime()) {
    return `http://localhost:${getExpressBackendPort()}${relativeProxy}`;
  }
  return relativeProxy;
}

export function resolveNativeFallbackUrl(pathToResolve: string, sambaConfig: SambaConfig): string {
  const pathToUse = extractCleanLocalPath(pathToResolve, sambaConfig?.share || 'media');
  const isNetwork =
    pathToUse.toLowerCase().startsWith('/volumes/') ||
    pathToUse.startsWith('//') ||
    pathToUse.startsWith('\\\\');
  if (isNetwork) {
    const streamEndpoint = `/api/samba/stream?path=${encodeURIComponent(pathToUse)}`;
    return isTauriContainerRuntime()
      ? `http://localhost:${getExpressBackendPort()}${streamEndpoint}`
      : streamEndpoint;
  }

  const url = getDirectMediaPlayUrl(pathToUse, sambaConfig);
  if (!url) {
    throw new Error('Could not resolve a playable URL for the local media file');
  }
  return url;
}
