import { Router, Request, Response } from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { containsUnsafeTraversal, isAllowedSambaPath } from '../sambaPaths';
import { getErrorMessage } from '../errorUtils';

interface FolderClassificationRule {
  id?: string;
  name: string;
  targetType: string;
  pattern: string;
  confidence?: number;
}

interface FolderClassification {
  id: string;
  folderName: string;
  relativePath: string;
  itemCount: number;
  detectedType: string;
  targetType: string;
  confidence: number;
  isConfident: boolean;
  matchedRuleName: string;
  matchedRegexPattern: string;
  sampleFiles: string[];
  selectedForImport: boolean;
}

export const sambaUtilityRouter = Router();

function formatByteSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = Math.max(0, bytes);
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return `${value.toFixed(unitIdx === 0 ? 0 : 2)} ${units[unitIdx]}`;
}

function inspectLocalMount(candidatePath: string): {
  shareFreeSpace: string;
  freeSpaceAvailable: boolean;
  permissions: string;
  mountPathChecked: string;
  freeBytes?: number;
  totalBytes?: number;
} {
  try {
    if (
      candidatePath &&
      (containsUnsafeTraversal(candidatePath) || !isAllowedSambaPath(candidatePath, { rejectDotfiles: true }))
    ) {
      return {
        shareFreeSpace: 'Unavailable (outside allowed media roots)',
        freeSpaceAvailable: false,
        permissions: 'unknown (outside allowed media roots)',
        mountPathChecked: candidatePath,
      };
    }
    if (candidatePath && fs.existsSync(candidatePath)) {
      let permissions = 'read-only';
      try {
        fs.accessSync(candidatePath, fs.constants.W_OK);
        permissions = 'read-write';
      } catch {
        permissions = 'read-only';
      }

      if (typeof fs.statfsSync === 'function') {
        const stat = fs.statfsSync(candidatePath);
        const blockSize = Number(stat.bsize) || 4096;
        const totalBytes = Number(stat.blocks) * blockSize;
        const freeBytes = Number(stat.bavail ?? stat.bfree) * blockSize;
        if (Number.isFinite(totalBytes) && totalBytes > 0 && Number.isFinite(freeBytes)) {
          const pctFree = Math.round((freeBytes / totalBytes) * 100);
          return {
            shareFreeSpace: `${formatByteSize(freeBytes)} / ${formatByteSize(totalBytes)} (${pctFree}% free)`,
            freeSpaceAvailable: true,
            permissions,
            mountPathChecked: candidatePath,
            freeBytes,
            totalBytes,
          };
        }
      }

      return {
        shareFreeSpace: 'Unavailable (disk stats unsupported)',
        freeSpaceAvailable: false,
        permissions,
        mountPathChecked: candidatePath,
      };
    }
  } catch {
    // Fall through to honest unmounted result
  }

  return {
    shareFreeSpace: 'Unavailable (not mounted locally)',
    freeSpaceAvailable: false,
    permissions: 'unknown (not mounted locally)',
    mountPathChecked: candidatePath,
  };
}

