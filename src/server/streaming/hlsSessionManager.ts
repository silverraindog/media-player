import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type { spawn } from 'child_process';
import { getErrorMessage } from '../errorUtils';
import type { StreamProbeResult } from '../mediaTranscoder';
import type { StreamQueryParams } from './streamResolver';

export interface HlsSessionRecord {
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
  priority?: string;
}

export const activeHlsStreamSessions = new Map<string, HlsSessionRecord>();
export const hlsSessionStartups = new Map<string, Promise<void>>();

const MAX_ACTIVE_HLS_SESSIONS = 4;

export function getHlsSessionKey(mediaId: string, resolvedPath: string, queryParams: StreamQueryParams): string {
  const preset = typeof queryParams.preset === 'string' ? queryParams.preset : '';
  const hwaccel = typeof queryParams.hwaccel === 'string' ? queryParams.hwaccel.toLowerCase() : '';
  const codec = typeof queryParams.codec === 'string' ? queryParams.codec.toLowerCase() : 'h264';
  const forceTranscode = queryParams.forceTranscode === 'true';
  const audioTrack = parseInt(typeof queryParams.audioTrack === 'string' ? queryParams.audioTrack : '0', 10);
  const fingerprint = resolvedPath + preset + hwaccel + codec + forceTranscode + audioTrack;
  return `${mediaId}_${crypto.createHash('md5').update(fingerprint).digest('hex').slice(0, 10)}`;
}

export function destroyHlsSession(key: string, session: HlsSessionRecord, reason?: string): Promise<void> {
  activeHlsStreamSessions.delete(key);
  try {
    if (session.process && !session.process.killed) {
      const p = session.process;
      p.kill('SIGTERM');
      const fk = setTimeout(() => {
        try {
          if (!p.killed) p.kill('SIGKILL');
        } catch (err: unknown) {
          console.warn(`[FFmpeg HLS] SIGKILL cleanup failed for ${key}:`, getErrorMessage(err));
        }
      }, 2000);
      fk.unref();
    }
  } catch (err: unknown) {
    console.warn(`[FFmpeg HLS] Failed terminating process for ${key}:`, getErrorMessage(err));
  }
  if (reason) {
    console.log(`[FFmpeg HLS] ${reason}: ${key}`);
  }
  if (session.sessionDir) {
    return fs.promises.rm(session.sessionDir, { recursive: true, force: true }).catch((err: unknown) => {
      console.warn(`[FFmpeg HLS] Failed removing session directory "${session.sessionDir}":`, getErrorMessage(err));
    });
  }
  return Promise.resolve();
}

export async function enforceHlsSessionCap(nextSessionKey: string, mediaId: string): Promise<void> {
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

export function startHlsGcInterval(): NodeJS.Timeout {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, session] of Array.from(activeHlsStreamSessions.entries())) {
      if (now - session.lastAccessed > 15 * 60 * 1000) {
        void destroyHlsSession(key, session, 'Evicted idle session');
      }
    }
  }, 5 * 60 * 1000);
  timer.unref();
  return timer;
}

export function cleanupAllHlsSessions(hlsGcInterval: NodeJS.Timeout): void {
  clearInterval(hlsGcInterval);
  for (const [key, session] of activeHlsStreamSessions.entries()) {
    try {
      if (session.process && !session.process.killed) {
        session.process.kill('SIGTERM');
      }
      if (fs.existsSync(session.sessionDir)) {
        fs.rmSync(session.sessionDir, { recursive: true, force: true });
      }
    } catch (err: unknown) {
      console.warn(`[FFmpeg HLS Shutdown] Cleanup failed for ${key}:`, getErrorMessage(err));
    }
    activeHlsStreamSessions.delete(key);
  }
}

export function playlistIsReady(candidate: HlsSessionRecord): boolean {
  if (!fs.existsSync(candidate.playlistPath)) return false;
  try {
    const content = fs.readFileSync(candidate.playlistPath, 'utf8');
    return content.includes('.ts') || content.includes('.m4s') || content.includes('#EXT-X-ENDLIST');
  } catch (err: unknown) {
    console.warn(`[FFmpeg HLS] Failed reading playlist "${candidate.playlistPath}":`, getErrorMessage(err));
  }
  return false;
}

export interface BuildHlsArgsOptions {
  resolvedPath: string;
  sessionDir: string;
  playlistPath: string;
  probeResult: StreamProbeResult;
  preset: string;
  hwaccel: string;
  codec: string;
  forceTranscode: boolean;
  audioTrack: number;
}

export function buildHlsFfmpegArgs(options: BuildHlsArgsOptions): string[] {
  const {
    resolvedPath,
    sessionDir,
    playlistPath,
    probeResult,
    preset,
    hwaccel,
    codec,
    forceTranscode,
    audioTrack,
  } = options;
  const isDarwin = os.platform() === 'darwin';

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
    const vCodecLower = (probeResult.video?.codec_name || '').toLowerCase();
    const isHevcVideo = vCodecLower === 'hevc' || vCodecLower === 'h265' || vCodecLower.includes('hevc');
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

  return args;
}
