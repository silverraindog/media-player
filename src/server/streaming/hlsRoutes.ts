import type { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { SambaPathAccessError } from '../sambaPaths';
import {
  resolveFfmpegBinary,
  probeMediaFile,
  resolveHlsSegmentFilePath,
} from '../mediaTranscoder';
import { pushFfmpegLog } from './ffmpegLogs';
import { getErrorCode, getErrorMessage } from '../errorUtils';
import { resolveStreamSourceFile } from './streamResolver';
import {
  activeHlsStreamSessions,
  hlsSessionStartups,
  getHlsSessionKey,
  destroyHlsSession,
  enforceHlsSessionCap,
  playlistIsReady,
  buildHlsFfmpegArgs,
  type HlsSessionRecord,
} from './hlsSessionManager';

function setHlsCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
}

export function registerHlsRoutes(router: Router): void {
  // Options preflight for media streaming endpoints
  router.options(['/api/media/stream/:id', '/api/media/stream/:id/:segment', '/api/media/stream/:id/probe', '/api/media/stream/:id/index.m3u8'], (_req: Request, res: Response) => {
    setHlsCorsHeaders(res);
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.sendStatus(204);
  });

  // Endpoint 1: Probe media file format via ffprobe
  router.get('/api/media/stream/:id/probe', async (req: Request, res: Response) => {
    setHlsCorsHeaders(res);

    try {
      const rawPath = ((req.query.path || req.query.file || req.params.id) as string || '').trim();
      const resolvedPath = resolveStreamSourceFile(rawPath, req.query);

      if (!resolvedPath || !fs.existsSync(resolvedPath)) {
        return res.status(404).json({
          error: 'Media file not found or storage volume is unmounted.',
          requestedPath: rawPath,
        });
      }

      const probeResult = await probeMediaFile(resolvedPath);
      return res.json({
        success: true,
        mediaId: req.params.id,
        filePath: resolvedPath,
        fileName: path.basename(resolvedPath),
        probe: probeResult,
        transcodeRequired: probeResult.needsTranscoding,
        reasons: probeResult.reasons,
        streamUrl: `/api/media/stream/${encodeURIComponent(req.params.id)}?path=${encodeURIComponent(resolvedPath)}`,
      });
    } catch (err: unknown) {
      if (err instanceof SambaPathAccessError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('[FFmpeg Probe API Error]:', err);
      res.status(500).json({ error: 'FFprobe analysis failed', details: getErrorMessage(err) });
    }
  });

  // Endpoint 2: Stop stream session and release ffmpeg child process
  router.post('/api/media/stream/:id/stop', (req: Request, res: Response) => {
    setHlsCorsHeaders(res);

    try {
      const id = req.params.id;
      let targetSessionKey: string | null = null;
      if (typeof req.query.path === 'string' || typeof req.query.file === 'string') {
        const rawPath = String(req.query.path || req.query.file || '').trim();
        const resolvedPath = resolveStreamSourceFile(rawPath, req.query);
        if (!resolvedPath) {
          return res.status(400).json({ error: 'Could not resolve the HLS session path to stop' });
        }
        targetSessionKey = getHlsSessionKey(id, resolvedPath, req.query);
      }

      let stoppedCount = 0;
      for (const [key, session] of activeHlsStreamSessions.entries()) {
        const matchesSession = targetSessionKey
          ? key === targetSessionKey
          : session.mediaId === id || key.startsWith(id);
        if (matchesSession) {
          if (session.process && !session.process.killed) {
            session.process.kill('SIGTERM');
          }
          try {
            if (fs.existsSync(session.sessionDir)) {
              fs.rmSync(session.sessionDir, { recursive: true, force: true });
            }
          } catch (err: unknown) {
            console.warn(`[FFmpeg HLS Stop] Failed removing session directory "${session.sessionDir}":`, getErrorMessage(err));
          }
          activeHlsStreamSessions.delete(key);
          stoppedCount++;
        }
      }
      res.json({ success: true, stoppedSessions: stoppedCount, message: `Terminated FFmpeg stream session for media ${id}` });
    } catch (err: unknown) {
      if (err instanceof SambaPathAccessError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      res.status(500).json({ error: 'Failed to stop stream', details: getErrorMessage(err) });
    }
  });

  // Endpoint 4: Master HLS stream endpoint (/api/media/stream/:id or /api/media/stream/:id/index.m3u8)
  const handleHlsMasterStream = async (req: Request, res: Response) => {
    setHlsCorsHeaders(res);
    res.setHeader('Accept-Ranges', 'bytes');

    let startupLockKey: string | null = null;
    let startupLock: Promise<void> | null = null;
    let releaseStartupLock: (() => void) | null = null;

    console.log(`[handleHlsMasterStream] Called for media: ${req.params.id}, query: ${JSON.stringify(req.query)}`);
    try {
      const mediaId = req.params.id;

      // Safety guard: If a client or browser resolved a relative segment directly against /api/media/stream/:id
      if (mediaId && (mediaId.endsWith('.ts') || mediaId.endsWith('.m4s') || mediaId.endsWith('.mp4'))) {
        const safeSegName = path.basename(mediaId);
        const referer = req.get('referer') || '';
        const refMatch = referer.match(/\/api\/media\/stream\/([^/?#]+)/);
        const refMediaId = refMatch ? decodeURIComponent(refMatch[1]) : null;
        let targetSession: HlsSessionRecord | undefined;
        for (const session of activeHlsStreamSessions.values()) {
          if (refMediaId && session.mediaId !== refMediaId && !session.sessionId.startsWith(`${refMediaId}_`)) {
            continue;
          }
          const segPath = path.join(session.sessionDir, safeSegName);
          if (fs.existsSync(segPath) && (!targetSession || session.lastAccessed > targetSession.lastAccessed)) {
            targetSession = session;
          }
        }
        if (targetSession) {
          const segPath = path.join(targetSession.sessionDir, safeSegName);
          targetSession.lastAccessed = Date.now();
          if (safeSegName.endsWith('.m4s')) res.setHeader('Content-Type', 'video/iso.segment');
          else if (safeSegName.endsWith('.mp4')) res.setHeader('Content-Type', 'video/mp4');
          else res.setHeader('Content-Type', 'video/mp2t');
          res.setHeader('Cache-Control', 'public, max-age=3600');
          setHlsCorsHeaders(res);
          return res.sendFile(segPath);
        }
        return res.status(404).send(`Segment not found: ${safeSegName}`);
      }

      const rawPath = ((req.query.path || req.query.file || mediaId) as string || '').trim();
      const preset = (req.query.preset as string) || '';
      const hwaccel = ((req.query.hwaccel as string) || '').toLowerCase();
      const codec = ((req.query.codec as string) || 'h264').toLowerCase();
      const forceTranscode = req.query.forceTranscode === 'true';
      const audioTrack = parseInt((req.query.audioTrack as string) || '0', 10);

      let resolvedPath: string | null = null;
      try {
        resolvedPath = resolveStreamSourceFile(rawPath, req.query);
      } catch (err: unknown) {
        if (err instanceof SambaPathAccessError) {
          return res.status(err.statusCode).json({ error: err.message });
        }
        throw err;
      }
      if (!resolvedPath || !fs.existsSync(resolvedPath)) {
        return res.status(404).json({
          error: `Media file not found or volume unmounted for path "${rawPath}"`,
        });
      }

      const sessionKey = getHlsSessionKey(mediaId, resolvedPath, req.query);
      let session = activeHlsStreamSessions.get(sessionKey);

      const sendExistingPlaylist = (candidate: HlsSessionRecord) => {
        candidate.lastAccessed = Date.now();
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        setHlsCorsHeaders(res);
        res.sendFile(candidate.playlistPath);
      };

      const pendingStartup = hlsSessionStartups.get(sessionKey);
      if (pendingStartup) {
        await pendingStartup;
        session = activeHlsStreamSessions.get(sessionKey);
        if (session && playlistIsReady(session)) {
          return sendExistingPlaylist(session);
        }
      } else if (session && playlistIsReady(session)) {
        return sendExistingPlaylist(session);
      }

      startupLock = new Promise<void>((resolve) => {
        releaseStartupLock = resolve;
      });
      startupLockKey = sessionKey;
      hlsSessionStartups.set(sessionKey, startupLock);

      // Otherwise, create a new FFmpeg HLS transcode session
      const probeResult = await probeMediaFile(resolvedPath);
      const sessionDir = path.join(os.tmpdir(), `sambavault_hls_${sessionKey}`);
      if (!fs.existsSync(sessionDir)) {
        fs.mkdirSync(sessionDir, { recursive: true });
      }
      const playlistPath = path.join(sessionDir, 'index.m3u8');
      console.log(`[FFmpeg HLS] Session dir: ${sessionDir}, Playlist: ${playlistPath}`);

      const ffmpegBin = resolveFfmpegBinary();
      const args = buildHlsFfmpegArgs({
        resolvedPath,
        sessionDir,
        playlistPath,
        probeResult,
        preset,
        hwaccel,
        codec,
        forceTranscode,
        audioTrack,
      });

      await enforceHlsSessionCap(sessionKey, mediaId);
      await fs.promises.mkdir(sessionDir, { recursive: true });

      console.log(`[FFmpeg HLS] Spawning transcode for "${resolvedPath}" -> ${playlistPath}`);
      const proc = spawn(ffmpegBin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      let procClosed = false;
      let procExitCode: number | null = null;

      proc.stderr.on('data', (d) => {
        const msg = d.toString();
        stderr = (stderr + msg).slice(-4000);
        pushFfmpegLog(msg);
      });

      proc.on('close', (code) => {
        procClosed = true;
        procExitCode = code;
        console.log(`[FFmpeg HLS Process Exited] code=${code} for session ${sessionKey}`);
        if (code !== 0 && code !== null) {
          pushFfmpegLog(`[FFmpeg HLS ERROR] Process exited abnormally with code ${code} for session ${sessionKey}`);
        } else {
          pushFfmpegLog('[FFmpeg HLS Info] Process cleanly completed / closed with code 0');
        }
      });

      proc.on('error', (err) => {
        procClosed = true;
        console.error('[FFmpeg HLS Process Error]:', err);
        pushFfmpegLog(`[FFmpeg HLS FATAL ERROR] Failed to spawn or execute FFmpeg binary: ${err.message}`);
      });

      session = {
        sessionId: sessionKey,
        mediaId,
        filePath: resolvedPath,
        sessionDir,
        playlistPath,
        process: proc,
        probeResult,
        createdAt: Date.now(),
        lastAccessed: Date.now(),
        preset,
        hwaccel,
      };
      activeHlsStreamSessions.set(sessionKey, session);

      // Wait until playlist has initial content AND at least one segment file exists on disk
      const startWait = Date.now();
      let ready = false;
      while (Date.now() - startWait < 12000) {
        if (procClosed && !ready) {
          break; // Do not wait the full 12s if the FFmpeg process already exited
        }
        if (fs.existsSync(playlistPath)) {
          try {
            const content = fs.readFileSync(playlistPath, 'utf8');
            if (content.includes('.ts') || content.includes('.m4s') || content.includes('#EXT-X-ENDLIST')) {
              const match = content.match(/([a-zA-Z0-9_\-.]+\.(?:ts|m4s))/);
              if (match && match[1]) {
                const segFile = path.join(sessionDir, match[1]);
                if (fs.existsSync(segFile) && fs.statSync(segFile).size > 256) {
                  ready = true;
                  break;
                }
              } else if (content.includes('#EXT-X-ENDLIST')) {
                ready = true;
                break;
              }
            }
          } catch (err: unknown) {
            if (getErrorCode(err) !== 'ENOENT') {
              console.warn(`[FFmpeg HLS] Poll read error on "${playlistPath}":`, getErrorMessage(err));
            }
          }
        }
        await new Promise((r) => setTimeout(r, 120));
      }

      if (!ready) {
        void destroyHlsSession(sessionKey, session);
        return res.status(500).json({
          error: `FFmpeg HLS generation failed to initialize (exit code ${procExitCode ?? 'timeout'})`,
          details: stderr || 'Process exited before generating initial HLS playlist chunk and segment',
        });
      }

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      setHlsCorsHeaders(res);
      res.sendFile(playlistPath);
    } catch (err: unknown) {
      console.error('[FFmpeg Master Stream Error]:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to start HLS stream', details: getErrorMessage(err) });
      }
    } finally {
      if (startupLockKey && startupLock) {
        if (hlsSessionStartups.get(startupLockKey) === startupLock) {
          hlsSessionStartups.delete(startupLockKey);
        }
        releaseStartupLock?.();
      }
    }
  };

  // Endpoint 3: Segment / sub-resource delivery (*.ts or index.m3u8)
  router.get('/api/media/stream/:id/:segment', async (req: Request, res: Response) => {
    setHlsCorsHeaders(res);
    res.setHeader('Accept-Ranges', 'bytes');

    const { id, segment } = req.params;

    if (segment === 'index.m3u8' || segment.endsWith('.m3u8')) {
      return handleHlsMasterStream(req, res);
    }

    // Find corresponding session strictly scoped to this mediaId (prefer most recently active session)
    let matchedSession: HlsSessionRecord | undefined;
    for (const session of activeHlsStreamSessions.values()) {
      if (session.mediaId === id || session.sessionId.startsWith(`${id}_`) || session.sessionId === id) {
        if (!matchedSession || session.lastAccessed > matchedSession.lastAccessed) {
          matchedSession = session;
        }
      }
    }

    if (!matchedSession) {
      return res.status(404).send('HLS stream session not active or expired. Reload player.');
    }

    matchedSession.lastAccessed = Date.now();
    const filePath = resolveHlsSegmentFilePath(matchedSession.sessionDir, segment);
    if (!filePath) {
      return res.status(400).send('Invalid HLS segment name');
    }

    // If segment file is still being created/written by FFmpeg, poll for up to 12000ms
    const startWait = Date.now();
    const getFileSize = (p: string) => {
      try {
        return fs.existsSync(p) ? fs.statSync(p).size : 0;
      } catch (err: unknown) {
        if (getErrorCode(err) !== 'ENOENT') {
          console.warn(`[FFmpeg HLS Segment] Failed stat on "${p}":`, getErrorMessage(err));
        }
        return 0;
      }
    };

    while (getFileSize(filePath) === 0 && Date.now() - startWait < 12000) {
      await new Promise((r) => setTimeout(r, 100));
    }

    if (getFileSize(filePath) === 0) {
      return res.status(404).send(`Segment not ready: ${segment}`);
    }

    if (segment.endsWith('.m3u8')) {
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (segment.endsWith('.ts')) {
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=3600');
    } else if (segment.endsWith('.m4s')) {
      res.setHeader('Content-Type', 'video/iso.segment');
      res.setHeader('Cache-Control', 'public, max-age=3600');
    } else if (segment.endsWith('.mp4')) {
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
    res.sendFile(filePath);
  });

  router.get('/api/media/stream/:id/index.m3u8', handleHlsMasterStream);
  router.get('/api/media/stream/:id', handleHlsMasterStream);
}
