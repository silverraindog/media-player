import { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import { ExternalUrlValidationError, validateExternalImageUrl } from './mediaArtRoutes';
import {
  SAMBA_SHARE_ROOT,
  resolveAllowedMediaFile,
  resolveSambaFullPath,
} from '../sambaPaths';
import {
  resolveFfmpegBinary,
  resolveFfprobeBinary,
  probeMediaFile,
  resolveHlsSegmentFilePath,
  type StreamProbeResult,
} from '../mediaTranscoder';
import { pushFfmpegLog, getFfmpegLogSnapshot, clearFfmpegLogs } from '../streaming/ffmpegLogs';
import {
  transcodeJobs,
  saveTranscodeJob,
  clearAllTranscodeJobs,
  buildFragmentedMp4TranscodeArgs,
  streamFfmpegOutputToResponse,
} from '../streaming/transcodeJobs';
import {
  activeHlsStreamSessions,
  startHlsGcInterval,
  cleanupAllHlsSessions,
} from '../streaming/hlsSessionManager';
import { registerSambaStreamRoutes } from '../streaming/sambaStreamRoutes';
import { registerHlsRoutes } from '../streaming/hlsRoutes';
import { getErrorMessage } from '../errorUtils';

interface TranscodeQueueItem {
  sessionId: string;
  mediaId: string;
  fileName: string;
  filePath: string;
  preset: string;
  hwaccel: string;
  priority: string;
  segmentCount: number;
  encodedSeconds: number;
  totalDuration: number;
  progressPercent: number;
  createdAt: number;
  status: 'transcoding' | 'idle';
}

export {
  resolveFfmpegBinary,
  resolveFfprobeBinary,
  probeMediaFile,
  resolveHlsSegmentFilePath,
  type StreamProbeResult,
};

export interface StreamingRouterDeps {
  port: number;
}

export interface StreamingRouterHandle {
  router: Router;
  cleanupHlsSessions: () => void;
}

const MAX_TRANSCODE_UPLOAD_BYTES = Number(process.env.MAX_TRANSCODE_UPLOAD_BYTES || 2 * 1024 * 1024 * 1024);

export function createStreamingRouter(deps: StreamingRouterDeps): StreamingRouterHandle {
  const { port } = deps;
  const router = Router();
  const hlsGcInterval = startHlsGcInterval();

  // FFmpeg diagnostics & direct Samba stream proxy routes
  registerSambaStreamRoutes(router);

  router.post('/api/media/transcode', async (req: Request, res: Response) => {
    const sourceUrl = req.body?.sourceUrl;
    const sourcePath = req.body?.sourcePath;

    // Helper to check if a file path is a valid non-dummy file
    const isValidMediaFile = (filePath: string): boolean => {
      if (filePath.startsWith('http://') || filePath.startsWith('https://')) return false;
      try {
        if (fs.existsSync(filePath)) {
          const stat = fs.statSync(filePath);
          return stat.isFile() && stat.size > 256;
        }
      } catch (err: unknown) {
        console.warn(`[Transcode] Failed to stat candidate media "${filePath}":`, getErrorMessage(err));
      }
      return false;
    };

    // Helper to strip virtual franchise names e.g. /Franchises/Glee/Glee (Main Series) -> /Franchises/Glee
    const stripVirtual = (p: string) => {
      return p
        .replace(/\/([^/]+)\/\1\s+\((?:Main Series|\d{4})\)(?=\/|$)/gi, '/$1')
        .replace(/\/([^/]+)\s+\(Main Series\)(?=\/|$)/gi, '/$1');
    };

    // 1. Try to resolve sourcePath if supplied
    if (typeof sourcePath === 'string' && sourcePath.trim()) {
      const clean = stripVirtual(sourcePath.trim().replace(/^file:\/\//, ''));
      const candidates = [
        clean,
        path.resolve(clean),
        path.resolve(process.cwd(), clean.replace(/^[/\\]+/, '')),
        path.resolve(SAMBA_SHARE_ROOT, clean.replace(/^[/\\]+/, '')),
        resolveSambaFullPath(clean),
      ];

      for (const cand of candidates) {
        if (cand && isValidMediaFile(cand)) {
          return res.json({ token: saveTranscodeJob({ inputPath: cand }) });
        }
      }
    }

    // 2. Try to resolve sourceUrl if supplied
    if (typeof sourceUrl === 'string' && sourceUrl.trim()) {
      const rawUrl = sourceUrl.trim();
      if (/^(blob|data|file):/i.test(rawUrl)) {
        return res.status(400).json({ error: 'Unsupported media URL protocol. Use a local file path or public http/https URL.' });
      }
      try {
        const parsedUrl = new URL(rawUrl, `http://127.0.0.1:${port}`);
        const requestHost = (req.get('host') || '').toLowerCase();
        const isSameOriginOrLocal =
          rawUrl.startsWith('/') ||
          parsedUrl.hostname === '127.0.0.1' ||
          parsedUrl.hostname === 'localhost' ||
          (requestHost !== '' && parsedUrl.host.toLowerCase() === requestHost);

        // Reuse the Samba proxy so path, season, episode, and file resolution stays consistent
        if (isSameOriginOrLocal && parsedUrl.pathname === '/api/samba/stream') {
          const qPath = parsedUrl.searchParams.get('path') || parsedUrl.searchParams.get('file') || '';
          if (qPath) {
            if (/^(blob|data|file):/i.test(qPath)) {
              return res.status(400).json({ error: 'Unsupported media URL protocol.' });
            }
            if (/^https?:/i.test(qPath)) {
              const validated = await validateExternalImageUrl(qPath);
              return res.json({ token: saveTranscodeJob({ inputUrl: validated.toString() }) });
            }

            const proxyUrl = new URL(`${parsedUrl.pathname}${parsedUrl.search}`, `http://127.0.0.1:${port}`);
            return res.json({ token: saveTranscodeJob({ inputUrl: proxyUrl.toString() }) });
          }
        }

        // If it's a remote HTTP/HTTPS stream, validate host/IP before queuing transcode
        if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
          const validated = await validateExternalImageUrl(rawUrl);
          return res.json({ token: saveTranscodeJob({ inputUrl: validated.toString() }) });
        }
      } catch (err: unknown) {
        if (err instanceof ExternalUrlValidationError) {
          return res.status(400).json({ error: err.message });
        }
      }
    }

    return res.status(404).json({
      error: `Cannot transcode media: File not found or storage volume is unmounted for source "${sourcePath || sourceUrl || 'unknown'}". Please ensure the file is present in the mounted Samba share.`,
    });
  });

  router.post('/api/media/transcode/upload', (req: Request, res: Response) => {
    const token = randomUUID();
    const inputPath = path.join(os.tmpdir(), `sambavault-transcode-${token}`);
    const output = fs.createWriteStream(inputPath, { flags: 'wx' });
    let receivedBytes = 0;
    let uploadFinished = false;
    let uploadAborted = false;

    const cleanupFailedUpload = () => {
      output.destroy();
      fs.promises.unlink(inputPath).catch((err: unknown) => {
        const code = (err as NodeJS.ErrnoException | null)?.code;
        if (code !== 'ENOENT') {
          console.warn(`[Transcode Upload] Failed to unlink aborted temp file "${inputPath}":`, getErrorMessage(err));
        }
      });
    };

    req.on('data', (chunk: Buffer) => {
      if (uploadAborted) return;
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_TRANSCODE_UPLOAD_BYTES) {
        uploadAborted = true;
        req.unpipe(output);
        cleanupFailedUpload();
        if (!res.headersSent) {
          res.status(413).json({ error: 'Uploaded media exceeds maximum allowed transcode size.' });
        }
        req.destroy();
      }
    });

    req.pipe(output);
    output.on('finish', () => {
      if (uploadAborted) return;
      uploadFinished = true;
      res.json({ token: saveTranscodeJob({ inputPath, cleanupInput: true }) });
    });
    output.on('error', (error) => {
      cleanupFailedUpload();
      if (!res.headersSent) res.status(500).json({ error: `Could not prepare local media: ${error.message}` });
    });
    const handleUploadAbort = () => {
      if (!uploadFinished && !uploadAborted) {
        uploadAborted = true;
        cleanupFailedUpload();
      }
    };
    req.on('aborted', handleUploadAbort);
    req.on('close', handleUploadAbort);
  });

  router.post('/api/samba/transcode/prune', (req: Request, res: Response) => {
    try {
      const { currentTime } = req.body || {};
      const tmpDir = os.tmpdir();
      const files = fs.readdirSync(tmpDir);
      const protectedPaths = new Set<string>();
      for (const session of activeHlsStreamSessions.values()) {
        protectedPaths.add(session.sessionDir);
        protectedPaths.add(session.filePath);
      }
      for (const job of transcodeJobs.values()) {
        if (job.inputPath) protectedPaths.add(job.inputPath);
      }

      let prunedCount = 0;
      for (const file of files) {
        if (
          file.startsWith('sambavault_') ||
          file.startsWith('sambavault-transcode-') ||
          file.startsWith('transcode-')
        ) {
          const fullPath = path.join(tmpDir, file);
          if (protectedPaths.has(fullPath)) continue;
          try {
            const stat = fs.lstatSync(fullPath);
            if (stat.isSymbolicLink()) continue;
            if (Date.now() - stat.mtimeMs > 5 * 60 * 1000) {
              if (stat.isDirectory()) {
                fs.rmSync(fullPath, { recursive: true, force: true });
              } else {
                fs.unlinkSync(fullPath);
              }
              prunedCount++;
            }
          } catch (err: unknown) {
            console.warn(`[Transcode Prune] Failed pruning "${fullPath}":`, getErrorMessage(err));
          }
        }
      }
      res.json({ success: true, prunedCount, message: `Sliding-window buffer successfully pruned ${prunedCount} stale transcode artifacts at playback time ${currentTime || 0}s.` });
    } catch (err: unknown) {
      res.status(500).json({ error: 'Failed to prune buffer cache', message: getErrorMessage(err) });
    }
  });

  router.get('/api/samba/transcode', (req: Request, res: Response) => {
    try {
      const rawPath = ((req.query.path || req.query.file) as string || '').trim();
      if (!rawPath) {
        return res.status(400).json({ error: 'path query parameter is required' });
      }

      const resolved = resolveAllowedMediaFile(rawPath, {
        minFileBytes: 256,
        allowDirectorySearch: false,
      });
      if (resolved.hadDisallowedInput) {
        return res.status(403).json({
          error: 'Access denied: requested media path is outside allowed media roots or targets a hidden file.',
        });
      }
      const fullPath = resolved.filePath || '';

      if (!fullPath || !fs.existsSync(fullPath)) {
        return res.status(404).json({ error: `Transcode source file not found for path: "${rawPath}"` });
      }

      const mediaType = req.query.type === 'audio' ? 'audio' : 'video';
      const useHardwareAccel = req.query.hwaccel === 'true' || req.body?.hwaccel === true;
      const args = buildFragmentedMp4TranscodeArgs(fullPath, mediaType, useHardwareAccel);

      const ffmpegBin = resolveFfmpegBinary();
      const ffmpeg = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      let stderr = '';

      ffmpeg.stderr.on('data', (chunk: Buffer) => {
        const msg = chunk.toString();
        stderr = (stderr + msg).slice(-8000);
        console.warn('[FFmpeg Transcode Stderr]:', msg.trim());

        const fpsMatch = msg.match(/fps=\s*(\d+(\.\d+)?)/);
        if (fpsMatch) {
          const fps = parseFloat(fpsMatch[1]);
          if (fps < 15) {
            console.warn(`[FFmpeg Pipeline Health] WARNING: Low FPS detected: ${fps} FPS.`);
          }
        }

        const lower = msg.toLowerCase();
        const criticalErrors = ['hwaccel_init_failed', 'non-monotonic dts', 'buffer full', 'frame dropped', 'error', 'warning', 'stall'];
        if (criticalErrors.some((err) => lower.includes(err))) {
          console.warn(`[FFmpeg Secondary Stderr Listener / Stall Monitor] !!! CRITICAL H.265 Transcode Anomaly Detected !!!: "${msg.trim()}"`);
        }
      });

      streamFfmpegOutputToResponse(
        ffmpeg,
        req,
        res,
        mediaType === 'audio' ? 'audio/mp4' : 'video/mp4',
        () => stderr,
        'HEVC/H.265 transcode'
      );
    } catch (err: unknown) {
      if (!res.headersSent) {
        res.status(500).json({ error: 'Transcode streaming failed', details: getErrorMessage(err) });
      }
    }
  });

  router.get('/api/media/transcode/:token', (req: Request, res: Response) => {
    const job = transcodeJobs.get(req.params.token);
    if (!job) return res.status(404).json({ error: 'Transcode session expired. Retry playback to create a new one.' });

    const mediaType = req.query.type === 'audio' ? 'audio' : 'video';
    const useHardwareAccel = req.query.hwaccel === 'true' || req.body?.hwaccel === true;
    const input = job.inputPath || job.inputUrl;

    if (job.inputPath) {
      const stats = fs.existsSync(job.inputPath) ? fs.statSync(job.inputPath) : null;
      if (!stats || stats.isDirectory() || stats.size < 256) {
        return res.status(404).json({
          error: `Transcoding source file does not exist, is a directory, or is unreadable: "${job.inputPath}".`,
        });
      }
    }

    if (!input) return res.status(400).json({ error: 'Transcode source is unavailable.' });

    const args = buildFragmentedMp4TranscodeArgs(input, mediaType, useHardwareAccel);
    const ffmpegBin = resolveFfmpegBinary();
    const ffmpeg = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    ffmpeg.stderr.on('data', (chunk: Buffer) => {
      const msg = chunk.toString();
      stderr = (stderr + msg).slice(-8000);
      console.warn('[FFmpeg Transcode Token Stderr]:', msg.trim());
      const lower = msg.toLowerCase();
      const criticalErrors = ['hwaccel_init_failed', 'non-monotonic dts', 'buffer full', 'frame dropped', 'error', 'warning', 'stall'];
      if (criticalErrors.some((err) => lower.includes(err))) {
        console.warn(`[FFmpeg Secondary Stderr Listener / Stall Monitor] !!! CRITICAL H.265 Token Transcode Anomaly Detected !!!: "${msg.trim()}"`);
      }
    });

    streamFfmpegOutputToResponse(
      ffmpeg,
      req,
      res,
      mediaType === 'audio' ? 'audio/mp4' : 'video/mp4',
      () => stderr,
      'HEVC/H.265 token transcode'
    );
  });

  router.get('/api/media/stream/logs', (req: Request, res: Response) => {
    const limit = Math.min(500, Math.max(10, parseInt((req.query.limit as string) || '200', 10)));
    const filter = ((req.query.filter || req.query.level || '') as string).toLowerCase();
    const onlyErrors = req.query.errorsOnly === 'true' || filter === 'error' || filter === 'errors';
    const snapshot = getFfmpegLogSnapshot(limit, onlyErrors);

    res.json({
      success: true,
      ...snapshot,
      activeSessionsCount: activeHlsStreamSessions.size,
    });
  });

  router.post('/api/media/stream/logs/clear', (_req: Request, res: Response) => {
    const clearedCount = clearFfmpegLogs();
    res.json({ success: true, message: 'FFmpeg transcode logs cleared successfully', clearedCount });
  });

  // ============================================================================
  // TRANSCODE QUEUE API ENDPOINTS
  // ============================================================================

  router.get('/api/media/transcode/queue', (_req: Request, res: Response) => {
    try {
      const queueItems: TranscodeQueueItem[] = [];
      for (const [sessionId, session] of activeHlsStreamSessions.entries()) {
        let segmentCount = 0;
        const totalDuration = session.probeResult?.format?.duration || 0;
        try {
          if (fs.existsSync(session.sessionDir)) {
            const files = fs.readdirSync(session.sessionDir);
            segmentCount = files.filter((f) => f.endsWith('.ts')).length;
          }
        } catch (err: unknown) {
          console.warn(`[Transcode Queue] Failed reading HLS session directory "${session.sessionDir}":`, getErrorMessage(err));
        }

        // Estimate current encoded time (each segment is ~2s)
        const encodedSeconds = segmentCount * 2;
        const progressPercent = totalDuration > 0
          ? Math.min(100, Math.round((encodedSeconds / totalDuration) * 100))
          : (segmentCount > 0 ? Math.min(95, segmentCount * 5) : 10);

        queueItems.push({
          sessionId,
          mediaId: session.mediaId,
          fileName: path.basename(session.filePath),
          filePath: session.filePath,
          preset: session.preset || 'Default Transcode',
          hwaccel: session.hwaccel || 'videotoolbox/auto',
          priority: session.priority || 'normal',
          segmentCount,
          encodedSeconds,
          totalDuration,
          progressPercent,
          createdAt: session.createdAt,
          status: session.process && !session.process.killed ? 'transcoding' : 'idle',
        });
      }

      res.json({
        success: true,
        queue: queueItems,
        activeCount: queueItems.length,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: 'Failed to fetch transcode queue', details: getErrorMessage(err) });
    }
  });

  router.post('/api/media/transcode/queue/:sessionId/prioritize', (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const session = activeHlsStreamSessions.get(sessionId);
      if (!session) {
        return res.status(404).json({ error: 'Transcode task session not found or already completed.' });
      }

      session.priority = 'high';
      pushFfmpegLog(`[Transcode Queue] Prioritized session ${sessionId} (${path.basename(session.filePath)})`);
      res.json({ success: true, sessionId, priority: 'high', message: 'Task priority set to High.' });
    } catch (err: unknown) {
      res.status(500).json({ error: 'Failed to prioritize task', details: getErrorMessage(err) });
    }
  });

  router.post('/api/media/transcode/queue/:sessionId/cancel', (req: Request, res: Response) => {
    try {
      const { sessionId } = req.params;
      const session = activeHlsStreamSessions.get(sessionId);
      if (!session) {
        return res.status(404).json({ error: 'Transcode task session not found or already terminated.' });
      }

      try {
        if (session.process && !session.process.killed) {
          session.process.kill('SIGKILL');
        }
        if (fs.existsSync(session.sessionDir)) {
          fs.rmSync(session.sessionDir, { recursive: true, force: true });
        }
      } catch (err: unknown) {
        console.warn(`[Transcode Queue] Cleanup error while cancelling session ${sessionId}:`, getErrorMessage(err));
      }

      activeHlsStreamSessions.delete(sessionId);
      pushFfmpegLog(`[Transcode Queue] Cancelled & terminated session ${sessionId}`);
      res.json({ success: true, sessionId, message: 'Transcode task cancelled and process terminated.' });
    } catch (err: unknown) {
      res.status(500).json({ error: 'Failed to cancel task', details: getErrorMessage(err) });
    }
  });

  // HLS probe, stop, segment delivery, and master playlist routes
  registerHlsRoutes(router);

  const cleanupHlsSessions = (): void => {
    cleanupAllHlsSessions(hlsGcInterval);
    clearAllTranscodeJobs();
  };

  return { router, cleanupHlsSessions };
}