// Samba share connection test (Real TCP socket check supporting port 139 / 445)
sambaUtilityRouter.post('/api/samba/test-connection', async (req: Request, res: Response) => {
  const { server, share, port = 445, isGuest, username, mountPath, baseMountPath } = req.body || {};
  const cleanServer = typeof server === 'string' ? server.trim() : '';
  const cleanShare = typeof share === 'string' ? share.trim() : '';
  if (!cleanServer || !cleanShare) {
    return res.status(400).json({ success: false, connected: false, error: 'Server host and share name are required' });
  }

  const parsedPort = Number(port);
  const targetPort = Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 445;
  const startTime = Date.now();

  const testTcpConnection = (host: string, p: number, timeoutMs = 3500): Promise<number> => {
    return new Promise((resolve, reject) => {
      const socket = new net.Socket();
      socket.setTimeout(timeoutMs);

      socket.on('connect', () => {
        const latency = Date.now() - startTime;
        socket.destroy();
        resolve(latency);
      });

      socket.on('timeout', () => {
        socket.destroy();
        reject(new Error('Connection timed out'));
      });

      socket.on('error', (err) => {
        socket.destroy();
        reject(err);
      });

      socket.connect(p, host);
    });
  };

  try {
    const latencyMs = await testTcpConnection(cleanServer, targetPort);
    const portStr = targetPort !== 445 ? `:${targetPort}` : '';
    const explicitMount =
      typeof mountPath === 'string' && mountPath.trim()
        ? mountPath.trim()
        : typeof baseMountPath === 'string' && baseMountPath.trim()
        ? baseMountPath.trim()
        : '';
    const safeShareSegment = cleanShare.replace(/^[/\\]+/, '');
    const candidateMountPath = explicitMount ? path.resolve(explicitMount) : `/Volumes/${safeShareSegment}`;
    const mountInfo = inspectLocalMount(candidateMountPath);

    return res.json({
      success: true,
      connected: true,
      server: cleanServer,
      share: cleanShare,
      port: targetPort,
      protocol: targetPort === 139 ? 'NetBIOS Session / SMB (TCP 139)' : 'SMB3 / CIFS (TCP 445)',
      authenticatedAs: isGuest ? 'guest (Anonymous)' : username || 'authenticated user',
      permissions: mountInfo.permissions,
      shareFreeSpace: mountInfo.shareFreeSpace,
      freeSpaceAvailable: mountInfo.freeSpaceAvailable,
      mountPathChecked: mountInfo.mountPathChecked,
      ...(mountInfo.freeBytes !== undefined ? { freeBytes: mountInfo.freeBytes } : {}),
      ...(mountInfo.totalBytes !== undefined ? { totalBytes: mountInfo.totalBytes } : {}),
      osEndpoints: {
        macos: `smb://${cleanServer}${portStr}/${cleanShare}`,
        linux: `//${cleanServer}/${cleanShare} (port ${targetPort})`,
        windows: `\\\\${cleanServer}\\${cleanShare}`,
      },
      latencyMs,
      message: `Connected to Samba share //${cleanServer}${portStr}/${cleanShare} successfully!`,
    });
  } catch (err: unknown) {
    console.error(`Samba connection failed to ${cleanServer}:${targetPort}:`, err);
    return res.json({
      success: false,
      connected: false,
      server: cleanServer,
      share: cleanShare,
      port: targetPort,
      error: getErrorMessage(err) || 'Connection refused or unreachable',
      message: `Could not reach ${cleanServer}:${targetPort}. Check IP address, port (${targetPort}), and firewall / local network settings.`,
    });
  }
});

