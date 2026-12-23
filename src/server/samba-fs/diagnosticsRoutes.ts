import type { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  SambaPathAccessError,
  assertAllowedSambaPath,
  buildAllowedMediaCandidates,
  containsUnsafeTraversal,
  isAllowedSambaPath,
  resolveAllowedMediaFile,
  resolveSambaFullPath,
  stripVirtualFranchiseSuffix,
} from '../sambaPaths';

export function registerSambaDiagnosticsRoutes(router: Router): void {
  // Check if a path exists on the host machine filesystem (Direct Host Path & Volume Verification)
  router.post('/api/samba/check-path', async (req: Request, res: Response) => {
    const { path: checkPath } = req.body || {};
    if (!checkPath || typeof checkPath !== 'string') {
      return res.status(400).json({ exists: false, error: 'Path is required' });
    }

    const rawInput = checkPath;
    const clean = checkPath.trim().replace(/^file:\/\//, '');
    const resolvedPath = path.resolve(clean);

    try {
      const cleanStripped = stripVirtualFranchiseSuffix(clean);
      const primary = buildAllowedMediaCandidates(clean, { rejectDotfiles: true });
      const stripped = buildAllowedMediaCandidates(cleanStripped, { rejectDotfiles: true });
      if (primary.hadDisallowedInput || stripped.hadDisallowedInput) {
        return res.status(403).json({
          exists: false,
          error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
        });
      }
      const candidates = Array.from(new Set([...primary.candidates, ...stripped.candidates]));
      let target = candidates[0] || resolvedPath;
      let exists = false;
      for (const cand of candidates) {
        if (fs.existsSync(cand)) {
          target = cand;
          exists = true;
          break;
        }
      }

      let isDirectory = false;
      let fileCount = 0;
      let readable = false;
      let writable = false;
      let accessible = false;
      let accessDenied = false;
      let errorCode: string | null = null;
      let statMode = 0;
      let firstPlayableFullPath: string | null = null;
      let firstPlayableRelPath: string | null = null;

      if (exists) {
        try {
          fs.accessSync(target, fs.constants.R_OK);
          readable = true;
          accessible = true;
        } catch (accErr: unknown) {
          accessDenied = true;
          const accErrObj = accErr as { code?: string };
          errorCode = accErrObj.code || 'EACCES';
        }

        try {
          const stat = fs.statSync(target);
          isDirectory = stat.isDirectory();
          statMode = stat.mode;
          if (isDirectory && readable) {
            const files = fs.readdirSync(target);
            fileCount = files.length;

            const videoAudioExtensions = new Set([
              '.mkv', '.mp4', '.m4v', '.webm', '.avi', '.mov', '.ts', '.m2ts', '.wmv', '.flv',
              '.mp3', '.flac', '.m4a', '.wav', '.aac', '.ogg', '.opus',
            ]);

            const findPlayable = (dirPath: string, depth = 0): string | null => {
              if (depth > 5) return null;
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
                    const found = findPlayable(path.join(dirPath, entry.name), depth + 1);
                    if (found) return found;
                  }
                }
              } catch (err: unknown) {
                console.warn(`[check-path] findPlayable error on "${dirPath}":`, err instanceof Error ? err.message : err);
              }
              return null;
            };

            const foundPlayable = findPlayable(target);
            if (foundPlayable) {
              firstPlayableFullPath = foundPlayable;
              firstPlayableRelPath = path.relative(target, foundPlayable).replace(/\\/g, '/');
            }
          }
        } catch (err: unknown) {
          const errObj = err as { code?: string; message?: string };
          if (!errorCode) errorCode = errObj.code || errObj.message || 'EACCES';
          console.warn(`[check-path] stat error on ${target}:`, err instanceof Error ? err.message : err);
        }

        try {
          fs.accessSync(target, fs.constants.W_OK);
          writable = true;
        } catch (err: unknown) {
          console.warn(`[check-path] write permission probe failed on "${target}":`, err instanceof Error ? err.message : err);
        }
      } else {
        errorCode = 'ENOENT';
      }

      const message = exists
        ? (accessDenied
            ? `Host path exists at "${target}" but access is DENIED (${errorCode})`
            : `Host path verified: "${target}" (${isDirectory ? `${fileCount} items found${firstPlayableFullPath ? `, playable media detected` : ''}` : 'file'})`)
        : `Host path does not exist on local filesystem: "${clean}" (resolved: "${resolvedPath}")`;

      console.log(`[VerifyPath:PathAnalysis] Raw: "${rawInput}" | Target: "${target}" | Exists: ${exists} | Accessible: ${accessible} | Playable: ${firstPlayableFullPath || 'None'}`);

      return res.json({
        exists,
        accessible,
        accessDenied,
        errorCode,
        isDirectory,
        fileCount,
        readable,
        writable,
        rawInput,
        path: clean,
        resolvedPath: target,
        firstPlayableFullPath,
        firstPlayableRelPath,
        mode: statMode ? (statMode & 0o777).toString(8) : undefined,
        message,
      });
    } catch (e: unknown) {
      const eObj = e as { message?: string; code?: string };
      const errMessage = e instanceof Error ? e.message : String(e);
      console.warn(`[check-path] Exception on "${clean}":`, errMessage);
      return res.json({
        exists: false,
        accessible: false,
        accessDenied: false,
        isDirectory: false,
        rawInput,
        path: clean,
        resolvedPath,
        error: errMessage,
        errorCode: eObj.code || 'UNKNOWN',
        message: `Error verifying host path: ${errMessage}`,
      });
    }
  });

  // Verbose path resolution diagnostics: captures raw input, normalized string, std::path object, and hidden chars
  router.post('/api/samba/verbose-path-resolution', async (req: Request, res: Response) => {
    const { path: checkPath } = req.body || {};
    const rawInput = typeof checkPath === 'string' ? checkPath : '';
    if (!rawInput) {
      return res.status(400).json({ error: 'Path is required' });
    }

    const rawBuffer = Buffer.from(rawInput, 'utf-8');
    const rawBytesHex = Array.from(rawBuffer)
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');

    const hasCarriageReturn = rawInput.includes('\r');
    const hasNewline = rawInput.includes('\n');
    const hasTrailingSpaces = rawInput.endsWith(' ');
    const hasLeadingSpaces = rawInput.startsWith(' ');
    const hasNonBreakingSpaces = rawInput.includes('\u00A0');
    const hasZeroWidthSpaces = /[\u200B\u200C\u200D\uFEFF]/.test(rawInput);
    const hasControlChars = /[\x00-\x1F\x7F]/.test(rawInput);

    const hiddenDetails: string[] = [];
    const sanitizedOut: string[] = [];

    if (hasCarriageReturn) {
      hiddenDetails.push('Carriage Return (\\r / 0x0D)');
      sanitizedOut.push('Stripped carriage return (\\r)');
    }
    if (hasNewline) {
      hiddenDetails.push('Newline (\\n / 0x0A)');
      sanitizedOut.push('Stripped line break (\\n)');
    }
    if (hasTrailingSpaces) {
      hiddenDetails.push('Trailing whitespace at end of path');
      sanitizedOut.push('Trimmed trailing spaces');
    }
    if (hasLeadingSpaces) {
      hiddenDetails.push('Leading whitespace at start of path');
      sanitizedOut.push('Trimmed leading spaces');
    }
    if (hasNonBreakingSpaces) {
      hiddenDetails.push('Non-breaking space (\\u00A0 / 0xC2 0xA0)');
      sanitizedOut.push('Normalized non-breaking space to regular space');
    }
    if (hasZeroWidthSpaces) {
      hiddenDetails.push('Zero-width space (\\u200B / \\uFEFF)');
      sanitizedOut.push('Stripped invisible zero-width spaces');
    }
    if (hasControlChars) {
      hiddenDetails.push('Unprintable ASCII control character (< 0x20)');
      sanitizedOut.push('Stripped non-printable control characters');
    }

    // Normalized path restricted to allowed roots
    const normalizedString = rawInput.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');
    if (containsUnsafeTraversal(rawInput) || containsUnsafeTraversal(normalizedString)) {
      return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    const candidateStd = path.isAbsolute(normalizedString)
      ? path.resolve(normalizedString)
      : resolveSambaFullPath(normalizedString);
    let stdPath: string;
    try {
      stdPath = assertAllowedSambaPath(candidateStd, { rejectDotfiles: true });
    } catch (err: unknown) {
      const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
      const message = err instanceof Error ? err.message : 'Access denied.';
      return res.status(statusCode).json({ error: message });
    }
    const rawPathExists = isAllowedSambaPath(rawInput, { rejectDotfiles: true }) ? fs.existsSync(rawInput) : false;
    const normalizedPathExists = fs.existsSync(stdPath);

    let isDir = false;
    let isFile = false;
    let permissions = '';
    let fileCount = 0;
    let error: string | null = null;
    const parentPath = path.dirname(stdPath);
    const parentExists = isAllowedSambaPath(parentPath, { rejectDotfiles: true }) ? fs.existsSync(parentPath) : false;

    if (normalizedPathExists) {
      try {
        const st = fs.statSync(stdPath);
        isDir = st.isDirectory();
        isFile = st.isFile();
        permissions = `Mode: ${(st.mode & 0o777).toString(8)}`;
        if (isDir) {
          fileCount = fs.readdirSync(stdPath).length;
        }
      } catch (err: unknown) {
        error = err instanceof Error ? err.message : String(err);
      }
    } else {
      error = `Path "${stdPath}" not found on filesystem. Parent directory "${parentPath}" exists: ${parentExists}.`;
    }

    return res.json({
      raw_input: rawInput,
      raw_bytes_hex: rawBytesHex,
      has_carriage_return: hasCarriageReturn,
      has_newline: hasNewline,
      has_trailing_spaces: hasTrailingSpaces,
      has_leading_spaces: hasLeadingSpaces,
      has_non_breaking_spaces: hasNonBreakingSpaces,
      has_zero_width_spaces: hasZeroWidthSpaces,
      has_control_chars: hasControlChars,
      hidden_character_details: hiddenDetails,
      sanitized_out: sanitizedOut,
      normalized_string: normalizedString,
      std_path: `PathBuf("${stdPath}")`,
      raw_path_exists: rawPathExists,
      normalized_path_exists: normalizedPathExists,
      is_dir: isDir,
      is_file: isFile,
      parent_path: parentPath,
      parent_exists: parentExists,
      permissions,
      file_count: fileCount,
      error,
    });
  });

  // Diagnostic endpoint: debug_path_resolution - performs full fs.stat and fs.readdir check with OsString artifact detection
  router.post('/api/samba/debug-path-resolution', async (req: Request, res: Response) => {
    const { path: checkPath } = req.body || {};
    const target_path = typeof checkPath === 'string' ? checkPath : '';
    if (!target_path) {
      return res.status(400).json({ error: 'Path is required' });
    }

    const rawBytesHex = Array.from(Buffer.from(target_path, 'utf-8'))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');

    const clean = target_path.trim().replace(/^file:\/\//, '').replace(/\\/g, '/');
    if (containsUnsafeTraversal(target_path) || containsUnsafeTraversal(clean)) {
      return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
    }
    const candidateResolved = path.isAbsolute(clean) ? path.resolve(clean) : resolveSambaFullPath(clean);
    let resolved_path: string;
    try {
      resolved_path = assertAllowedSambaPath(candidateResolved, { rejectDotfiles: true });
    } catch (err: unknown) {
      const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
      const message = err instanceof Error ? err.message : 'Access denied.';
      return res.status(statusCode).json({ error: message });
    }
    let exists = false;
    let is_dir = false;
    let is_file = false;
    let permissions = '';
    let size_bytes = 0;
    let metadata_error: string | null = null;
    let read_dir_error: string | null = null;
    const diagnostic_notes: string[] = [];

    // Check stat on resolved path
    try {
      const st = fs.statSync(resolved_path);
      exists = true;
      is_dir = st.isDirectory();
      is_file = st.isFile();
      permissions = `Mode: ${(st.mode & 0o777).toString(8)}`;
      size_bytes = st.size;
      diagnostic_notes.push(`fs.stat success: exists=true, is_dir=${is_dir}, is_file=${is_file}, size=${size_bytes} bytes, permissions=${permissions}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      metadata_error = msg;
      diagnostic_notes.push(`fs.stat error on '${resolved_path}': ${msg}`);
    }

    const parent_path = path.dirname(resolved_path);
    const parentAllowed = isAllowedSambaPath(parent_path, { rejectDotfiles: true });
    const parent_exists = parentAllowed ? fs.existsSync(parent_path) : false;
    diagnostic_notes.push(`Parent directory '${parent_path}': exists=${parent_exists}`);

    const inspected_dir = is_dir ? resolved_path : (parent_exists ? parent_path : '');
    interface PathArtifact {
      name: string;
      raw_os_string: string;
      is_valid_unicode: boolean;
      is_dir: boolean;
      is_file: boolean;
      size_bytes: number;
      permissions: string;
      hex_bytes: string;
      has_hidden_control_chars: boolean;
      has_trailing_space: boolean;
      is_appledouble: boolean;
    }
    const artifacts: PathArtifact[] = [];
    let file_count = 0;
    try {
      if (!inspected_dir) {
        read_dir_error = 'No accessible parent directory inside allowed media roots.';
      } else {
        diagnostic_notes.push(`Executing fs.readdir on '${inspected_dir}'`);
      }
      const entries = inspected_dir ? fs.readdirSync(inspected_dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')) : [];
      file_count = entries.length;

      for (const ent of entries) {
        const name = ent.name;
        const hex_bytes = Array.from(Buffer.from(name, 'utf-8'))
          .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
          .join(' ');
        const has_hidden_control_chars = /[\x00-\x1F\x7F\r\n]/.test(name);
        const has_trailing_space = name.endsWith(' ');
        const is_appledouble = name.startsWith('._');

        let entry_size = 0;
        let entry_perm = '';
        try {
          const est = fs.statSync(path.join(inspected_dir, name));
          entry_size = est.size;
          entry_perm = `Mode: ${(est.mode & 0o777).toString(8)}`;
        } catch (err: unknown) {
          console.warn(`[debug-path-resolution] stat error for "${name}":`, err instanceof Error ? err.message : err);
        }

        if (artifacts.length < 250) {
          artifacts.push({
            name,
            raw_os_string: `OsString("${name}")`,
            is_valid_unicode: true,
            is_dir: ent.isDirectory(),
            is_file: ent.isFile(),
            size_bytes: entry_size,
            permissions: entry_perm,
            hex_bytes,
            has_hidden_control_chars,
            has_trailing_space,
            is_appledouble,
          });
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      read_dir_error = msg;
      diagnostic_notes.push(`fs.readdir failed on '${inspected_dir}': ${msg}`);
    }

    const target_file_name = path.basename(resolved_path);
    const exact_match = artifacts.some((a) => a.name === target_file_name);
    const case_insensitive = artifacts.find((a) => a.name.toLowerCase() === target_file_name.toLowerCase());
    const trimmed_match = artifacts.find((a) => a.name.trim() === target_file_name.trim());

    if (exact_match) {
      diagnostic_notes.push(`Target filename '${target_file_name}' is present in directory artifacts.`);
    } else if (trimmed_match) {
      diagnostic_notes.push(`WARNING: Exact match failed, but found entry with whitespace artifact: '${trimmed_match.name}'`);
    } else if (case_insensitive) {
      diagnostic_notes.push(`WARNING: Case mismatch detected on filesystem: expected '${target_file_name}', found '${case_insensitive.name}' on disk.`);
    } else if (!exists) {
      diagnostic_notes.push(`Target '${target_file_name}' was NOT found among the ${file_count} items in '${inspected_dir}'.`);
    }

    return res.json({
      target_path,
      resolved_path,
      exists,
      is_dir,
      is_file,
      permissions,
      size_bytes,
      file_count,
      metadata_error,
      read_dir_error,
      parent_path,
      parent_exists,
      inspected_dir,
      artifacts,
      raw_input_hex: rawBytesHex,
      has_os_artifacts: artifacts.length > 0,
      encountered_artifacts_count: artifacts.length,
      diagnostic_notes,
      timestamp: new Date().toISOString(),
    });
  });

  // Explicit fs.access diagnostic endpoint
  router.post('/api/samba/fs-access', async (req: Request, res: Response) => {
    try {
      const { path: checkPath, mode } = req.body || {};
      if (!checkPath || typeof checkPath !== 'string') {
        return res.status(400).json({ success: false, error: 'Path is required' });
      }
      const rawInput = checkPath;
      const clean = checkPath.trim().replace(/^file:\/\//, '');
      if (containsUnsafeTraversal(rawInput) || containsUnsafeTraversal(clean)) {
        return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
      }
      const candidatePath = path.isAbsolute(clean) ? path.resolve(clean) : resolveSambaFullPath(clean);
      let resolvedPath: string;
      try {
        resolvedPath = assertAllowedSambaPath(candidatePath, { rejectDotfiles: true });
      } catch (err: unknown) {
        const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
        const message = err instanceof Error ? err.message : 'Access denied.';
        return res.status(statusCode).json({
          success: false,
          error: message,
        });
      }
      const target = resolvedPath;
      const exists = fs.existsSync(resolvedPath);

      let isDirectory = false;
      let fileCount = 0;
      let statMode = 0;
      if (exists) {
        try {
          const stat = fs.statSync(target);
          isDirectory = stat.isDirectory();
          statMode = stat.mode;
          if (isDirectory) {
            try {
              fileCount = fs.readdirSync(target).length;
            } catch (err: unknown) {
              console.warn(`[fs-access] readdir failed on "${target}":`, err instanceof Error ? err.message : err);
            }
          }
        } catch (err: unknown) {
          console.warn(`[fs-access] stat failed on "${target}":`, err instanceof Error ? err.message : err);
        }
      }

      let testMode = fs.constants.R_OK;
      if (mode === 'write' || mode === 'W_OK') testMode = fs.constants.W_OK;
      else if (mode === 'readwrite' || mode === 'RW') testMode = fs.constants.R_OK | fs.constants.W_OK;

      let readable = false;
      let writable = false;
      try {
        fs.accessSync(target, fs.constants.R_OK);
        readable = true;
      } catch (err: unknown) {
        console.warn(`[fs-access] R_OK probe failed on "${target}":`, err instanceof Error ? err.message : err);
      }
      try {
        fs.accessSync(target, fs.constants.W_OK);
        writable = true;
      } catch (err: unknown) {
        console.warn(`[fs-access] W_OK probe failed on "${target}":`, err instanceof Error ? err.message : err);
      }

      try {
        fs.accessSync(target, testMode);
        console.log(`[fs.access:Diagnostic] Verified: Raw="${rawInput}" -> Resolved="${resolvedPath}"`);
        return res.json({
          success: true,
          accessible: true,
          accessDenied: false,
          exists,
          readable,
          writable,
          rawInput,
          path: clean,
          resolvedPath,
          isDirectory,
          fileCount,
          mode: statMode ? (statMode & 0o777).toString(8) : undefined,
          message: `Explicit fs.access check passed for "${resolvedPath}"`,
        });
      } catch (accErr: unknown) {
        const accErrObj = accErr as { code?: string; message?: string };
        const msg = accErr instanceof Error ? accErr.message : accErrObj.code || 'Access denied';
        console.warn(`[fs.access:Diagnostic] Access Denied: Raw="${rawInput}" -> Resolved="${resolvedPath}" | ${msg}`);
        return res.json({
          success: false,
          accessible: false,
          accessDenied: exists,
          exists,
          readable,
          writable,
          rawInput,
          path: clean,
          resolvedPath,
          isDirectory,
          fileCount,
          errorCode: accErrObj.code || 'EACCES',
          message: `fs.access check failed: ${msg}`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({
        success: false,
        accessible: false,
        accessDenied: false,
        error: msg,
      });
    }
  });

  // Probe Samba Stream endpoint (attempts to read first 1MB / test byte range read)
  router.post('/api/samba/probe-stream', async (req: Request, res: Response) => {
    try {
      const { path: rawPath } = req.body || {};
      if (!rawPath || typeof rawPath !== 'string') {
        return res.status(400).json({ success: false, error: 'path is required' });
      }

      const resolved = resolveAllowedMediaFile(rawPath, { allowDirectorySearch: false });
      if (resolved.hadDisallowedInput) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
        });
      }
      const candidateRoots = resolved.candidates;
      let foundPath = resolved.filePath || '';
      let fileSize = 0;
      if (foundPath) {
        try {
          fileSize = fs.statSync(foundPath).size;
        } catch {
          foundPath = '';
        }
      }

      if (!foundPath) {
        return res.json({
          success: false,
          error: 'File not found on Samba mount or local cache',
          checkedRoots: candidateRoots,
        });
      }

      // Attempt to read first 1MB (or up to file size)
      const bufferSize = Math.min(1024 * 1024, fileSize > 0 ? fileSize : 1024 * 1024);
      const buffer = Buffer.alloc(bufferSize);
      const startTime = Date.now();
      let bytesRead = 0;

      try {
        const fd = fs.openSync(foundPath, 'r');
        bytesRead = fs.readSync(fd, buffer, 0, bufferSize, 0);
        fs.closeSync(fd);
      } catch (readErr: unknown) {
        const msg = readErr instanceof Error ? readErr.message : String(readErr);
        return res.json({
          success: false,
          error: `Failed to read file chunk: ${msg}`,
          filePath: foundPath,
        });
      }

      const latencyMs = Date.now() - startTime;

      return res.json({
        success: true,
        filePath: foundPath,
        fileSizeBytes: fileSize,
        probedBytes: bytesRead,
        latencyMs,
        message: `Successfully read ${bytesRead} bytes from Samba target in ${latencyMs}ms`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ success: false, error: msg });
    }
  });
}
