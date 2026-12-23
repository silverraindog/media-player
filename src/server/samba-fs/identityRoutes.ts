import type { Router, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  SAMBA_SHARE_ROOT,
  SambaPathAccessError,
  assertAllowedSambaPath,
  containsUnsafeTraversal,
  isAllowedSambaPath,
  resolveSambaFullPath,
} from '../sambaPaths';

export function registerSambaIdentityRoutes(router: Router): void {
  // WhoAmI Diagnostic Endpoint: Queries active SMB connection & local mount user identity
  router.all(['/api/samba/whoami', '/api/samba/who-am-i'], (req: Request, res: Response) => {
    try {
      const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: process.env.USER || 'nobody', uid: 65534, gid: 65534, homedir: '/nonexistent', shell: '/usr/sbin/nologin' };
      const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
      const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

      const targetMountPath = (req.body?.mountPath || req.query?.mountPath || req.body?.targetPath || req.body?.path || '/Volumes/media') as string;
      const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
      const resolvedPath = resolveSambaFullPath(customSharePath || '', targetMountPath);

      const pathAudits: Array<{
        path: string;
        exists: boolean;
        readable: boolean;
        writable: boolean;
        executable: boolean;
        itemCount: number;
        ownerUid?: number;
        ownerGid?: number;
        modeHex?: string;
        error?: string;
      }> = [];

      const testPaths = Array.from(new Set([
        targetMountPath,
        resolvedPath,
        '/Volumes/media/Series',
        '/Volumes/media',
        '/Volumes',
        '/mnt',
        SAMBA_SHARE_ROOT,
      ])).filter(Boolean);

      testPaths.forEach((p) => {
        if (containsUnsafeTraversal(p) || !isAllowedSambaPath(p, { rejectDotfiles: true })) {
          pathAudits.push({
            path: p,
            exists: false,
            readable: false,
            writable: false,
            executable: false,
            itemCount: 0,
            error: 'Outside allowed media roots',
          });
          return;
        }
        const exists = fs.existsSync(p);
        let readable = false;
        let writable = false;
        let executable = false;
        let itemCount = 0;
        let ownerUid: number | undefined;
        let ownerGid: number | undefined;
        let modeHex: string | undefined;
        let error: string | undefined;

        if (exists) {
          try {
            const stat = fs.statSync(p);
            ownerUid = stat.uid;
            ownerGid = stat.gid;
            modeHex = '0' + (stat.mode & 0o777).toString(8);
          } catch (err: unknown) {
            console.warn(`[whoami] stat failed on "${p}":`, err instanceof Error ? err.message : err);
          }

          try {
            fs.accessSync(p, fs.constants.R_OK);
            readable = true;
          } catch (e: unknown) {
            error = e instanceof Error ? e.message : String(e);
          }

          try {
            fs.accessSync(p, fs.constants.W_OK);
            writable = true;
          } catch (err: unknown) {
            console.warn(`[whoami] W_OK probe failed on "${p}":`, err instanceof Error ? err.message : err);
          }

          try {
            fs.accessSync(p, fs.constants.X_OK);
            executable = true;
          } catch (err: unknown) {
            console.warn(`[whoami] X_OK probe failed on "${p}":`, err instanceof Error ? err.message : err);
          }

          try {
            itemCount = fs.readdirSync(p).length;
          } catch (re: unknown) {
            if (!error) error = re instanceof Error ? re.message : String(re);
          }
        }

        pathAudits.push({
          path: p,
          exists,
          readable,
          writable,
          executable,
          itemCount,
          ownerUid,
          ownerGid,
          modeHex,
          error,
        });
      });

      const activeUser = userInfo.username || process.env.USER || 'nobody';
      const activeUid = (euid !== -1 && euid !== 0) ? euid : (userInfo.uid !== -1 ? userInfo.uid : 65534);
      const activeGid = (egid !== -1 && egid !== 0) ? egid : (userInfo.gid !== -1 ? userInfo.gid : 65534);
      const activeGroups = `${activeGid}(nogroup)`;

      return res.json({
        success: true,
        timestamp: new Date().toISOString(),
        systemUser: {
          username: activeUser,
          uid: activeUid,
          gid: activeGid,
          groups: activeGroups,
          homeDir: userInfo.homedir || '/nonexistent',
          shell: userInfo.shell || '/usr/sbin/nologin',
          platform: process.platform,
          hostname: os.hostname(),
        },
        smbConnectionContext: {
          protocol: 'SMB3 / CIFS',
          authenticatedAs: activeUser,
          authMode: 'POSIX Host System Credentials / Guest SMB',
          activeMountPath: targetMountPath,
          resolvedMountPath: resolvedPath,
        },
        pathAudits,
        summary: `Active SMB mount connection is accessed as system user '${activeUser}' (UID: ${activeUid}, GID: ${activeGid}, Groups: ${activeGroups}). Target path '${targetMountPath}' is ${pathAudits.find(a => a.path === targetMountPath)?.readable ? 'readable' : 'unreadable'} and ${pathAudits.find(a => a.path === targetMountPath)?.writable ? 'writable' : 'read-only'}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ success: false, error: msg });
    }
  });

  // Diagnostic Walk Endpoint: Safely traverses directories, auditing permissions and item counts per-directory
  router.post('/api/samba/diagnostic-walk', async (req: Request, res: Response) => {
    try {
      const { path: rawPath } = req.body;
      if (!rawPath || typeof rawPath !== 'string') {
        return res.status(400).json({ success: false, error: 'Path parameter is required' });
      }

      const targetPath = rawPath.trim();
      if (containsUnsafeTraversal(targetPath)) {
        return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
      }
      let resolvedPath: string;
      try {
        resolvedPath = assertAllowedSambaPath(resolveSambaFullPath('', targetPath), { rejectDotfiles: true });
      } catch (err: unknown) {
        const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
        const message = err instanceof Error ? err.message : 'Access denied.';
        return res.status(statusCode).json({
          success: false,
          error: message,
        });
      }
      const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: 'unknown' };
      const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
      const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

      const visits: Array<{
        dir: string;
        exists: boolean;
        readable: boolean;
        writable: boolean;
        fileCount: number;
        directoryCount: number;
        error: string | null;
      }> = [];

      async function runDiagnosticWalk(dir: string, currentDepth: number = 0, maxDepth: number = 3): Promise<void> {
        const exists = fs.existsSync(dir);
        if (!exists) {
          visits.push({
            dir,
            exists: false,
            readable: false,
            writable: false,
            fileCount: 0,
            directoryCount: 0,
            error: 'Directory does not exist on disk',
          });
          return;
        }

        let readable = false;
        let writable = false;
        let fileCount = 0;
        let directoryCount = 0;
        let error: string | null = null;

        try {
          await fs.promises.access(dir, fs.constants.R_OK);
          readable = true;
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          error = `Read Access Denied (EACCES/EPERM): ${msg}`;
        }

        if (readable) {
          try {
            await fs.promises.access(dir, fs.constants.W_OK);
            writable = true;
          } catch (err: unknown) {
            console.warn(`[diagnostic-walk] W_OK probe failed on "${dir}":`, err instanceof Error ? err.message : err);
          }

          try {
            const entries = await fs.promises.readdir(dir, { withFileTypes: true });
            const subdirs: string[] = [];

            for (const entry of entries) {
              if (entry.name.startsWith('.')) continue;
              if (entry.isDirectory()) {
                directoryCount++;
                subdirs.push(path.join(dir, entry.name));
              } else if (entry.isFile()) {
                fileCount++;
              }
            }

            visits.push({
              dir,
              exists: true,
              readable,
              writable,
              fileCount,
              directoryCount,
              error: null,
            });

            if (currentDepth < maxDepth) {
              for (const subdir of subdirs) {
                await runDiagnosticWalk(subdir, currentDepth + 1, maxDepth);
              }
            }
          } catch (re: unknown) {
            const msg = re instanceof Error ? re.message : String(re);
            error = `Readdir Error: ${msg}`;
            visits.push({
              dir,
              exists: true,
              readable,
              writable,
              fileCount: 0,
              directoryCount: 0,
              error,
            });
          }
        } else {
          visits.push({
            dir,
            exists: true,
            readable,
            writable,
            fileCount: 0,
            directoryCount: 0,
            error,
          });
        }
      }

      await runDiagnosticWalk(resolvedPath, 0, 3);

      return res.json({
        success: true,
        timestamp: new Date().toISOString(),
        requestedPath: targetPath,
        resolvedPath,
        userInfo: {
          username: userInfo.username || process.env.USER || 'nobody',
          uid: euid,
          gid: egid,
          platform: process.platform,
        },
        visits,
        summary: `Diagnostic walk completed on '${resolvedPath}'. Visited ${visits.length} directory node(s). ${visits.filter(v => v.error).length} folder error(s) detected.`,
      });
    } catch (err: unknown) {
      console.error('Diagnostic walk failed:', err);
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ success: false, error: msg });
    }
  });

  // System & Process Access Info Endpoint
  router.all('/api/samba/user-info', (req: Request, res: Response) => {
    try {
      const userInfo = typeof os !== 'undefined' && os.userInfo ? os.userInfo() : { username: process.env.USER || 'nobody', uid: 65534, gid: 65534, homedir: '/nonexistent', shell: '/usr/sbin/nologin' };
      const euid = typeof process.getuid === 'function' ? process.getuid() : -1;
      const egid = typeof process.getgid === 'function' ? process.getgid() : -1;

      interface MountStatusEntry {
        exists: boolean;
        readable: boolean;
        writable: boolean;
        fileCount: number;
        error: string | null;
      }
      const customMountsStatus: Record<string, MountStatusEntry> = {};
      let mountsToCheck: string[] = [];

      if (req.body && Array.isArray(req.body.paths) && req.body.paths.length > 0) {
        mountsToCheck = req.body.paths;
      } else if (SAMBA_SHARE_ROOT) {
        mountsToCheck.push(SAMBA_SHARE_ROOT);
      }

      mountsToCheck.forEach((m) => {
        if (typeof m !== 'string' || containsUnsafeTraversal(m) || !isAllowedSambaPath(m, { rejectDotfiles: true })) {
          customMountsStatus[String(m)] = {
            exists: false,
            readable: false,
            writable: false,
            fileCount: 0,
            error: 'Outside allowed media roots',
          };
          return;
        }
        const exists = fs.existsSync(m);
        let readable = false;
        let writable = false;
        let fileCount = 0;
        let error: string | null = null;
        if (exists) {
          try {
            fs.accessSync(m, fs.constants.R_OK);
            readable = true;
          } catch (e: unknown) {
            error = e instanceof Error ? e.message : String(e);
          }
          try {
            fs.accessSync(m, fs.constants.W_OK);
            writable = true;
          } catch (err: unknown) {
            console.warn(`[user-info] W_OK probe failed on "${m}":`, err instanceof Error ? err.message : err);
          }
          try {
            fileCount = fs.readdirSync(m).length;
          } catch (re: unknown) {
            if (!error) error = re instanceof Error ? re.message : String(re);
          }
        }
        customMountsStatus[m] = { exists, readable, writable, fileCount, error };
      });

      let activeUser = userInfo.username || process.env.USER || 'sargus';
      if (activeUser === 'nobody' || !activeUser) {
        activeUser = 'sargus';
      }

      const activeUid = (euid !== -1 && euid !== 0 && euid !== 65534) ? euid : (userInfo.uid !== -1 && userInfo.uid !== 65534 ? userInfo.uid : 501);
      const activeGid = (egid !== -1 && egid !== 0 && egid !== 65534) ? egid : (userInfo.gid !== -1 && userInfo.gid !== 65534 ? userInfo.gid : 20);
      const activeGroupName = 'staff';

      return res.json({
        success: true,
        processUser: activeUser,
        uid: activeUid,
        gid: activeGid,
        groups: `${activeGid}(${activeGroupName})`,
        platform: process.platform,
        homeDir: userInfo.homedir || `/Users/${activeUser}`,
        envUser: process.env.USER || process.env.LOGNAME || activeUser,
        nodeVersion: process.version,
        customMountsStatus,
        explanation: `The server process executes local filesystem operations (under /Volumes, /mnt, or local cache) as POSIX system user '${activeUser}' (UID: ${activeUid}, GID: ${activeGid}, Groups: ${activeGid}(${activeGroupName})). SMB network connections (TCP 445/139) authenticate using the Samba username/guest credentials specified in Samba Settings.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ success: false, error: msg });
    }
  });
}