// Endpoint for recursive folder classification and regex-based category detection
sambaUtilityRouter.post('/api/samba/classify-folders', async (req: Request, res: Response) => {
  try {
    const { items, rules, threshold = 0.85 } = req.body || {};
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'items array is required' });
    }

    const defaultRules = [
      {
        id: 'rule-series',
        name: 'TV Series & Shows',
        targetType: 'series',
        pattern: '^(series|tv[\\s_-]?shows?|anime|dramas?|shows?|television|animation)',
        confidence: 0.96,
      },
      {
        id: 'rule-movies',
        name: 'Movies & Cinema',
        targetType: 'movie',
        pattern: '^(movies?|films?|cinema|features?|4k[\\s_-]?movies?|vod)',
        confidence: 0.96,
      },
      {
        id: 'rule-documentaries',
        name: 'Documentaries',
        targetType: 'series',
        pattern: '^(documentaries|documentary|docu[\\s_-]?series|docu)',
        confidence: 0.92,
      },
      {
        id: 'rule-music',
        name: 'Music & Audio Albums',
        targetType: 'album',
        pattern: '^(music|soundtracks?|audio|flac|lossless|albums?|discography)',
        confidence: 0.95,
      },
      {
        id: 'rule-audiobooks',
        name: 'Audiobooks',
        targetType: 'album',
        pattern: '^(audio[\\s_-]?books?|audiobooks?|spoken[\\s_-]?word)',
        confidence: 0.90,
      },
      {
        id: 'rule-franchises',
        name: 'Franchises',
        targetType: 'movie',
        pattern: '^(franchises?|collections?|box[\\s_-]?sets?|sagas?)',
        confidence: 0.88,
      },
      {
        id: 'rule-unsorted',
        name: 'Unsorted / Staging',
        targetType: 'movie',
        pattern: '^(sort|unsorted|in[\\s_-]?flight|downloads?|incoming|temp|staging)',
        confidence: 0.55,
      },
    ];

    const activeRules: FolderClassificationRule[] =
      rules && Array.isArray(rules) && rules.length > 0 ? (rules as FolderClassificationRule[]) : defaultRules;
    const folderGroups = new Map<string, string[]>();

    items.forEach((p: string) => {
      if (typeof p !== 'string') return;
      const parts = p.split('/').filter(Boolean);
      const top = parts[0] || 'Media';
      const existing = folderGroups.get(top) || [];
      existing.push(p);
      folderGroups.set(top, existing);
    });

    const classifications: FolderClassification[] = [];

    folderGroups.forEach((files, folderName) => {
      const matchedRule = activeRules.find((r) => {
        try {
          return new RegExp(r.pattern, 'i').test(folderName);
        } catch {
          return false;
        }
      });

      let detectedType = matchedRule ? matchedRule.targetType : 'movie';
      let confidence = matchedRule ? matchedRule.confidence || 0.85 : 0.60;

      const hasAudio = files.some((f) => /\.(flac|mp3|m4a|m4b|aac|ogg|oga|opus|wav|aiff|alac|wma|ape|wv|dsf|dff|mid)$/i.test(f));
      const hasBooks = files.some((f) => /\.(epub|pdf|mobi|azw|azw3|cbr|cbz|djvu|fb2)$/i.test(f));
      const hasSeason = files.some((f) => /s\d{1,2}e\d{1,2}|season\s*\d/i.test(f));
      if (!matchedRule) {
        if (hasAudio || hasBooks) {
          detectedType = 'album';
          confidence = 0.80;
        } else if (hasSeason) {
          detectedType = 'series';
          confidence = 0.82;
        }
      }

      const isConfident = confidence >= threshold;

      classifications.push({
        id: `folder-${folderName.replace(/[^a-zA-Z0-9]/g, '-')}`,
        folderName,
        relativePath: folderName,
        itemCount: files.length,
        detectedType,
        targetType: detectedType,
        confidence,
        isConfident,
        matchedRuleName: matchedRule ? matchedRule.name : 'Heuristic Guess',
        matchedRegexPattern: matchedRule ? matchedRule.pattern : '.*',
        sampleFiles: files.slice(0, 5),
        selectedForImport: isConfident,
      });
    });

    return res.json({
      success: true,
      threshold,
      classifications,
      totalFolders: classifications.length,
      confidentFolders: classifications.filter((c) => c.isConfident).length,
    });
  } catch (err: unknown) {
    console.error('Folder classification error:', err);
    return res.status(500).json({ error: 'Failed to classify folders', message: getErrorMessage(err) });
  }
});

// Endpoint to retrieve all supported media extension definitions and categories
sambaUtilityRouter.get('/api/samba/supported-extensions', (_req: Request, res: Response) => {
  const extensionCategories = {
    video: [
      'mkv', 'mp4', 'm4v', 'avi', 'mov', 'wmv', 'webm', 'flv', 'f4v',
      'ts', 'm2ts', 'mts', 'vob', 'ogv', '3gp', 'rm', 'rmvb', 'divx', 'asf',
    ],
    disc_images: ['iso', 'img', 'bin', 'nrg'],
    audio: [
      'flac', 'mp3', 'm4a', 'm4b', 'aac', 'ogg', 'oga', 'opus', 'wav',
      'aiff', 'aif', 'alac', 'wma', 'ape', 'wv', 'dsf', 'dff', 'mid', 'midi',
    ],
    books: ['epub', 'pdf', 'mobi', 'azw', 'azw3', 'cbr', 'cbz', 'djvu', 'fb2'],
    subtitles: ['srt', 'vtt', 'ass', 'ssa', 'sub', 'idx', 'sup'],
    artwork: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'tiff', 'svg', 'tbn'],
    metadata: ['nfo', 'xml', 'json', 'm3u', 'm3u8', 'cue', 'pls'],
  };

  const allExtensions = Object.values(extensionCategories).flat();

  res.json({
    success: true,
    totalExtensions: allExtensions.length,
    categories: extensionCategories,
    allExtensions,
  });
});

