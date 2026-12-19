import { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto, { randomUUID } from 'crypto';
import { execFile, spawn } from 'child_process';
import { Transform } from 'stream';
import { ExternalUrlValidationError, validateExternalImageUrl } from './mediaArtRoutes';
import {
  SAMBA_SHARE_ROOT,
  stripVirtualFranchiseSuffix,
  sanitizeTauriPath,
  sanitizeSambaPath,
  resolveSambaFullPath,
} from '../sambaPaths';

export function resolveFfmpegBinary(): string {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  const candidates = [
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/opt/local/bin/ffmpeg',
    '/usr/bin/ffmpeg',
    '/bin/ffmpeg',
  ];
  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand)) {
        return cand;
      }
    } catch {}
  }
  return process.env.FFMPEG_PATH || 'ffmpeg';
}

export function resolveFfprobeBinary(): string {
  if (process.env.FFPROBE_PATH && fs.existsSync(process.env.FFPROBE_PATH)) {
    return process.env.FFPROBE_PATH;
  }
  const candidates = [
    '/opt/homebrew/bin/ffprobe',
    '/usr/local/bin/ffprobe',
    '/opt/local/bin/ffprobe',
    '/usr/bin/ffprobe',
    '/bin/ffprobe',
  ];
  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand)) {
        return cand;
      }
    } catch {}
  }
  return process.env.FFPROBE_PATH || 'ffprobe';
}

// ============================================================================
// FFMPEG BACKEND MEDIA PROBING & ON-THE-FLY HLS STREAMING PIPELINE
// Route: /api/media/stream/:id
// ============================================================================

export interface StreamProbeResult {
  format: {
    format_name: string;
    format_long_name?: string;
    duration: number;
    size: number;
    bit_rate?: number;
  };
  video?: {
    codec_name: string;
    codec_long_name?: string;
    profile?: string;
    width: number;
    height: number;
    pix_fmt?: string;
    r_frame_rate?: string;
    fps?: number;
    bit_rate?: number;
  };
  audio?: {
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
  };
  audioStreams?: Array<{
    index: number;
    audioIndex: number;
    codec_name: string;
    codec_long_name?: string;
    channels?: number;
    sample_rate?: number;
    bit_rate?: number;
    channel_layout?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: any;
    };
  }>;
  subtitleStreams?: Array<{
    index: number;
    codec_name: string;
    codec_long_name?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: any;
    };
  }>;
  chapters?: Array<{
    id: number;
    start_time: number;
    end_time: number;
    tags?: {
      title?: string;
      [key: string]: any;
    };
  }>;
  rawStreams: any[];
  needsVideoTranscode: boolean;
  needsAudioTranscode: boolean;
  needsTranscoding: boolean;
  reasons: string[];
}

const PROBE_CACHE_MAX_ENTRIES = 120;
const PROBE_CACHE_TTL_MS = 10 * 60 * 1000;
const probeResultCache = new Map<string, { result: StreamProbeResult; expiresAt: number }>();
const probeInFlight = new Map<string, Promise<StreamProbeResult>>();

