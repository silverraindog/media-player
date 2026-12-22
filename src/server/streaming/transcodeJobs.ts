import fs from 'fs';
import { randomUUID } from 'crypto';
import { spawn } from 'child_process';
import { Transform } from 'stream';
import type { Request, Response } from 'express';
import { getErrorCode, getErrorMessage } from '../errorUtils';

export type TranscodeJob = {
  inputPath?: string;
  inputUrl?: string;
  cleanupInput?: boolean;
  timer?: NodeJS.Timeout;
};

const MAX_TRANSCODE_JOBS = 100;
export const transcodeJobs = new Map<string, TranscodeJob>();

export function evictTranscodeJob(token: string): void {
  const existing = transcodeJobs.get(token);
  if (!existing) return;
  if (existing.timer) clearTimeout(existing.timer);
  transcodeJobs.delete(token);
  // Only remove server-created temporary upload files, never user source media files
  if (existing.cleanupInput && existing.inputPath) {
    fs.promises.unlink(existing.inputPath).catch((err: unknown) => {
      if (getErrorCode(err) !== 'ENOENT') {
        console.warn(`[Transcode] Failed to unlink temp upload "${existing.inputPath}":`, getErrorMessage(err));
      }
    });
  }
}

export function saveTranscodeJob(job: TranscodeJob): string {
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

export function clearAllTranscodeJobs(): void {
  for (const token of Array.from(transcodeJobs.keys())) {
    evictTranscodeJob(token);
  }
}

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

export function buildFragmentedMp4TranscodeArgs(
  input: string,
  mediaType: 'audio' | 'video',
  useHardwareAccel: boolean
): string[] {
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
  return args;
}

export function streamFfmpegOutputToResponse(
  ffmpeg: ReturnType<typeof spawn>,
  req: Request,
  res: Response,
  contentType: string,
  getStderr: () => string,
  failureContext: string
): void {
  const bufferStream = new CircularBufferTransform();
  let streamStarted = false;
  let clientClosed = false;

  const killProc = () => {
    if (!ffmpeg.killed) {
      ffmpeg.kill('SIGTERM');
      const forceTimer = setTimeout(() => {
        try {
          if (!ffmpeg.killed) ffmpeg.kill('SIGKILL');
        } catch (err: unknown) {
          console.warn('[Transcode Stream] SIGKILL cleanup failed:', getErrorMessage(err));
        }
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

  ffmpeg.on('error', (error: unknown) => {
    res.off('drain', onDrain);
    if (!res.headersSent) {
      const message = getErrorCode(error) === 'ENOENT'
        ? 'FFmpeg is not installed or FFMPEG_PATH is not configured in system PATH.'
        : `Could not start FFmpeg: ${getErrorMessage(error)}`;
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