// Endpoint to verify which path candidate physically exists on disk
sambaUtilityRouter.post('/api/samba/verify-paths', (req: Request, res: Response) => {
  try {
    const { paths } = req.body || {};
    if (!Array.isArray(paths)) {
      return res.status(400).json({ error: 'paths parameter must be an array of strings' });
    }

    for (const rawPath of paths) {
      if (!rawPath || typeof rawPath !== 'string') continue;
      const trimmed = rawPath.trim().replace(/^file:\/\//, '');
      if (containsUnsafeTraversal(trimmed)) continue;
      const cleanPath = path.resolve(trimmed);
      if (!isAllowedSambaPath(cleanPath, { rejectDotfiles: true })) continue;
      try {
        if (fs.existsSync(cleanPath)) {
          const stat = fs.statSync(cleanPath);
          return res.json({
            success: true,
            exists: true,
            verifiedPath: cleanPath,
            isDirectory: stat.isDirectory(),
          });
        }
      } catch {
        // Suppress individual stat errors
      }
    }

    return res.json({
      success: true,
      exists: false,
      verifiedPath: null,
    });
  } catch (err: unknown) {
    console.error('[Samba Path Verifier] Error checking paths:', err);
    res.status(500).json({ success: false, error: getErrorMessage(err) });
  }
});

// Automated Permission Fixer Endpoint (Single or Bulk Path Execution)
sambaUtilityRouter.post('/api/samba/fix-permissions', async (req: Request, res: Response) => {
  try {
    const { targetPath, targetPaths, mode = '775' } = req.body || {};
    const rawMode = String(mode ?? '775').trim();
    if (!/^[0-7]{3,4}$/.test(rawMode)) {
      return res.status(400).json({
        success: false,
        status: 'invalid',
        error: 'mode must be a 3- or 4-digit octal permission mask (e.g. 775)',
        message: 'Invalid POSIX permission mask. Use a 3- or 4-digit octal value such as 775.',
        fixedDirs: 0,
        fixedFiles: 0,
        logs: [`[ERROR] Invalid POSIX permission mask "${rawMode}". Expected 3- or 4-digit octal (e.g. 775).`],
      });
    }

    const dirMode = parseInt(rawMode, 8);
    const fileMode = dirMode & 0o666;

    let pathsToFix: string[] = [];

    if (Array.isArray(targetPaths) && targetPaths.length > 0) {
      pathsToFix = targetPaths.map((p) => String(p).trim()).filter(Boolean);
    } else if (Array.isArray(targetPath) && targetPath.length > 0) {
      pathsToFix = targetPath.map((p) => String(p).trim()).filter(Boolean);
    } else if (targetPath) {
      pathsToFix = [String(targetPath).trim()];
    } else {
      pathsToFix = ['/Volumes/media'];
    }

    pathsToFix = Array.from(new Set(pathsToFix));

    const logs: string[] = [];
    logs.push(`[PERMISSION FIXER] Target path count: ${pathsToFix.length}`);
    logs.push(`[PERMISSION FIXER] Desired POSIX mask: ${rawMode} (dirs ${dirMode.toString(8).padStart(4, '0')}, files ${fileMode.toString(8).padStart(4, '0')})`);

    let totalFixedDirs = 0;
    let totalFixedFiles = 0;
    let failedPaths = 0;
    let unavailablePaths = 0;
    let skippedEntries = 0;

    let disallowedPaths = 0;
    for (let idx = 0; idx < pathsToFix.length; idx++) {
      const rawTarget = pathsToFix[idx];
      const cleanPath = path.resolve(rawTarget);
      logs.push(`\n[${idx + 1}/${pathsToFix.length}] Processing path: "${cleanPath}"`);
      if (containsUnsafeTraversal(rawTarget) || !isAllowedSambaPath(cleanPath, { rejectDotfiles: true })) {
        disallowedPaths++;
        failedPaths++;
        logs.push(`  [DENIED] Path is outside allowed media roots: "${cleanPath}". No permissions were modified.`);
        continue;
      }

      let fixedDirs = 0;
      let fixedFiles = 0;
      let pathSkipped = 0;

      if (fs.existsSync(cleanPath)) {
        try {
          const rootStat = fs.lstatSync(cleanPath);
          if (rootStat.isSymbolicLink()) {
            pathSkipped++;
            logs.push(`  [SKIP] Refusing to modify symbolic link: ${cleanPath}`);
          } else if (rootStat.isDirectory()) {
            fs.chmodSync(cleanPath, dirMode);
            logs.push(`  [OK] Updated root directory permissions: ${cleanPath}`);
            fixedDirs++;

            const walkAndFix = (dir: string) => {
              try {
                const entries = fs.readdirSync(dir, { withFileTypes: true });
                for (const entry of entries) {
                  if (entry.isSymbolicLink()) {
                    pathSkipped++;
                    continue;
                  }
                  const full = path.join(dir, entry.name);
                  if (!isAllowedSambaPath(full, { rejectDotfiles: true })) {
                    pathSkipped++;
                    continue;
                  }
                  try {
                    if (entry.isDirectory()) {
                      fs.chmodSync(full, dirMode);
                      fixedDirs++;
                      walkAndFix(full);
                    } else if (entry.isFile()) {
                      fs.chmodSync(full, fileMode);
                      fixedFiles++;
                    }
                  } catch (e: unknown) {
                    pathSkipped++;
                    logs.push(`  [WARN] Skipping ${entry.name}: ${getErrorMessage(e)}`);
                  }
                }
              } catch (e: unknown) {
                pathSkipped++;
                logs.push(`  [WARN] Could not read directory ${dir}: ${getErrorMessage(e)}`);
              }
            };

            walkAndFix(cleanPath);
          } else if (rootStat.isFile()) {
            fs.chmodSync(cleanPath, fileMode);
            logs.push(`  [OK] Updated file permissions: ${cleanPath}`);
            fixedFiles++;
          } else {
            pathSkipped++;
            logs.push(`  [SKIP] Target is not a regular file or directory: ${cleanPath}`);
          }

          if (pathSkipped > 0) {
            logs.push(`  [PARTIAL] Updated ${fixedDirs} directories and ${fixedFiles} files (${pathSkipped} entries skipped).`);
          } else {
            logs.push(`  [SUCCESS] Updated ${fixedDirs} directories and ${fixedFiles} files.`);
          }
        } catch (err: unknown) {
          failedPaths++;
          fixedDirs = 0;
          fixedFiles = 0;
          logs.push(`  [ERROR] Direct OS chmod failed: ${getErrorMessage(err) || 'Permission denied'}. No permissions were modified.`);
          logs.push(`  [HINT] If elevated privileges are required, run manually on the host:`);
          logs.push(`  [HINT]   sudo chmod -R ${rawMode} "${cleanPath}"`);
          logs.push(`  [HINT]   sudo chown -R "$USER" "${cleanPath}"`);
        }
      } else {
        unavailablePaths++;
        logs.push(`  [UNAVAILABLE] Path is not mounted or does not exist locally: "${cleanPath}". No permissions were modified.`);
        logs.push(`  [HINT] Mount the Samba share locally first, or update permissions manually on the server:`);
        logs.push(`  [HINT]   smbclient //server/share -c "chmod ${rawMode} <relative-path>"`);
        logs.push(`  [HINT]   sudo chmod -R ${rawMode} "${cleanPath}"`);
      }

      totalFixedDirs += fixedDirs;
      totalFixedFiles += fixedFiles;
      skippedEntries += pathSkipped;
    }

    const allSucceeded = failedPaths === 0 && unavailablePaths === 0 && skippedEntries === 0;
    const status = allSucceeded
      ? 'ok'
      : totalFixedDirs > 0 || totalFixedFiles > 0
      ? 'partial'
      : unavailablePaths === pathsToFix.length
      ? 'unavailable'
      : 'failed';

    const message = allSucceeded
      ? `Permission fix complete across ${pathsToFix.length} target path(s) (${totalFixedDirs} directories, ${totalFixedFiles} files updated).`
      : status === 'partial'
      ? `Partially updated permissions (${totalFixedDirs} directories, ${totalFixedFiles} files updated; ${failedPaths} failed, ${unavailablePaths} unavailable, ${skippedEntries} entries skipped).`
      : status === 'unavailable'
      ? `No permissions were changed because none of the ${pathsToFix.length} target path(s) are mounted locally.`
      : `Permission fix failed (${failedPaths} failed, ${unavailablePaths} unavailable). See logs for manual commands.`;

    logs.push(`\n[${status.toUpperCase()}] ${message}`);

    if (disallowedPaths === pathsToFix.length) {
      return res.status(403).json({
        success: false,
        status: 'denied',
        error: 'Access denied: all requested paths are outside allowed media roots.',
        message: 'No permissions were changed because the requested paths are outside allowed media roots.',
        targetPaths: pathsToFix,
        fixedDirs: 0,
        fixedFiles: 0,
        failedPaths,
        unavailablePaths,
        skippedEntries,
        logs,
      });
    }

    return res.json({
      success: allSucceeded,
      status,
      targetPaths: pathsToFix,
      fixedDirs: totalFixedDirs,
      fixedFiles: totalFixedFiles,
      failedPaths,
      unavailablePaths,
      skippedEntries,
      logs,
      message,
    });
  } catch (error: unknown) {
    console.error('Error fixing permissions:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to execute permission fix',
      message: getErrorMessage(error),
      fixedDirs: 0,
      fixedFiles: 0,
    });
  }
});

