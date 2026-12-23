import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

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
    } catch (err) {
      console.warn(`[MediaTranscoder] Error checking ffmpeg path "${cand}":`, err);
    }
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
    } catch (err) {
      console.warn(`[MediaTranscoder] Error checking ffprobe path "${cand}":`, err);
    }
  }
  return process.env.FFPROBE_PATH || 'ffprobe';
}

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
    color_space?: string;
    color_transfer?: string;
    color_primaries?: string;
    color_range?: string;
    bits_per_raw_sample?: number;
    hdr_format?: string;
    dolby_vision_profile?: string;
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
      [key: string]: unknown;
    };
  }>;
  subtitleStreams?: Array<{
    index: number;
    codec_name: string;
    codec_long_name?: string;
    tags?: {
      language?: string;
      title?: string;
      [key: string]: unknown;
    };
  }>;
  chapters?: Array<{
    id: number;
    start_time: number;
    end_time: number;
    tags?: {
      title?: string;
      [key: string]: unknown;
    };
  }>;
  rawStreams: Record<string, unknown>[];
  needsVideoTranscode: boolean;
  needsAudioTranscode: boolean;
  needsTranscoding: boolean;
  reasons: string[];
}

export interface VideoHdrMetadata {
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
  color_range?: string;
  bits_per_raw_sample?: number;
  hdr_format?: string;
  dolby_vision_profile?: string;
}