export async function probeMediaFile(filePath: string): Promise<StreamProbeResult> {
  let cacheKey = filePath;
  try {
    const st = await fs.promises.stat(filePath);
    cacheKey = `${filePath}:${st.size}:${Math.floor(st.mtimeMs)}`;
  } catch {
    return runProbeMediaFile(filePath);
  }

  const now = Date.now();
  const cached = probeResultCache.get(cacheKey);
  if (cached) {
    if (cached.expiresAt > now) {
      // Refresh LRU order
      probeResultCache.delete(cacheKey);
      probeResultCache.set(cacheKey, cached);
      return cached.result;
    }
    probeResultCache.delete(cacheKey);
  }

  const inFlight = probeInFlight.get(cacheKey);
  if (inFlight) return inFlight;

  const task = runProbeMediaFile(filePath)
    .then((result) => {
      if (probeResultCache.size >= PROBE_CACHE_MAX_ENTRIES) {
        const oldestKey = probeResultCache.keys().next().value;
        if (oldestKey !== undefined) probeResultCache.delete(oldestKey);
      }
      probeResultCache.set(cacheKey, { result, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
      return result;
    })
    .finally(() => {
      if (probeInFlight.get(cacheKey) === task) {
        probeInFlight.delete(cacheKey);
      }
    });

  probeInFlight.set(cacheKey, task);
  return task;
}

function runProbeMediaFile(filePath: string): Promise<StreamProbeResult> {
  return new Promise((resolve, reject) => {
    const ffprobeBin = resolveFfprobeBinary();
    const args = [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      filePath,
    ];

    const proc = spawn(ffprobeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const MAX_PROBE_BYTES = 10 * 1024 * 1024;
    let stdout = '';
    let stderr = '';
    let settled = false;

    const killProbe = () => {
      try {
        if (!proc.killed) proc.kill('SIGTERM');
        const force = setTimeout(() => {
          try {
            if (!proc.killed) proc.kill('SIGKILL');
          } catch {}
        }, 1500);
        force.unref();
      } catch {}
    };

    const probeTimeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      killProbe();
      reject(new Error(`ffprobe timed out after 15s for "${filePath}"`));
    }, 15000);
    probeTimeout.unref();

    proc.stdout.on('data', (d) => {
      if (settled) return;
      if (stdout.length + d.length > MAX_PROBE_BYTES) {
        settled = true;
        clearTimeout(probeTimeout);
        killProbe();
        reject(new Error('ffprobe output exceeded 10MB limit'));
        return;
      }
      stdout += d.toString();
    });
    proc.stderr.on('data', (d) => {
      if (stderr.length < 64 * 1024) {
        stderr += d.toString();
      }
    });

    proc.on('close', (code) => {
      clearTimeout(probeTimeout);
      if (settled) return;
      settled = true;
      if (code !== 0 && !stdout) {
        return reject(new Error(stderr || `ffprobe exited with code ${code}`));
      }
      try {
        const parsed = JSON.parse(stdout);
        const format = parsed.format || {};
        const streams: any[] = parsed.streams || [];
        const chapters: any[] = parsed.chapters || [];

        const videoStream = streams.find((s) => s.codec_type === 'video');
        const audioStream = streams.find((s) => s.codec_type === 'audio');

        const audioStreams = streams
          .filter((s) => s.codec_type === 'audio')
          .map((s, idx) => ({
            index: s.index,
            audioIndex: idx,
            codec_name: s.codec_name || 'unknown',
            codec_long_name: s.codec_long_name,
            channels: s.channels || 2,
            sample_rate: s.sample_rate ? parseInt(s.sample_rate, 10) : 48000,
            bit_rate: s.bit_rate ? parseInt(s.bit_rate, 10) : undefined,
            channel_layout: s.channel_layout,
            tags: s.tags || {},
          }));

        const subtitleStreams = streams
          .filter((s) => s.codec_type === 'subtitle')
          .map((s) => ({
            index: s.index,
            codec_name: s.codec_name || 'unknown',
            codec_long_name: s.codec_long_name,
            tags: s.tags || {},
          }));

        const parsedChapters = chapters.map((c) => ({
            id: c.id,
            start_time: parseFloat(c.start_time),
            end_time: parseFloat(c.end_time),
            tags: c.tags || {},
        }));

        const reasons: string[] = [];
        let needsVideoTranscode = false;
        let needsAudioTranscode = false;

        let videoInfo: any = undefined;
        if (videoStream) {
          const vCodec = (videoStream.codec_name || '').toLowerCase();
          const pixFmt = (videoStream.pix_fmt || '').toLowerCase();
          let fps = 24;
          if (videoStream.r_frame_rate) {
            const parts = videoStream.r_frame_rate.split('/');
            if (parts.length === 2 && parseFloat(parts[1]) > 0) {
              fps = Math.round(parseFloat(parts[0]) / parseFloat(parts[1]));
            }
          }
          videoInfo = {
            codec_name: videoStream.codec_name,
            codec_long_name: videoStream.codec_long_name,
            profile: videoStream.profile,
            width: videoStream.width || 0,
            height: videoStream.height || 0,
            pix_fmt: videoStream.pix_fmt,
            r_frame_rate: videoStream.r_frame_rate,
            fps,
            bit_rate: videoStream.bit_rate ? parseInt(videoStream.bit_rate, 10) : undefined,
          };

          const isHevc = vCodec === 'hevc' || vCodec === 'h265' || vCodec.includes('hevc');
          const isMkvPath = filePath.toLowerCase().endsWith('.mkv');
          if (vCodec !== 'h264' || isHevc || isMkvPath || (pixFmt && (pixFmt.includes('10le') || pixFmt.includes('444')))) {
            needsVideoTranscode = true;
            reasons.push(`Video codec "${vCodec}" (${pixFmt || 'unknown format'}) requires transcoding to H.264 (yuv420p) for universal browser support`);
          }
        }

        let audioInfo: any = undefined;
        if (audioStream) {
          const aCodec = (audioStream.codec_name || '').toLowerCase();
          audioInfo = {
            codec_name: audioStream.codec_name,
            codec_long_name: audioStream.codec_long_name,
            channels: audioStream.channels || 2,
            sample_rate: audioStream.sample_rate ? parseInt(audioStream.sample_rate, 10) : 48000,
            bit_rate: audioStream.bit_rate ? parseInt(audioStream.bit_rate, 10) : undefined,
            channel_layout: audioStream.channel_layout,
          };

          const isUnsupportedAudio = aCodec !== 'aac' && aCodec !== 'mp3';
          if (isUnsupportedAudio || filePath.toLowerCase().endsWith('.mkv')) {
            needsAudioTranscode = true;
            reasons.push(`Audio codec "${aCodec}" requires transcoding to AAC stereo`);
          }
        }

        const container = (format.format_name || '').toLowerCase();
        const isMkvContainer = container.includes('matroska') || container.includes('mkv') || filePath.toLowerCase().endsWith('.mkv');
        if (isMkvContainer) {
          needsVideoTranscode = true;
          needsAudioTranscode = true;
          reasons.push(`MKV container format "${container}" with variable timestamps requires transcoding to H.264 / AAC for browser playback`);
        } else if (container.includes('webm') || container.includes('avi') || container.includes('flv')) {
          reasons.push(`Container format "${container}" repackaged into HLS MPEG-TS segments`);
        }

        resolve({
          format: {
            format_name: format.format_name || 'unknown',
            format_long_name: format.format_long_name,
            duration: format.duration ? parseFloat(format.duration) : 0,
            size: format.size ? parseInt(format.size, 10) : 0,
            bit_rate: format.bit_rate ? parseInt(format.bit_rate, 10) : undefined,
          },
          video: videoInfo,
          audio: audioInfo,
          audioStreams,
          subtitleStreams,
          chapters: parsedChapters,
          rawStreams: streams,
          needsVideoTranscode,
          needsAudioTranscode,
          needsTranscoding: needsVideoTranscode || needsAudioTranscode,
          reasons,
        });
      } catch (parseErr: any) {
        reject(new Error(`Failed to parse ffprobe output: ${parseErr.message}`));
      }
    });

    proc.on('error', (err) => {
      clearTimeout(probeTimeout);
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

export function resolveHlsSegmentFilePath(sessionDir: string, segment: string): string | null {
  if (
    !segment ||
    segment === '.' ||
    segment === '..' ||
    path.isAbsolute(segment) ||
    segment.includes('/') ||
    segment.includes('\\')
  ) {
    return null;
  }

  const sessionRoot = path.resolve(sessionDir);
  const filePath = path.resolve(sessionRoot, segment);
  const relativePath = path.relative(sessionRoot, filePath);
  if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
    return null;
  }
  return filePath;
}

export interface StreamingRouterDeps {
  port: number;
}

export interface StreamingRouterHandle {
  router: Router;
  cleanupHlsSessions: () => void;
}

export function createStreamingRouter(deps: StreamingRouterDeps): StreamingRouterHandle {
  const { port } = deps;
  const router = Router();

// FFmpeg and Codec Diagnostics Endpoint
router.get('/api/media/diagnostics/ffmpeg', async (req: Request, res: Response) => {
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
  } catch (e: any) {
    res.json({
      available: false,
      error: e?.message,
      message: 'Failed to probe FFmpeg diagnostics.',
      hwSupport: { nvenc: false, videotoolbox: false, vaapi: false },
      docUrl: 'https://ffmpeg.org/download.html',
      os: process.platform,
    });
  }
});

// Dedicated Samba Network Share video/audio streaming endpoint with full HTTP 206 Partial Content / Range support
router.options('/api/samba/stream', (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.sendStatus(204);
});

router.get('/api/samba/stream', async (req: Request, res: Response) => {
  // Explicitly allow cross-origin requests and range streaming headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
  res.setHeader('Accept-Ranges', 'bytes');

  try {
    const rawPath = ((req.query.path || req.query.file) as string || '').trim();
    if (!rawPath) {
      return res.status(400).json({ error: 'path query parameter is required' });
    }

    const seasonQuery = req.query.season !== undefined ? parseInt(req.query.season as string, 10) : undefined;
    const episodeQuery = req.query.episode !== undefined ? parseInt(req.query.episode as string, 10) : undefined;
    const fileQuery = ((req.query.file || '') as string).trim();

    // 1. Sanitize rawPath by stripping local protocols while preserving absolute filesystem paths
    let cleanRaw = sanitizeTauriPath(rawPath);

    // Strip virtual franchise series suffixes like "/Glee (Main Series)" -> "/Glee"
    const stripVirtual = (p: string) => {
      return p
        .replace(/\/([^/]+)\/\1\s+\((?:Main Series|\d{4})\)(?=\/|$)/gi, '/$1')
        .replace(/\/([^/]+)\s+\(Main Series\)(?=\/|$)/gi, '/$1');
    };
    const cleanRawStripped = stripVirtual(cleanRaw);

    // Extract relative path within Samba share
    const getShareRelative = (p: string) => {
      let rel = p;
      rel = rel.replace(/^(?:smb:)?\/{2,}[^/]+\/[^/]+(?:\/|$)/i, '');
      rel = rel.replace(/^\/?(?:Volumes|mnt|media)\/[^/]+(?:\/|$)/i, '');
      rel = rel.replace(/^[a-zA-Z]:\/?/, '');
      return rel.replace(/^[/\\]+/, '');
    };

    const relPath = getShareRelative(cleanRaw);
    const relPathStripped = getShareRelative(cleanRawStripped);

    // Candidate search roots
    const candidateRoots = Array.from(new Set([
      cleanRaw,
      cleanRawStripped,
      resolveSambaFullPath(cleanRaw),
      resolveSambaFullPath(cleanRawStripped),
      relPath ? path.join(SAMBA_SHARE_ROOT, relPath) : '',
      relPathStripped ? path.join(SAMBA_SHARE_ROOT, relPathStripped) : '',
      path.join(SAMBA_SHARE_ROOT, cleanRaw.replace(/^[/\\]+/, '')),
      path.join('/Volumes', cleanRaw.replace(/^[/\\]+/, '')),
      path.join('/mnt', cleanRaw.replace(/^[/\\]+/, '')),
    ])).filter(Boolean);

    // Also check subdirectories of /Volumes or /mnt if they exist
    try {
      if (fs.existsSync('/Volumes')) {
        const mounted = fs.readdirSync('/Volumes');
        for (const m of mounted) {
          if (!m.startsWith('.')) {
            candidateRoots.push(path.join('/Volumes', m, cleanRaw.replace(/^[/\\]+/, '')));
            if (relPathStripped) candidateRoots.push(path.join('/Volumes', m, relPathStripped));
          }
        }
      }
    } catch (e) {}

    const videoAudioExtensions = new Set([
      '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
      '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
    ]);

    let fullPath = '';

    // 1. Direct file check across candidate roots
    for (const root of candidateRoots) {
      if (fs.existsSync(root)) {
        try {
          const stat = fs.statSync(root);
          if (stat.isFile()) {
            const rootName = path.basename(root);
            if (rootName.startsWith('._')) {
              const siblingPath = path.join(path.dirname(root), rootName.slice(2));
              if (!fs.existsSync(siblingPath) || !fs.statSync(siblingPath).isFile()) continue;
              fullPath = siblingPath;
            } else {
              fullPath = root;
            }
            console.log(`[Samba Stream Proxy] Resolved direct file: ${fullPath}`);
            break;
          }
        } catch (e) {}
      }
    }

    // 2. If path is a directory, find matching episode or media file inside
    if (!fullPath) {
      for (const root of candidateRoots) {
        if (fs.existsSync(root)) {
          try {
            const stat = fs.statSync(root);
            if (stat.isDirectory()) {
              console.log(`[Samba Stream Proxy] Searching directory: ${root}`);
              // Helper to scan directory for media files
              const findInDir = (dirPath: string, depth = 0): string | null => {
                if (depth > 10) return null;
                const entries = fs.readdirSync(dirPath, { withFileTypes: true });

                // If specific filename requested
                if (fileQuery) {
                  const requestedName = fileQuery.replace(/^\._/, '');
                  for (const entry of entries) {
                    if (!entry.name.startsWith('._') && entry.isFile() && entry.name.toLowerCase() === requestedName.toLowerCase()) {
                      return path.join(dirPath, entry.name);
                    }
                  }
                }

                // If season & episode requested
                if (seasonQuery !== undefined && episodeQuery !== undefined) {
                  // Patterns: S01E02, s1e2, 1x02, E02, Episode 2, etc.
                  const sPad = String(seasonQuery).padStart(2, '0');
                  const ePad = String(episodeQuery).padStart(2, '0');
                  const epPatterns = [
                    new RegExp(`[sS]0?${seasonQuery}[eE]0?${episodeQuery}\\b`, 'i'),
                    new RegExp(`\\b${seasonQuery}x0?${episodeQuery}\\b`, 'i'),
                    new RegExp(`[eE]0?${episodeQuery}\\b`, 'i'),
                    new RegExp(`episode[ ._-]*0?${episodeQuery}\\b`, 'i'),
                    new RegExp(`ep[ ._-]*0?${episodeQuery}\\b`, 'i'),
                  ];

                  // First check files in this directory
                  for (const entry of entries) {
                    if (entry.isFile() && !entry.name.startsWith('._')) {
                      const ext = path.extname(entry.name).toLowerCase();
                      if (videoAudioExtensions.has(ext)) {
                        for (const pat of epPatterns) {
                          if (pat.test(entry.name)) {
                            return path.join(dirPath, entry.name);
                          }
                        }
                      }
                    }
                  }

                  // Check season subfolder (e.g. "Season 01", "Season 1", "S01")
                  for (const entry of entries) {
                    if (entry.isDirectory()) {
                      const lower = entry.name.toLowerCase();
                      if (
                        lower.includes(`season ${seasonQuery}`) ||
                        lower.includes(`season ${sPad}`) ||
                        lower.includes(`season${seasonQuery}`) ||
                        lower.includes(`season${sPad}`) ||
                        lower === `s${seasonQuery}` ||
                        lower === `s${sPad}`
                      ) {
                        const foundInSeason = findInDir(path.join(dirPath, entry.name), depth + 1);
                        if (foundInSeason) return foundInSeason;
                      }
                    }
                  }
                }

                // Fallback: Return first video/audio file found
                for (const entry of entries) {
                  if (entry.isFile() && !entry.name.startsWith('._')) {
                    const ext = path.extname(entry.name).toLowerCase();
                    if (videoAudioExtensions.has(ext)) {
                      return path.join(dirPath, entry.name);
                    }
                  }
                }

                // Check subdirectories
                for (const entry of entries) {
                  if (entry.isDirectory() && !entry.name.startsWith('.')) {
                    const found = findInDir(path.join(dirPath, entry.name), depth + 1);
                    if (found) return found;
                  }
                }

                return null;
              };

              const found = findInDir(root);
              if (found) {
                fullPath = found;
                break;
              }
            }
          } catch (e) {}
        }
      }
    }


    if (!fullPath || !fs.existsSync(fullPath)) {
      const searchedRoots = candidateRoots.slice(0, 4).map((p) => `"${p}"`).join(', ');
      console.warn(`[Samba Stream Proxy] File not found or mounted for: "${rawPath}". Searched candidate roots: ${searchedRoots}`);
      return res.status(404).json({
        error: `Media file not found or storage volume is not mounted: "${rawPath}". Searched candidate paths: ${searchedRoots}. Ensure the Samba share is mounted or provide an accessible local path.`,
        requestedPath: rawPath,
        searchedLocations: candidateRoots.slice(0, 4),
      });
    }

    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      // If fullPath is still a directory, scan it recursively for the first playable media file
      const foundPlayable = (() => {
        const scan = (dirPath: string, depth = 0): string | null => {
          if (depth > 10) return null;
          try {
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });
            for (const entry of entries) {
              if (entry.isFile() && !entry.name.startsWith('._')) {
                const ext = path.extname(entry.name).toLowerCase();
                if (videoAudioExtensions.has(ext)) {
                  return path.join(dirPath, entry.name);
                }
              }
            }
            for (const entry of entries) {
              if (entry.isDirectory() && !entry.name.startsWith('.')) {
                const found = scan(path.join(dirPath, entry.name), depth + 1);
                if (found) return found;
              }
            }
          } catch (e) {}
          return null;
        };
        return scan(fullPath);
      })();

      if (foundPlayable && fs.existsSync(foundPlayable) && fs.statSync(foundPlayable).isFile()) {
        fullPath = foundPlayable;
      } else {
        return res.status(404).json({
          error: 'Directory contains no playable media files',
          requestedPath: rawPath,
        });
      }
    }

    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Resolved path is not an accessible media file' });
    }
    const activeFileStat = fs.statSync(fullPath);
    if (activeFileStat.isDirectory()) {
      return res.status(404).json({ error: 'Resolved path is a directory, not a media file' });
    }
    const fileSize = activeFileStat.size;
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
            } catch {}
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

      ffmpegProc.on('error', (error: any) => {
        res.off('drain', onDrain);
        if (!res.headersSent) {
          const msg = error?.code === 'ENOENT'
            ? 'FFmpeg binary not found for Samba stream transcoding.'
            : `Failed to start FFmpeg: ${error?.message || 'Unknown error'}`;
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
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
        return res.end();
      }

      const chunksize = end - start + 1;
      const file = fs.createReadStream(fullPath, { start, end });
      const head = {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Range, Content-Type',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
      };
      res.writeHead(206, head);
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
      const head = {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Range, Content-Type',
        'Access-Control-Expose-Headers': 'Content-Range, Content-Length',
      };
      const file = fs.createReadStream(fullPath);
      res.writeHead(200, head);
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
  } catch (err: any) {
    console.error('Samba stream error:', err);
    res.status(500).json({ error: 'Failed to stream media from Samba share', details: err?.message });
  }
});

type TranscodeJob = { inputPath?: string; inputUrl?: string; cleanupInput?: boolean; timer?: NodeJS.Timeout };
const MAX_TRANSCODE_JOBS = 100;
const transcodeJobs = new Map<string, TranscodeJob>();

function evictTranscodeJob(token: string) {
  const existing = transcodeJobs.get(token);
  if (!existing) return;
  if (existing.timer) clearTimeout(existing.timer);
  transcodeJobs.delete(token);
  // Only remove server-created temporary upload files, never user source media files
  if (existing.cleanupInput && existing.inputPath) {
    fs.promises.unlink(existing.inputPath).catch(() => {});
  }
}

function saveTranscodeJob(job: TranscodeJob): string {
  while (transcodeJobs.size >= MAX_TRANSCODE_JOBS) {
    const oldestToken = transcodeJobs.keys().next().value;
    if (oldestToken === undefined) break;
    evictTranscodeJob(oldestToken);
  }
  const token = randomUUID();
  job.timer = setTimeout(() => {
    evictTranscodeJob(token);
  }, 3 * 60 * 60 * 1000);
  job.timer.unref();
  transcodeJobs.set(token, job);
  return token;
}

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
    } catch {}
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
    } catch (err: any) {
      if (err instanceof ExternalUrlValidationError) {
        return res.status(400).json({ error: err.message });
      }
    }
  }

  return res.status(404).json({
    error: `Cannot transcode media: File not found or storage volume is unmounted for source "${sourcePath || sourceUrl || 'unknown'}". Please ensure the file is present in the mounted Samba share.`,
  });
});

