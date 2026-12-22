import type { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { getErrorCode, getErrorMessage } from '../errorUtils';
import { resolveAllowedMediaFile } from '../sambaPaths';
import {
  resolveFfmpegBinary,
  probeMediaFile,
  type StreamProbeResult,
} from '../mediaTranscoder';

function setStreamCorsHeaders(res: Response): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
}

export function registerSambaStreamRoutes(router: Router): void {
  // FFmpeg and Codec Diagnostics Endpoint
  router.get('/api/media/diagnostics/ffmpeg', async (_req: Request, res: Response) => {
    try {
      const ffmpegPath = resolveFfmpegBinary();
      execFile(ffmpegPath, ['-version'], { timeout: 5000 }, (err, stdout) => {
        if (err) {
          res.json({
            available: false,
            error: err.message,
            message: 'FFmpeg executable not found in system PATH. Transcoding requires FFmpeg installation.',
            path: ffmpegPath,
            os: process.platform,
            hasH264: false,
            hasHevc: false,
            codecs: [],
            docUrl: 'https://ffmpeg.org/download.html',
            installationGuide: {
              macos: 'brew install ffmpeg',
              windows: 'winget install Gyan.FFmpeg or download from https://ffmpeg.org',
              linux: 'sudo apt update && sudo apt install ffmpeg',
            },
          });
        } else {
          const firstLine = String(stdout || '').split('\n')[0] || 'FFmpeg installed';
          execFile(ffmpegPath, ['-encoders'], { timeout: 5000, maxBuffer: 4 * 1024 * 1024 }, (_cErr, cStdout) => {
            const rawEncoders = (cStdout || '').toLowerCase();
            const hasNvenc = rawEncoders.includes('h264_nvenc') || rawEncoders.includes('hevc_nvenc');
            const hasVtb = rawEncoders.includes('h264_videotoolbox') || rawEncoders.includes('hevc_videotoolbox');
            const hasVaapi = rawEncoders.includes('h264_vaapi') || rawEncoders.includes('hevc_vaapi');

            res.json({
              available: true,
              version: firstLine,
              path: ffmpegPath,
              os: process.platform,
              hwSupport: {
                nvenc: hasNvenc,
                videotoolbox: hasVtb,
                vaapi: hasVaapi,
              },
              docUrl: 'https://ffmpeg.org/download.html',
            });
          });
        }
      });
    } catch (e: unknown) {
      res.json({
        available: false,
        error: getErrorMessage(e),
        message: 'Failed to probe FFmpeg diagnostics.',
        hwSupport: { nvenc: false, videotoolbox: false, vaapi: false },
        docUrl: 'https://ffmpeg.org/download.html',
        os: process.platform,
      });
    }
  });

  // Dedicated Samba Network Share video/audio streaming endpoint with full HTTP 206 Partial Content / Range support
  router.options('/api/samba/stream', (_req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.sendStatus(204);
  });

  router.get('/api/samba/stream', async (req: Request, res: Response) => {
    setStreamCorsHeaders(res);
    res.setHeader('Accept-Ranges', 'bytes');

    try {
      const rawPath = ((req.query.path || req.query.file) as string || '').trim();
      if (!rawPath) {
        return res.status(400).json({ error: 'path query parameter is required' });
      }

      const seasonQuery = req.query.season !== undefined ? parseInt(req.query.season as string, 10) : undefined;
      const episodeQuery = req.query.episode !== undefined ? parseInt(req.query.episode as string, 10) : undefined;
      const fileQuery = ((req.query.file || '') as string).trim();

      const resolved = resolveAllowedMediaFile(rawPath, {
        fileQuery,
        season: Number.isFinite(seasonQuery) ? seasonQuery : undefined,
        episode: Number.isFinite(episodeQuery) ? episodeQuery : undefined,
        allowDirectorySearch: true,
        maxDepth: 10,
      });

      if (resolved.hadDisallowedInput) {
        return res.status(403).json({
          error: 'Access denied: requested media path is outside allowed media roots or targets a hidden file.',
          requestedPath: rawPath,
        });
      }

      const fullPath = resolved.filePath || '';

      if (!fullPath || !fs.existsSync(fullPath)) {
        const searchedRoots = resolved.candidates.slice(0, 4).map((p) => `"${p}"`).join(', ');
        console.warn(`[Samba Stream Proxy] File not found or mounted for: "${rawPath}". Searched candidate roots: ${searchedRoots}`);
        return res.status(404).json({
          error: `Media file not found or storage volume is not mounted: "${rawPath}". Ensure the Samba share is mounted or configure SAMBA_ALLOWED_ROOTS.`,
          requestedPath: rawPath,
          searchedLocations: resolved.candidates.slice(0, 4),
        });
      }

      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) {
        return res.status(404).json({
          error: 'Directory contains no playable media files',
          requestedPath: rawPath,
        });
      }

      const fileSize = stat.size;
      const range = req.headers.range;

      const ext = path.extname(fullPath).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.mp4': 'video/mp4',
        '.m4v': 'video/mp4',
        '.webm': 'video/webm',
        '.ogv': 'video/ogg',
        '.mkv': 'video/x-matroska',
        '.mov': 'video/quicktime',
        '.avi': 'video/x-msvideo',
        '.ts': 'video/mp2t',
        '.m2ts': 'video/mp2t',
        '.wmv': 'video/x-ms-wmv',
        '.flv': 'video/flv',
        '.mp3': 'audio/mpeg',
        '.flac': 'audio/flac',
        '.wav': 'audio/wav',
        '.m4a': 'audio/mp4',
        '.aac': 'audio/aac',
        '.ogg': 'audio/ogg',
      };

      // Detect browser incompatibility: MKV containers or H.265/HEVC codecs cannot be decoded natively by most browsers
      const isMkv = ext === '.mkv' || fullPath.toLowerCase().endsWith('.mkv');
      let probe: StreamProbeResult | null = null;
      try {
        probe = await probeMediaFile(fullPath);
      } catch (e) {
        console.warn(`[Samba Stream Proxy] ffprobe warning for "${fullPath}":`, e);
      }

      const vCodec = (probe?.video?.codec_name || '').toLowerCase();
      const aCodec = (probe?.audio?.codec_name || '').toLowerCase();
      const pixFmt = (probe?.video?.pix_fmt || '').toLowerCase();

      const isHevc = vCodec === 'hevc' || vCodec === 'h265' || vCodec.includes('hevc');
      const isUnsupportedVideo = isMkv || isHevc || vCodec === 'vp9' || vCodec === 'av1' || pixFmt.includes('10le') || pixFmt.includes('444');
      const isUnsupportedAudio = Boolean(aCodec && !['aac', 'mp3', 'opus'].includes(aCodec));
      const requiresTranscode = (isMkv || isHevc || isUnsupportedVideo || isUnsupportedAudio || (probe?.needsTranscoding ?? false)) && req.query.raw !== 'true';

      // Gracefully force FFmpeg transcoding pipeline when browser incompatibility is detected
      if (requiresTranscode) {
        console.log(`[Samba Stream Proxy] Browser incompatibility detected for "${fullPath}" (MKV: ${isMkv}, vCodec: ${vCodec || 'unknown'}, aCodec: ${aCodec || 'unknown'}). Gracefully forcing FFmpeg transcoder pipeline.`);

        const ffmpegBin = resolveFfmpegBinary();
        const transcodeArgs = [
          '-nostdin',
          '-hide_banner',
          '-loglevel', 'warning',
          '-y',
          '-fflags', '+genpts+fastseek',
          '-err_detect', 'ignore_err',
          '-i', fullPath,
          '-map', '0:v:0?',
          '-map', '0:a:0?',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-ac', '2',
          '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
          '-f', 'mp4',
          'pipe:1',
        ];

        const ffmpegProc = spawn(ffmpegBin, transcodeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
        let stderrBuf = '';
        let streamStarted = false;
        let clientClosed = false;

        const killTranscodeProc = () => {
          if (!ffmpegProc.killed) {
            ffmpegProc.kill('SIGTERM');
            const forceKill = setTimeout(() => {
              try {
                if (!ffmpegProc.killed) ffmpegProc.kill('SIGKILL');
              } catch (err: unknown) {
                console.warn('[Samba Stream] SIGKILL cleanup failed:', getErrorMessage(err));
              }
            }, 2000);
            forceKill.unref();
          }
        };

        const onDrain = () => {
          ffmpegProc.stdout.resume();
        };
        res.on('drain', onDrain);

        ffmpegProc.stdout.on('data', (chunk: Buffer) => {
          if (clientClosed || res.writableEnded) return;
          if (!streamStarted) {
            streamStarted = true;
            res.writeHead(200, {
              'Content-Type': 'video/mp4',
              'Access-Control-Allow-Origin': '*',
              'Access-Control-Allow-Headers': 'Range, Content-Type',
              'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
              'Cache-Control': 'no-cache, no-store',
            });
          }
          if (!res.write(chunk)) {
            ffmpegProc.stdout.pause();
          }
        });

        ffmpegProc.stdout.on('end', () => {
          res.off('drain', onDrain);
          if (streamStarted && !res.writableEnded) {
            res.end();
          }
        });

        ffmpegProc.stderr.on('data', (d) => {
          const msg = d.toString();
          stderrBuf = (stderrBuf + msg).slice(-4000);
          if (msg.includes('error') || msg.includes('Error')) {
            console.warn('[Samba Stream FFmpeg Transcode Stderr]:', msg.trim());
          }
        });

        ffmpegProc.on('error', (error: unknown) => {
          res.off('drain', onDrain);
          if (!res.headersSent) {
            const msg = getErrorCode(error) === 'ENOENT'
              ? 'FFmpeg binary not found for Samba stream transcoding.'
              : `Failed to start FFmpeg: ${getErrorMessage(error) || 'Unknown error'}`;
            res.status(503).json({ error: msg });
          } else if (!res.writableEnded) {
            res.end();
          }
        });

        ffmpegProc.on('close', (code) => {
          res.off('drain', onDrain);
          if (!streamStarted && !res.headersSent) {
            res.status(422).json({
              error: stderrBuf.trim() || `FFmpeg exited with code ${code} before producing stream data.`,
            });
          } else if (!res.writableEnded) {
            res.end();
          }
        });

        const handleDisconnect = () => {
          clientClosed = true;
          res.off('drain', onDrain);
          ffmpegProc.stdout.destroy();
          if (!res.writableEnded) {
            killTranscodeProc();
          }
        };
        req.on('close', handleDisconnect);
        res.on('close', handleDisconnect);
        return;
      }

      // Force video/mp4 for video extensions for better browser compatibility
      const videoExtensions = ['.mp4', '.m4v', '.webm', '.mkv', '.mov', '.avi', '.ts', '.m2ts', '.wmv', '.flv'];
      const contentType = videoExtensions.includes(ext) ? 'video/mp4' : (mimeMap[ext] || 'video/mp4');

      console.log(`[Samba Stream Proxy] Resolved file: ${fullPath}, Size: ${fileSize}, Content-Type: ${contentType}`);
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

        if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= fileSize || end >= fileSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
          setStreamCorsHeaders(res);
          return res.end();
        }

        const chunksize = end - start + 1;
        const file = fs.createReadStream(fullPath, { start, end });
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': contentType,
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Range, Content-Type',
          'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
        });
        file.on('error', (streamErr) => {
          console.warn('[Samba Stream Proxy] Range read stream error:', streamErr?.message);
          if (!res.writableEnded) res.end();
        });
        const cleanupRangeStream = () => {
          if (!file.destroyed) file.destroy();
        };
        req.on('close', cleanupRangeStream);
        res.on('close', cleanupRangeStream);
        file.pipe(res);
      } else {
        const file = fs.createReadStream(fullPath);
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Range, Content-Type',
          'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
        });
        file.on('error', (streamErr) => {
          console.warn('[Samba Stream Proxy] Full-file read stream error:', streamErr?.message);
          if (!res.writableEnded) res.end();
        });
        const cleanupFullStream = () => {
          if (!file.destroyed) file.destroy();
        };
        req.on('close', cleanupFullStream);
        res.on('close', cleanupFullStream);
        file.pipe(res);
      }
    } catch (err: unknown) {
      console.error('Samba stream error:', err);
      res.status(500).json({ error: 'Failed to stream media from Samba share', details: getErrorMessage(err) });
    }
  });
}