export function extractVideoHdrInfo(videoStream: Record<string, unknown>): VideoHdrMetadata {
  const sideDataList = Array.isArray(videoStream.side_data_list)
    ? (videoStream.side_data_list as Array<Record<string, unknown>>)
    : [];
  const doviData = sideDataList.find(
    (sd) => typeof sd.side_data_type === 'string' && sd.side_data_type.toLowerCase().includes('dovi')
  );
  const colorTransfer = typeof videoStream.color_transfer === 'string' ? videoStream.color_transfer : undefined;
  let hdrFormat: string | undefined;
  if (doviData) {
    hdrFormat = 'Dolby Vision';
  } else if (colorTransfer === 'smpte2084') {
    hdrFormat = 'HDR10 (PQ)';
  } else if (colorTransfer === 'arib-std-b67') {
    hdrFormat = 'HLG';
  }
  const doviProfile =
    doviData && doviData.dv_profile !== undefined
      ? `Profile ${String(doviData.dv_profile)}${
          doviData.dv_bl_signal_compatibility_id ? `.${String(doviData.dv_bl_signal_compatibility_id)}` : ''
        }`
      : undefined;

  const rawBits =
    typeof videoStream.bits_per_raw_sample === 'number'
      ? videoStream.bits_per_raw_sample
      : typeof videoStream.bits_per_raw_sample === 'string'
      ? parseInt(videoStream.bits_per_raw_sample, 10)
      : NaN;

  return {
    color_space: typeof videoStream.color_space === 'string' ? videoStream.color_space : undefined,
    color_transfer: colorTransfer,
    color_primaries: typeof videoStream.color_primaries === 'string' ? videoStream.color_primaries : undefined,
    color_range: typeof videoStream.color_range === 'string' ? videoStream.color_range : undefined,
    bits_per_raw_sample: Number.isFinite(rawBits) && rawBits > 0 ? rawBits : undefined,
    hdr_format: hdrFormat,
    dolby_vision_profile: doviProfile,
  };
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
          } catch (killErr) {
            console.warn('[MediaTranscoder] Error sending SIGKILL to ffprobe:', killErr);
          }
        }, 1500);
        force.unref();
      } catch (termErr) {
        console.warn('[MediaTranscoder] Error terminating ffprobe:', termErr);
      }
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
        interface RawFfStream {
          codec_type?: string;
          codec_name?: string;
          codec_long_name?: string;
          profile?: string;
          width?: number;
          height?: number;
          pix_fmt?: string;
          r_frame_rate?: string;
          bit_rate?: string | number;
          channels?: number;
          sample_rate?: string | number;
          channel_layout?: string;
          index?: number;
          tags?: Record<string, unknown>;
          [key: string]: unknown;
        }
        interface RawFfChapter {
          id?: number;
          start_time?: string | number;
          end_time?: string | number;
          tags?: { title?: string; [key: string]: unknown };
          [key: string]: unknown;
        }
        const streams: RawFfStream[] = Array.isArray(parsed.streams) ? parsed.streams : [];
        const chapters: RawFfChapter[] = Array.isArray(parsed.chapters) ? parsed.chapters : [];

        const videoStream = streams.find((s) => s.codec_type === 'video');
        const audioStream = streams.find((s) => s.codec_type === 'audio');

        const audioStreams = streams
          .filter((s) => s.codec_type === 'audio')
          .map((s, idx) => ({
            index: typeof s.index === 'number' ? s.index : idx,
            audioIndex: idx,
            codec_name: s.codec_name || 'unknown',
            codec_long_name: s.codec_long_name,
            channels: s.channels || 2,
            sample_rate: s.sample_rate ? parseInt(String(s.sample_rate), 10) : 48000,
            bit_rate: s.bit_rate ? parseInt(String(s.bit_rate), 10) : undefined,
            channel_layout: s.channel_layout,
            tags: s.tags || {},
          }));

        const subtitleStreams = streams
          .filter((s) => s.codec_type === 'subtitle')
          .map((s, idx) => ({
            index: typeof s.index === 'number' ? s.index : idx,
            codec_name: s.codec_name || 'unknown',
            codec_long_name: s.codec_long_name,
            tags: s.tags || {},
          }));

        const parsedChapters = chapters.map((c, idx) => ({
          id: typeof c.id === 'number' ? c.id : idx,
          start_time: parseFloat(String(c.start_time || 0)),
          end_time: parseFloat(String(c.end_time || 0)),
          tags: c.tags || {},
        }));

        const reasons: string[] = [];
        let needsVideoTranscode = false;
        let needsAudioTranscode = false;

        let videoInfo: StreamProbeResult['video'] = undefined;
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
          const hdrInfo = extractVideoHdrInfo(videoStream as Record<string, unknown>);

          videoInfo = {
            codec_name: videoStream.codec_name || 'unknown',
            codec_long_name: videoStream.codec_long_name,
            profile: videoStream.profile,
            width: videoStream.width || 0,
            height: videoStream.height || 0,
            pix_fmt: videoStream.pix_fmt,
            r_frame_rate: videoStream.r_frame_rate,
            fps,
            bit_rate: videoStream.bit_rate ? parseInt(String(videoStream.bit_rate), 10) : undefined,
            ...hdrInfo,
          };

          const isHevc = vCodec === 'hevc' || vCodec === 'h265' || vCodec.includes('hevc');
          const isMkvPath = filePath.toLowerCase().endsWith('.mkv');
          if (vCodec !== 'h264' || isHevc || isMkvPath || (pixFmt && (pixFmt.includes('10le') || pixFmt.includes('444')))) {
            needsVideoTranscode = true;
            reasons.push(`Video codec "${vCodec}" (${pixFmt || 'unknown format'}) requires transcoding to H.264 (yuv420p) for universal browser support`);
          }
        }

        let audioInfo: StreamProbeResult['audio'] = undefined;
        if (audioStream) {
          const aCodec = (audioStream.codec_name || '').toLowerCase();
          audioInfo = {
            codec_name: audioStream.codec_name || 'unknown',
            codec_long_name: audioStream.codec_long_name,
            channels: audioStream.channels || 2,
            sample_rate: audioStream.sample_rate ? parseInt(String(audioStream.sample_rate), 10) : 48000,
            bit_rate: audioStream.bit_rate ? parseInt(String(audioStream.bit_rate), 10) : undefined,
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
          rawStreams: streams as Record<string, unknown>[],
          needsVideoTranscode,
          needsAudioTranscode,
          needsTranscoding: needsVideoTranscode || needsAudioTranscode,
          reasons,
        });
      } catch (parseErr: unknown) {
        const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
        reject(new Error(`Failed to parse ffprobe output: ${msg}`));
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