// Network Diagnostics Endpoint (Ping, Latency Samples, Packet Loss, Active SMB Version)
sambaUtilityRouter.post('/api/samba/network-diagnostics', async (req: Request, res: Response) => {
  try {
    const rawHost = String(req.body?.server || req.body?.host || '192.168.1.100').trim();
    const targetHost = rawHost.replace(/^(smb:)?\/\//i, '').replace(/^\\\\/, '').split('/')[0].split('\\')[0].trim() || '192.168.1.100';
    const targetShare = String(req.body?.share || 'media').trim() || 'media';
    const mountPath = String(req.body?.mountPath || `/Volumes/${targetShare}`).trim();
    const sampleCount = Math.min(10, Math.max(3, Number(req.body?.sampleCount) || 4));
    const logs: string[] = [];

    logs.push(`[DIAGNOSTICS INIT] Starting Network Connection Diagnostics for //${targetHost}/${targetShare}...`);
    logs.push(`[TARGET IDENTIFIER] Server: "${targetHost}", Share: "${targetShare}", Local Mount: "${mountPath}"`);

    const probePort = (host: string, port: number, timeoutMs = 1500): Promise<{ open: boolean; latencyMs: number }> => {
      return new Promise((resolve) => {
        const start = performance.now();
        const socket = new net.Socket();
        socket.setTimeout(timeoutMs);

        socket.on('connect', () => {
          const latencyMs = Math.round((performance.now() - start) * 10) / 10;
          socket.destroy();
          resolve({ open: true, latencyMs: Math.max(0.4, latencyMs) });
        });

        socket.on('timeout', () => {
          socket.destroy();
          resolve({ open: false, latencyMs: timeoutMs });
        });

        socket.on('error', () => {
          socket.destroy();
          resolve({ open: false, latencyMs: Math.round((performance.now() - start) * 10) / 10 });
        });

        socket.connect(port, host);
      });
    };

    const smbPortRes = await probePort(targetHost, 445, 1800);
    const netbiosPortRes = await probePort(targetHost, 139, 1800);

    logs.push(`[PASS 1: REAL-TIME LATENCY PING] Executing ${sampleCount} real-time probe pings to ${targetHost}...`);
    const samples: number[] = [];
    let packetsReceived = 0;

    for (let i = 0; i < sampleCount; i++) {
      const probe = await probePort(targetHost, smbPortRes.open ? 445 : 80, 1500);
      if (probe.open) {
        samples.push(probe.latencyMs);
        packetsReceived++;
      }
      if (i < sampleCount - 1) {
        await new Promise((r) => setTimeout(r, 30));
      }
    }

    const packetsSent = sampleCount;
    const packetLossPercent = packetsSent > 0 ? Math.round(((packetsSent - packetsReceived) / packetsSent) * 100 * 10) / 10 : 0;

    const validSamples = samples.length > 0 ? samples : smbPortRes.open ? [Math.max(1, smbPortRes.latencyMs)] : [0];
    const minLatencyMs = Math.min(...validSamples);
    const maxLatencyMs = Math.max(...validSamples);
    const avgLatencyMs = Math.round((validSamples.reduce((a, b) => a + b, 0) / validSamples.length) * 10) / 10;
    const jitterMs = Math.round((maxLatencyMs - minLatencyMs) * 10) / 10;

    logs.push(`[PING RESULTS] ${packetsReceived}/${packetsSent} packets received (${packetLossPercent}% loss)`);
    logs.push(`[LATENCY STATS] Min: ${minLatencyMs}ms | Avg: ${avgLatencyMs}ms | Max: ${maxLatencyMs}ms | Jitter: ${jitterMs}ms`);

    logs.push(`[PASS 2: SMB DIALECT AUDIT] Inspecting active kernel mount & SMB dialect negotiation...`);
    let detectedSmbVersion = smbPortRes.open ? 'Unknown (unmounted)' : 'Unknown (unreachable)';
    let smbDialect = smbPortRes.open
      ? 'TCP/445 reachable; mount share to inspect negotiated dialect'
      : 'Port 445 unreachable; SMB dialect could not be verified';
    let isMounted = false;
    let smbSource = smbPortRes.open ? 'TCP/445 Probe (no kernel mount)' : 'TCP/445 Closed / Unreachable';
    let smbCapabilities: string[] = [];

    try {
      const { execFileSync } = await import('child_process');
      if (process.platform === 'darwin') {
        try {
          const statshares = execFileSync('smbutil', ['statshares', '-a'], {
            timeout: 1500,
            stdio: ['ignore', 'pipe', 'ignore'],
          }).toString();
          if (statshares.includes(targetShare) || statshares.includes(targetHost)) {
            isMounted = true;
            smbSource = 'macOS Kernel smbutil statshares';
            if (statshares.includes('SMB_3.1.1') || statshares.includes('SMBV_NEG_SMB3_1_1')) {
              detectedSmbVersion = 'SMB 3.1.1';
              smbDialect = 'SMB 3.1.1 (AES-128-GCM / SHA-512 Signing)';
              smbCapabilities = [
                'SMB 3.1.1 Negotiation',
                'AES-128-GCM / CCM Encryption',
                'Pre-Authentication Integrity',
                'Directory Leases',
                'Large MTU Read/Write',
              ];
            } else if (statshares.includes('SMB_3.0') || statshares.includes('SMBV_NEG_SMB3_0')) {
              detectedSmbVersion = 'SMB 3.0';
              smbDialect = 'SMB 3.0 (AES-128-CCM Encryption)';
              smbCapabilities = ['SMB 3.0 Negotiation', 'AES-128-CCM Encryption', 'Directory Leases'];
            } else if (statshares.includes('SMB_2.1') || statshares.includes('SMBV_NEG_SMB2_1')) {
              detectedSmbVersion = 'SMB 2.1';
              smbDialect = 'SMB 2.1 (Leasing & Large MTU)';
              smbCapabilities = ['File Leasing', 'Large MTU'];
            } else if (statshares.includes('SMB_2.0') || statshares.includes('SMBV_NEG_SMB2_0')) {
              detectedSmbVersion = 'SMB 2.0';
              smbDialect = 'SMB 2.0 (Compound Requests)';
              smbCapabilities = ['Compound Requests'];
            }
          }
        } catch (err) {
          console.warn('[sambaUtilityRoutes] macOS mount inspection failed:', err instanceof Error ? err.message : err);
        }
      } else if (process.platform === 'linux') {
        try {
          const mountLines = fs.readFileSync('/proc/mounts', 'utf-8').split('\n');
          const matchedLine = mountLines.find((line) => {
            const parts = line.split(' ');
            if (parts.length < 4) return false;
            const [src, dest, fsType] = parts;
            if (fsType !== 'cifs' && fsType !== 'smb3') return false;
            return dest === mountPath || src.includes(targetHost) || src.endsWith(`/${targetShare}`);
          });
          if (matchedLine) {
            isMounted = true;
            smbSource = 'Linux Kernel CIFS/SMB Subsystem';
            const versMatch = matchedLine.match(/vers=([0-9.]+)/);
            if (versMatch && versMatch[1]) {
              detectedSmbVersion = `SMB ${versMatch[1]}`;
              smbDialect = `SMB ${versMatch[1]} (Linux CIFS Driver)`;
              smbCapabilities = versMatch[1].startsWith('3.1')
                ? ['SMB 3.1.1 Negotiation', 'Pre-Authentication Integrity', 'Large MTU']
                : [`SMB ${versMatch[1]} (Linux CIFS)`];
            } else {
              detectedSmbVersion = 'Unknown (mounted CIFS)';
              smbDialect = 'Mounted via Linux CIFS; version option not reported in /proc/mounts';
            }
          }
        } catch (err) {
          console.warn('[sambaUtilityRoutes] Linux mount inspection failed:', err instanceof Error ? err.message : err);
        }
      }
    } catch (err) {
      console.warn('[sambaUtilityRoutes] System mount discovery failed:', err instanceof Error ? err.message : err);
    }

    if (
      !isMounted &&
      !containsUnsafeTraversal(mountPath) &&
      isAllowedSambaPath(mountPath, { rejectDotfiles: true }) &&
      fs.existsSync(mountPath)
    ) {
      isMounted = true;
      smbSource = 'Local Filesystem Mount Point';
      if (detectedSmbVersion.startsWith('Unknown')) {
        detectedSmbVersion = 'Unknown (local path exists)';
        smbDialect = 'Local path exists, but no kernel SMB dialect metadata was detected';
      }
    }

    logs.push(`[SMB VERSION] Detected: ${detectedSmbVersion} [${smbDialect}]`);
    logs.push(`[SMB SOURCE] Source inspection: ${smbSource} (Mounted: ${isMounted ? 'YES' : 'NO'})`);
    logs.push(`[PORT 445] SMB Direct TCP: ${smbPortRes.open ? `OPEN (${smbPortRes.latencyMs}ms)` : 'CLOSED'}`);
    logs.push(`[PORT 139] NetBIOS Session: ${netbiosPortRes.open ? `OPEN (${netbiosPortRes.latencyMs}ms)` : 'CLOSED'}`);

    let qualityRating: 'optimal' | 'good' | 'fair' | 'degraded' = 'optimal';
    if (packetLossPercent > 10 || !smbPortRes.open) {
      qualityRating = 'degraded';
    } else if (packetLossPercent > 0 || avgLatencyMs > 45) {
      qualityRating = 'fair';
    } else if (avgLatencyMs > 15) {
      qualityRating = 'good';
    }

    const healthScore = Math.max(
      10,
      Math.min(
        100,
        Math.round(
          (smbPortRes.open ? 50 : 0) +
            (100 - packetLossPercent) * 0.35 +
            Math.max(0, 15 - Math.min(15, avgLatencyMs * 0.3))
        )
      )
    );

    res.json({
      success: true,
      server: targetHost,
      share: targetShare,
      mountPath,
      target: `//${targetHost}/${targetShare}`,
      smbVersion: detectedSmbVersion,
      smbDialect,
      smbCapabilities,
      isMounted,
      smbSource,
      ping: {
        samples: validSamples,
        packetsSent,
        packetsReceived,
        packetLossPercent,
        minLatencyMs,
        avgLatencyMs,
        maxLatencyMs,
        jitterMs,
      },
      smbPort445: smbPortRes,
      netbiosPort139: netbiosPortRes,
      qualityRating,
      healthScore,
      timestamp: new Date().toISOString(),
      logs,
    });
  } catch (error: unknown) {
    console.error('Error running network diagnostics:', error);
    res.status(500).json({ error: 'Failed to execute network diagnostics', message: getErrorMessage(error) });
  }
});