const MAX_TRANSCODE_UPLOAD_BYTES = Number(process.env.MAX_TRANSCODE_UPLOAD_BYTES || 2 * 1024 * 1024 * 1024);

router.post('/api/media/transcode/upload', (req: Request, res: Response) => {
  const token = randomUUID();
  const inputPath = path.join(os.tmpdir(), `sambavault-transcode-${token}`);
  const output = fs.createWriteStream(inputPath, { flags: 'wx' });
  let receivedBytes = 0;
  let uploadFinished = false;
  let uploadAborted = false;

  const cleanupFailedUpload = () => {
    output.destroy();
    fs.promises.unlink(inputPath).catch(() => {});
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

class CircularBufferTransform extends Transform {
  constructor() {
    // Enforce 512KB highWaterMark for chunked backpressure without retaining duplicate buffers in heap
    super({ highWaterMark: 512 * 1024 });
  }

  _transform(chunk: Buffer, _encoding: string, callback: () => void) {
    this.push(chunk);
    callback();
  }
}

function streamFfmpegOutputToResponse(
  ffmpeg: ReturnType<typeof spawn>,
  req: Request,
  res: Response,
  contentType: string,
  getStderr: () => string,
  failureContext: string
) {
  const bufferStream = new CircularBufferTransform();
  let streamStarted = false;
  let clientClosed = false;

  const killProc = () => {
    if (!ffmpeg.killed) {
      ffmpeg.kill('SIGTERM');
      const forceTimer = setTimeout(() => {
        try {
          if (!ffmpeg.killed) ffmpeg.kill('SIGKILL');
        } catch {}
      }, 2000);
      forceTimer.unref();
    }
  };

  const onDrain = () => {
    bufferStream.resume();
  };
  res.on('drain', onDrain);

  if (ffmpeg.stdout) {
    ffmpeg.stdout.on('error', () => {});
    ffmpeg.stdout.pipe(bufferStream);
  }

  bufferStream.on('data', (chunk: Buffer) => {
    if (clientClosed || res.writableEnded) return;
    if (!streamStarted) {
      streamStarted = true;
      if (!res.headersSent) {
        res.status(200);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Access-Control-Allow-Origin', '*');
      }
    }
    if (!res.write(chunk)) {
      bufferStream.pause();
    }
  });

  bufferStream.on('end', () => {
    res.off('drain', onDrain);
    if (streamStarted && !res.writableEnded) {
      res.end();
    }
  });

  bufferStream.on('error', () => {
    res.off('drain', onDrain);
  });

  ffmpeg.on('error', (error) => {
    res.off('drain', onDrain);
    if (!res.headersSent) {
      const message = (error as any).code === 'ENOENT'
        ? 'FFmpeg is not installed or FFMPEG_PATH is not configured in system PATH.'
        : `Could not start FFmpeg: ${error.message}`;
      res.status(503).json({ error: message });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  ffmpeg.on('close', (code) => {
    res.off('drain', onDrain);
    if (!streamStarted && !res.headersSent) {
      res.status(422).json({
        error: getStderr().trim() || `FFmpeg process exited with code ${code} while decoding media (${failureContext}).`,
      });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  const handleClose = () => {
    clientClosed = true;
    res.off('drain', onDrain);
    bufferStream.destroy();
    if (ffmpeg.stdout && !ffmpeg.stdout.destroyed) {
      ffmpeg.stdout.destroy();
    }
    if (!res.writableEnded) {
      killProc();
    }
  };

  req.on('close', handleClose);
  res.on('close', handleClose);
}

router.post('/api/samba/transcode/prune', (req: Request, res: Response) => {
  try {
    const { currentTime } = req.body;
    const tmpDir = os.tmpdir();
    const files = fs.readdirSync(tmpDir);
    const protectedPaths = new Set<string>([path.join(tmpDir, 'sambavault_master_preview.mp4')]);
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
          const stat = fs.statSync(fullPath);
          if (Date.now() - stat.mtimeMs > 5 * 60 * 1000) {
            if (stat.isDirectory()) {
              fs.rmSync(fullPath, { recursive: true, force: true });
            } else {
              fs.unlinkSync(fullPath);
            }
            prunedCount++;
          }
        } catch {}
      }
    }
    res.json({ success: true, prunedCount, message: `Sliding-window buffer successfully pruned ${prunedCount} stale transcode artifacts at playback time ${currentTime || 0}s.` });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to prune buffer cache', message: err?.message });
  }
});

router.get('/api/samba/transcode', (req: Request, res: Response) => {
  try {
    const rawPath = ((req.query.path || req.query.file) as string || '').trim();
    if (!rawPath) {
      return res.status(400).json({ error: 'path query parameter is required' });
    }

    let cleanRaw = sanitizeTauriPath(rawPath);

    const candidateRoots = Array.from(new Set([
      cleanRaw,
      path.resolve(cleanRaw),
      resolveSambaFullPath(cleanRaw),
      path.join(SAMBA_SHARE_ROOT, cleanRaw.replace(/^[/\\]+/, '')),
      path.join('/Volumes', cleanRaw.replace(/^[/\\]+/, '')),
      path.join('/mnt', cleanRaw.replace(/^[/\\]+/, '')),
    ])).filter(Boolean);

    let fullPath = '';
    for (const root of candidateRoots) {
      if (fs.existsSync(root)) {
        try {
          const stat = fs.statSync(root);
          if (stat.isFile() && stat.size > 256) {
            fullPath = root;
            break;
          }
        } catch {}
      }
    }

    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: `Transcode source file not found for path: "${rawPath}"` });
    }

    const mediaType = req.query.type === 'audio' ? 'audio' : 'video';
    const useHardwareAccel = req.query.hwaccel === 'true' || req.body?.hwaccel === true;

    const args = [
      '-nostdin',
      '-hide_banner',
      '-loglevel', 'warning',
    ];

    if (useHardwareAccel && mediaType === 'video') {
      args.push('-hwaccel', 'auto');
    }

    args.push(
      '-fflags', '+genpts+fastseek',
      '-err_detect', 'ignore_err',
      '-i', fullPath,
    );

    if (mediaType === 'audio') {
      args.push('-map', '0:a:0?', '-vn');
    } else {
      args.push('-map', '0:v:0?', '-map', '0:a:0?');
      args.push(
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-max_muxing_queue_size', '9999'
      );
    }
    args.push(
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ac', '2',
      '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
      '-f', 'mp4',
      'pipe:1'
    );

    const ffmpegBin = resolveFfmpegBinary();
    const ffmpeg = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';

    ffmpeg.stderr.on('data', (chunk: Buffer) => {
      const msg = chunk.toString();
      stderr = (stderr + msg).slice(-8000);
      console.warn('[FFmpeg Transcode Stderr]:', msg.trim());
      
      // Parse FPS and Latency
      const fpsMatch = msg.match(/fps=\s*(\d+(\.\d+)?)/);
      if (fpsMatch) {
        const fps = parseFloat(fpsMatch[1]);
        // Forward FPS to client if possible
        if (fps < 15) {
            console.warn(`[FFmpeg Pipeline Health] WARNING: Low FPS detected: ${fps} FPS.`);
        }
      }
      
      const lower = msg.toLowerCase();
      const criticalErrors = ['hwaccel_init_failed', 'non-monotonic dts', 'buffer full', 'frame dropped', 'error', 'warning', 'stall'];
      if (criticalErrors.some(err => lower.includes(err))) {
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
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: 'Transcode streaming failed', details: err?.message });
    }
  }
});

router.get('/api/media/transcode/:token', (req: Request, res: Response) => {
  const job = transcodeJobs.get(req.params.token);
  if (!job) return res.status(404).json({ error: 'Transcode session expired. Retry playback to create a new one.' });

  const mediaType = req.query.type === 'audio' ? 'audio' : 'video';
  const useHardwareAccel = req.query.hwaccel === 'true' || req.body?.hwaccel === true;
  let input = job.inputPath || job.inputUrl;

  // Verify input file exists
  if (job.inputPath) {
    const stats = fs.existsSync(job.inputPath) ? fs.statSync(job.inputPath) : null;
    if (!stats || stats.isDirectory() || stats.size < 256) {
      return res.status(404).json({
        error: `Transcoding source file does not exist, is a directory, or is unreadable: "${job.inputPath}".`,
      });
    }
  }

  if (!input) return res.status(400).json({ error: 'Transcode source is unavailable.' });

  const args = [
    '-nostdin',
    '-hide_banner',
    '-loglevel', 'warning',
  ];

  if (useHardwareAccel && mediaType === 'video') {
    args.push('-hwaccel', 'auto');
  }

  args.push(
    '-fflags', '+genpts+fastseek',
    '-err_detect', 'ignore_err',
    '-i', input,
  );

  if (mediaType === 'audio') {
    args.push('-map', '0:a:0?', '-vn');
  } else {
    args.push('-map', '0:v:0?', '-map', '0:a:0?');
    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-max_muxing_queue_size', '9999'
    );
  }
  args.push(
    '-c:a', 'aac',
    '-b:a', '192k',
    '-ac', '2',
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof',
    '-f', 'mp4',
    'pipe:1'
  );

  const ffmpegBin = resolveFfmpegBinary();
  const ffmpeg = spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  ffmpeg.stderr.on('data', (chunk: Buffer) => {
    const msg = chunk.toString();
    stderr = (stderr + msg).slice(-8000);
    console.warn('[FFmpeg Transcode Token Stderr]:', msg.trim());
    const lower = msg.toLowerCase();
    const criticalErrors = ['hwaccel_init_failed', 'non-monotonic dts', 'buffer full', 'frame dropped', 'error', 'warning', 'stall'];
    if (criticalErrors.some(err => lower.includes(err))) {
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

const ffmpegLogRingBuffer: string[] = [];
function pushFfmpegLog(line: string) {
  const timestamp = new Date().toLocaleTimeString();
  const trimmed = line.trim();
  if (!trimmed) return;
  const formatted = `[${timestamp}] ${trimmed}`;
  ffmpegLogRingBuffer.push(formatted);
  if (ffmpegLogRingBuffer.length > 500) {
    ffmpegLogRingBuffer.shift();
  }
}

router.get('/api/media/stream/logs', (req: Request, res: Response) => {
  const limit = Math.min(500, Math.max(10, parseInt((req.query.limit as string) || '200', 10)));
  const filter = ((req.query.filter || req.query.level || '') as string).toLowerCase();
  const onlyErrors = req.query.errorsOnly === 'true' || filter === 'error' || filter === 'errors';

  const isErrorLine = (line: string) => {
    const l = line.toLowerCase();
    return (
      l.includes('error') ||
      l.includes('failed') ||
      l.includes('invalid') ||
      l.includes('non-monotonic') ||
      l.includes('non-monotonous') ||
      l.includes('fatal') ||
      l.includes('hwaccel_init_failed') ||
      l.includes('conversion failed') ||
      l.includes('broken pipe') ||
      l.includes('sigterm') ||
      l.includes('exited with code') ||
      l.includes('decoder') ||
      l.includes('critical')
    );
  };

  let lines = ffmpegLogRingBuffer;
  if (onlyErrors) {
    lines = lines.filter(isErrorLine);
  }

  const errorCount = ffmpegLogRingBuffer.filter(isErrorLine).length;

  res.json({
    success: true,
    lines: lines.slice(-limit),
    totalCaptured: ffmpegLogRingBuffer.length,
    errorCount,
    activeSessionsCount: activeHlsStreamSessions.size,
  });
});

router.post('/api/media/stream/logs/clear', (req: Request, res: Response) => {
  const clearedCount = ffmpegLogRingBuffer.length;
  ffmpegLogRingBuffer.length = 0;
  res.json({ success: true, message: 'FFmpeg transcode logs cleared successfully', clearedCount });
});

// ============================================================================
// TRANSCODE QUEUE API ENDPOINTS
// ============================================================================

router.get('/api/media/transcode/queue', (req: Request, res: Response) => {
  try {
    const queueItems: any[] = [];
    for (const [sessionId, session] of activeHlsStreamSessions.entries()) {
      let segmentCount = 0;
      let totalDuration = session.probeResult?.format?.duration || 0;
      try {
        if (fs.existsSync(session.sessionDir)) {
          const files = fs.readdirSync(session.sessionDir);
          segmentCount = files.filter((f) => f.endsWith('.ts')).length;
        }
      } catch {}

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
        priority: (session as any).priority || 'normal',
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
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch transcode queue', details: err?.message });
  }
});

router.post('/api/media/transcode/queue/:sessionId/prioritize', (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;
    const session = activeHlsStreamSessions.get(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Transcode task session not found or already completed.' });
    }

    (session as any).priority = 'high';
    pushFfmpegLog(`[Transcode Queue] Prioritized session ${sessionId} (${path.basename(session.filePath)})`);
    res.json({ success: true, sessionId, priority: 'high', message: 'Task priority set to High.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to prioritize task', details: err?.message });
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
    } catch {}

    activeHlsStreamSessions.delete(sessionId);
    pushFfmpegLog(`[Transcode Queue] Cancelled & terminated session ${sessionId}`);
    res.json({ success: true, sessionId, message: 'Transcode task cancelled and process terminated.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to cancel task', details: err?.message });
  }
});

function resolveStreamSourceFile(targetPath: string, queryParams: any = {}): string | null {
  if (!targetPath) return null;

  const seasonQuery = queryParams.season !== undefined ? parseInt(queryParams.season as string, 10) : undefined;
  const episodeQuery = queryParams.episode !== undefined ? parseInt(queryParams.episode as string, 10) : undefined;
  const fileQuery = ((queryParams.file || '') as string).trim();

  let cleanRaw = sanitizeTauriPath(targetPath);

  const stripVirtual = (p: string) => {
    return p
      .replace(/\/([^/]+)\/\1\s+\((?:Main Series|\d{4})\)(?=\/|$)/gi, '/$1')
      .replace(/\/([^/]+)\s+\(Main Series\)(?=\/|$)/gi, '/$1');
  };
  const cleanRawStripped = stripVirtual(cleanRaw);

  const getShareRelative = (p: string) => {
    let rel = p;
    rel = rel.replace(/^(?:smb:)?\/{2,}[^/]+\/[^/]+(?:\/|$)/i, '');
    rel = rel.replace(/^\/?(?:Volumes|mnt|media)\/[^/]+(?:\/|$)/i, '');
    rel = rel.replace(/^[a-zA-Z]:\/?/, '');
    return rel.replace(/^[/\\]+/, '');
  };

  const relPath = getShareRelative(cleanRaw);
  const relPathStripped = getShareRelative(cleanRawStripped);

  const candidateRoots = Array.from(new Set([
    cleanRaw,
    cleanRawStripped,
    path.resolve(cleanRaw),
    path.resolve(cleanRawStripped),
    resolveSambaFullPath(cleanRaw),
    resolveSambaFullPath(cleanRawStripped),
    relPath ? path.join(SAMBA_SHARE_ROOT, relPath) : '',
    relPathStripped ? path.join(SAMBA_SHARE_ROOT, relPathStripped) : '',
    path.join(SAMBA_SHARE_ROOT, cleanRaw.replace(/^[/\\]+/, '')),
    path.join('/Volumes', cleanRaw.replace(/^[/\\]+/, '')),
    path.join('/mnt', cleanRaw.replace(/^[/\\]+/, '')),
  ])).filter(Boolean);

  try {
    if (fs.existsSync('/Volumes')) {
      const mounted = fs.readdirSync('/Volumes');
      for (const m of mounted) {
        if (!m.startsWith('.')) {
          candidateRoots.push(path.join('/Volumes', m, cleanRaw.replace(/^[/\\]+/, '')));
          if (relPathStripped) candidateRoots.push(path.join('/Volumes', m, relPathStripped));
        }
      }
    }
  } catch (e) {}

  const videoAudioExtensions = new Set([
    '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
    '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
  ]);

  for (const root of candidateRoots) {
    if (fs.existsSync(root)) {
      try {
        const stat = fs.statSync(root);
        if (stat.isFile() && stat.size > 256) {
          const rootName = path.basename(root);
          if (rootName.startsWith('._')) {
            const sibling = path.join(path.dirname(root), rootName.slice(2));
            if (fs.existsSync(sibling) && fs.statSync(sibling).isFile()) return sibling;
          } else {
            return root;
          }
        } else if (stat.isDirectory()) {
          const findInDir = (dirPath: string, depth = 0): string | null => {
            if (depth > 8) return null;
            const entries = fs.readdirSync(dirPath, { withFileTypes: true });
            if (fileQuery) {
              const reqName = fileQuery.replace(/^\._/, '').toLowerCase();
              for (const e of entries) {
                if (!e.name.startsWith('._') && e.isFile() && e.name.toLowerCase() === reqName) {
                  return path.join(dirPath, e.name);
                }
              }
            }
            if (seasonQuery !== undefined && episodeQuery !== undefined) {
              const epPatterns = [
                new RegExp(`[sS]0?${seasonQuery}[eE]0?${episodeQuery}\\b`, 'i'),
                new RegExp(`\\b${seasonQuery}x0?${episodeQuery}\\b`, 'i'),
                new RegExp(`[eE]0?${episodeQuery}\\b`, 'i'),
                new RegExp(`episode[ ._-]*0?${episodeQuery}\\b`, 'i'),
              ];
              for (const e of entries) {
                if (e.isFile() && !e.name.startsWith('._')) {
                  const ext = path.extname(e.name).toLowerCase();
                  if (videoAudioExtensions.has(ext)) {
                    for (const pat of epPatterns) {
                      if (pat.test(e.name)) return path.join(dirPath, e.name);
                    }
                  }
                }
              }
            }
            for (const e of entries) {
              if (e.isFile() && !e.name.startsWith('._')) {
                const ext = path.extname(e.name).toLowerCase();
                if (videoAudioExtensions.has(ext)) return path.join(dirPath, e.name);
              }
            }
            for (const e of entries) {
              if (e.isDirectory() && !e.name.startsWith('.')) {
                const found = findInDir(path.join(dirPath, e.name), depth + 1);
                if (found) return found;
              }
            }
            return null;
          };
          const found = findInDir(root);
          if (found) return found;
        }
      } catch (e) {}
    }
  }

  return null;
}

interface HlsSessionRecord {
  sessionId: string;
  mediaId: string;
  filePath: string;
  sessionDir: string;
  playlistPath: string;
  process: ReturnType<typeof spawn> | null;
  probeResult: StreamProbeResult;
  createdAt: number;
  lastAccessed: number;
  preset?: string;
  hwaccel?: string;
}

const activeHlsStreamSessions = new Map<string, HlsSessionRecord>();
const hlsSessionStartups = new Map<string, Promise<void>>();

function getHlsSessionKey(mediaId: string, resolvedPath: string, queryParams: any): string {
  const preset = (queryParams.preset as string) || '';
  const hwaccel = (queryParams.hwaccel as string || '').toLowerCase();
  const codec = (queryParams.codec as string || 'h264').toLowerCase();
  const forceTranscode = queryParams.forceTranscode === 'true';
  const audioTrack = parseInt((queryParams.audioTrack as string) || '0', 10);
  const fingerprint = resolvedPath + preset + hwaccel + codec + forceTranscode + audioTrack;
  return `${mediaId}_${crypto.createHash('md5').update(fingerprint).digest('hex').slice(0, 10)}`;
}


const MAX_ACTIVE_HLS_SESSIONS = 4;

function destroyHlsSession(key: string, session: HlsSessionRecord, reason?: string): Promise<void> {
  activeHlsStreamSessions.delete(key);
  try {
    if (session.process && !session.process.killed) {
      const p = session.process;
      p.kill('SIGTERM');
      const fk = setTimeout(() => {
        try {
          if (!p.killed) p.kill('SIGKILL');
        } catch {}
      }, 2000);
      fk.unref();
    }
  } catch {}
  if (reason) {
    console.log(`[FFmpeg HLS] ${reason}: ${key}`);
  }
  if (session.sessionDir) {
    return fs.promises.rm(session.sessionDir, { recursive: true, force: true }).catch(() => {});
  }
  return Promise.resolve();
}

async function enforceHlsSessionCap(nextSessionKey: string, mediaId: string): Promise<void> {
  const removals: Promise<void>[] = [];
  // Replace stale session for the same key or competing codec/preset/track streams for the same mediaId
  for (const [key, existing] of Array.from(activeHlsStreamSessions.entries())) {
    if (key === nextSessionKey || (mediaId && existing.mediaId === mediaId)) {
      const p = destroyHlsSession(key, existing, key === nextSessionKey ? 'Replaced stale session' : 'Replaced previous variant session');
      if (key === nextSessionKey) removals.push(p);
    }
  }
  // Evict least-recently-accessed sessions if cap is reached
  while (activeHlsStreamSessions.size >= MAX_ACTIVE_HLS_SESSIONS) {
    let oldestKey: string | null = null;
    let oldestSession: HlsSessionRecord | null = null;
    for (const [key, existing] of activeHlsStreamSessions.entries()) {
      if (!oldestSession || existing.lastAccessed < oldestSession.lastAccessed) {
        oldestKey = key;
        oldestSession = existing;
      }
    }
    if (!oldestKey || !oldestSession) break;
    void destroyHlsSession(oldestKey, oldestSession, 'Evicted LRU session due to concurrency cap');
  }
  if (removals.length > 0) {
    await Promise.all(removals);
  }
}

// Periodic session garbage collector (idle > 15 minutes)
const hlsGcInterval = setInterval(() => {
  const now = Date.now();
  for (const [key, session] of Array.from(activeHlsStreamSessions.entries())) {
    if (now - session.lastAccessed > 15 * 60 * 1000) {
      destroyHlsSession(key, session, 'Evicted idle session');
    }
  }
}, 5 * 60 * 1000);
hlsGcInterval.unref();



// Options preflight for media streaming endpoints
router.options(['/api/media/stream/:id', '/api/media/stream/:id/:segment', '/api/media/stream/:id/probe', '/api/media/stream/:id/index.m3u8'], (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.sendStatus(204);
});

// Endpoint 1: Probe media file format via ffprobe
router.get('/api/media/stream/:id/probe', async (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');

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
  } catch (err: any) {
    console.error('[FFmpeg Probe API Error]:', err);
    res.status(500).json({ error: 'FFprobe analysis failed', details: err?.message });
  }
});

// Endpoint 2: Stop stream session and release ffmpeg child process
router.post('/api/media/stream/:id/stop', (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');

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
        } catch {}
        activeHlsStreamSessions.delete(key);
        stoppedCount++;
      }
    }
    res.json({ success: true, stoppedSessions: stoppedCount, message: `Terminated FFmpeg stream session for media ${id}` });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to stop stream', details: err?.message });
  }
});

// Endpoint 3: Segment / sub-resource delivery (*.ts or index.m3u8)
router.get('/api/media/stream/:id/:segment', async (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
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
    } catch {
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

// Endpoint 4: Master HLS stream endpoint (/api/media/stream/:id or /api/media/stream/:id/index.m3u8)
const handleHlsMasterStream = async (req: Request, res: Response) => {
  // Explicitly allow cross-origin requests and range streaming headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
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
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
        res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
        return res.sendFile(segPath);
      }
      return res.status(404).send(`Segment not found: ${safeSegName}`);
    }

    const rawPath = ((req.query.path || req.query.file || mediaId) as string || '').trim();
    const preset = (req.query.preset as string) || '';
    const hwaccel = (req.query.hwaccel as string || '').toLowerCase();
    const codec = (req.query.codec as string || 'h264').toLowerCase();
    const forceTranscode = req.query.forceTranscode === 'true';
    const audioTrack = parseInt((req.query.audioTrack as string) || '0', 10);

    const resolvedPath = resolveStreamSourceFile(rawPath, req.query);
    if (!resolvedPath || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        error: `Media file not found or volume unmounted for path "${rawPath}"`,
      });
    }

    const sessionKey = getHlsSessionKey(mediaId, resolvedPath, req.query);
    let session = activeHlsStreamSessions.get(sessionKey);

    const playlistIsReady = (candidate: HlsSessionRecord): boolean => {
      if (!fs.existsSync(candidate.playlistPath)) return false;
      try {
        const content = fs.readFileSync(candidate.playlistPath, 'utf8');
        return content.includes('.ts') || content.includes('.m4s') || content.includes('#EXT-X-ENDLIST');
      } catch {}
      return false;
    };
    const sendExistingPlaylist = (candidate: HlsSessionRecord) => {
      candidate.lastAccessed = Date.now();
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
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
    const isDarwin = os.platform() === 'darwin';
    const isLinux = os.platform() === 'linux';

    const args: string[] = [
      '-nostdin',
      '-hide_banner',
      '-loglevel', 'warning',
      '-y',
    ];

    // Determine video encoder and hardware acceleration compatibility:
    // If software libx264 is used, DO NOT pass -hwaccel auto before -i as hardware surface
    // decoders (like videotoolbox_vld on macOS) cannot be fed into libx264 without failure.
    let vEncoder = 'libx264';
    if (codec === 'hevc') {
      if (hwaccel === 'videotoolbox' || (hwaccel && isDarwin)) vEncoder = 'hevc_videotoolbox';
      else if (hwaccel === 'nvenc') vEncoder = 'hevc_nvenc';
      else if (hwaccel === 'vaapi') vEncoder = 'hevc_vaapi';
      else vEncoder = 'libx265';
    } else if (codec === 'av1') {
      if (hwaccel === 'videotoolbox' || (hwaccel && isDarwin)) vEncoder = 'av1_videotoolbox';
      else if (hwaccel === 'nvenc') vEncoder = 'av1_nvenc';
      else if (hwaccel === 'vaapi') vEncoder = 'av1_vaapi';
      else vEncoder = 'libx264';
    } else {
      if (hwaccel === 'videotoolbox') vEncoder = 'h264_videotoolbox';
      else if (hwaccel === 'nvenc') vEncoder = 'h264_nvenc';
      else if (hwaccel === 'vaapi') vEncoder = 'h264_vaapi';
      else vEncoder = 'libx264';
    }

    // Only apply hardware decode flags if matching dedicated hardware encoder pipeline is active
    if (vEncoder.includes('nvenc')) {
      args.push('-hwaccel', 'cuda');
    } else if (vEncoder.includes('vaapi')) {
      args.push('-hwaccel', 'vaapi');
    }

    args.push(
      '-fflags', '+genpts+fastseek',
      '-err_detect', 'ignore_err',
      '-probesize', '10M',
      '-analyzeduration', '10M',
      '-avoid_negative_ts', 'make_zero',
      '-i', resolvedPath,
    );

    // Map streams
    const hasVideo = Boolean(probeResult.video);
    const hasAudio = Boolean(probeResult.audio);

    if (hasVideo) {
      args.push('-map', '0:v:0?');
      const isMkvFile = resolvedPath.toLowerCase().endsWith('.mkv') || (probeResult.format.format_name || '').toLowerCase().includes('matroska');
      const isHevcVideo = (probeResult.video?.codec_name || '').toLowerCase() === 'hevc' || (probeResult.video?.codec_name || '').toLowerCase() === 'h265' || (probeResult.video?.codec_name || '').toLowerCase().includes('hevc');
      const hasExplicitHardwareEncoder = ['videotoolbox', 'nvenc', 'vaapi'].includes(hwaccel);
      const shouldTranscodeVideo = probeResult.needsVideoTranscode || isMkvFile || isHevcVideo || forceTranscode || Boolean(preset) || hasExplicitHardwareEncoder || codec !== 'h264';

      if (shouldTranscodeVideo) {
        args.push('-c:v', vEncoder);
        if (vEncoder === 'h264_videotoolbox') {
          args.push('-b:v', '4500k', '-pix_fmt', 'yuv420p', '-g', '48');
        } else if (vEncoder === 'libx264' || vEncoder.includes('h264')) {
          args.push('-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-g', '48', '-keyint_min', '24', '-sc_threshold', '0');
        } else if (vEncoder === 'libx265' || vEncoder.includes('hevc')) {
          args.push('-preset', 'medium', '-crf', '28', '-pix_fmt', 'yuv420p', '-g', '48', '-keyint_min', '24');
        }

        // Apply resolution and bitrate presets
        if (preset === '1080p-HighBitrate') {
          args.push('-vf', 'scale=-2:1080', '-b:v', '5500k', '-maxrate', '6500k', '-bufsize', '10000k');
        } else if (preset === '720p-LowBandwidth') {
          args.push('-vf', 'scale=-2:720', '-b:v', '2200k', '-maxrate', '2800k', '-bufsize', '5000k');
        } else if (preset === '480p-Mobile') {
          args.push('-vf', 'scale=-2:480', '-b:v', '1000k', '-maxrate', '1400k', '-bufsize', '2500k');
        }
      } else {
        // Direct stream copy with Annex B bitstream filter so HLS.js demuxer can parse NAL units cleanly
        args.push('-c:v', 'copy', '-bsf:v', 'h264_mp4toannexb');
      }
    }

    if (hasAudio) {
      const selectedAudio = probeResult.audioStreams?.[audioTrack] || probeResult.audioStreams?.[0];
      const audioSpecifier = selectedAudio ? `0:${selectedAudio.index}` : `0:a:${audioTrack}`;
      args.push('-map', audioSpecifier);

      // Always encode audio to clean AAC stereo 48kHz for HLS streams:
      // Guarantees ADTS sync headers for MPEG-TS and clean AAC for fMP4, avoiding all audio demux errors
      args.push('-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-ar', '48000');
    }

    // Segment configuration for fast first-frame latency with bounded disk footprint (~6 min window)
    const isFmp4 = codec === 'hevc' || codec === 'av1';
    if (isFmp4) {
      args.push(
        '-f', 'hls',
        '-hls_time', '2',
        '-hls_list_size', '150',
        '-hls_delete_threshold', '30',
        '-hls_segment_type', 'fmp4',
        '-hls_fmp4_init_filename', 'init.mp4',
        '-hls_segment_filename', path.join(sessionDir, 'seg_%04d.m4s'),
        '-hls_flags', 'independent_segments+delete_segments',
        playlistPath
      );
    } else {
      args.push(
        '-muxpreload', '0',
        '-muxdelay', '0',
        '-f', 'hls',
        '-hls_time', '2',
        '-hls_list_size', '150',
        '-hls_delete_threshold', '30',
        '-hls_segment_type', 'mpegts',
        '-hls_segment_filename', path.join(sessionDir, 'seg_%04d.ts'),
        '-hls_flags', 'independent_segments+delete_segments',
        playlistPath
      );
    }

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
        pushFfmpegLog(`[FFmpeg HLS Info] Process cleanly completed / closed with code 0`);
      }
    });

    proc.on('error', (err) => {
      procClosed = true;
      console.error(`[FFmpeg HLS Process Error]:`, err);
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
            const match = content.match(/([a-zA-Z0-9_\-\.]+\.(?:ts|m4s))/);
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
        } catch {}
      }
      await new Promise((r) => setTimeout(r, 120));
    }

    if (!ready) {
      destroyHlsSession(sessionKey, session);
      return res.status(500).json({
        error: `FFmpeg HLS generation failed to initialize (exit code ${procExitCode ?? 'timeout'})`,
        details: stderr || 'Process exited before generating initial HLS playlist chunk and segment',
      });
    }

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length');
    res.sendFile(playlistPath);
  } catch (err: any) {
    console.error('[FFmpeg Master Stream Error]:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to start HLS stream', details: err?.message });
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

router.get('/api/media/stream/:id/index.m3u8', handleHlsMasterStream);
router.get('/api/media/stream/:id', handleHlsMasterStream);

  const cleanupHlsSessions = (): void => {
    clearInterval(hlsGcInterval);
    for (const [key, session] of activeHlsStreamSessions.entries()) {
      try {
        if (session.process && !session.process.killed) {
          session.process.kill('SIGTERM');
        }
        if (fs.existsSync(session.sessionDir)) {
          fs.rmSync(session.sessionDir, { recursive: true, force: true });
        }
      } catch {}
      activeHlsStreamSessions.delete(key);
    }
    for (const token of Array.from(transcodeJobs.keys())) {
      evictTranscodeJob(token);
    }
  };

  return { router, cleanupHlsSessions };
}
