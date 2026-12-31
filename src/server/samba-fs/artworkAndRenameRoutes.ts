import type { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { renameVaultMediaFile } from '../database';
import {
  SambaPathAccessError,
  assertAllowedSambaPath,
  buildAllowedMediaCandidates,
  containsUnsafeTraversal,
  getImageBufferFromUrl,
  resolveSambaFullPath,
  sanitizeSambaPath,
  sanitizeSambaSegment,
} from '../sambaPaths';

export function registerSambaArtworkAndRenameRoutes(router: Router): void {
  // Persist poster.jpg, fanart.jpg, and .nfo directly to Samba filesystem with path sanitization and verification
  router.post('/api/samba/write-artwork', async (req: Request, res: Response) => {
    try {
      const { folderPath, posterUrl, fanartUrl, mediaTitle, type = 'movie', nfoContent } = req.body || {};
      if (!folderPath && !mediaTitle) {
        return res.status(400).json({ error: 'folderPath or mediaTitle is required' });
      }

      if (containsUnsafeTraversal(String(folderPath || '')) || containsUnsafeTraversal(String(mediaTitle || ''))) {
        return res.status(403).json({ error: 'Access denied: unsafe path traversal is not allowed.' });
      }
      const defaultRoot = type === 'movie' ? 'Movies' : type === 'series' ? 'TV Shows' : 'Music';
      const fallbackPath = `${defaultRoot}/${mediaTitle || 'Unknown'}`;
      const sanitizedRelPath = sanitizeSambaPath(folderPath || fallbackPath);
      const resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });

      // Ensure target folder exists on the Samba filesystem
      if (!fs.existsSync(resolvedDir)) {
        fs.mkdirSync(resolvedDir, { recursive: true });
      }

      const filesWritten: string[] = [];
      const details: Record<string, boolean> = {};

      const posterFilename = type === 'album' ? 'folder.jpg' : 'poster.jpg';
      const fanartFilename = 'fanart.jpg';
      const nfoFilename = type === 'movie' ? 'movie.nfo' : type === 'series' ? 'tvshow.nfo' : 'album.nfo';

      // 1. Write poster/cover image (poster.jpg or folder.jpg)
      const effectivePoster = posterUrl || fanartUrl;
      if (effectivePoster) {
        const posterBuffer = await getImageBufferFromUrl(effectivePoster);
        if (posterBuffer) {
          const posterFullPath = path.join(resolvedDir, posterFilename);
          fs.writeFileSync(posterFullPath, posterBuffer);
          filesWritten.push(posterFilename);
          details[posterFilename] = true;
          console.log(`[Samba Write] Successfully saved ${posterFilename} at ${posterFullPath}`);
        }
      }

      // 2. Write fanart/backdrop image (fanart.jpg)
      const effectiveFanart = fanartUrl || posterUrl;
      if (effectiveFanart) {
        const fanartBuffer = await getImageBufferFromUrl(effectiveFanart);
        if (fanartBuffer) {
          const fanartFullPath = path.join(resolvedDir, fanartFilename);
          fs.writeFileSync(fanartFullPath, fanartBuffer);
          filesWritten.push(fanartFilename);
          details[fanartFilename] = true;
          console.log(`[Samba Write] Successfully saved ${fanartFilename} at ${fanartFullPath}`);
        }
      }

      // 3. Write .nfo metadata file if provided
      if (nfoContent) {
        const nfoFullPath = path.join(resolvedDir, nfoFilename);
        fs.writeFileSync(nfoFullPath, nfoContent, 'utf-8');
        filesWritten.push(nfoFilename);
        details[nfoFilename] = true;
        console.log(`[Samba Write] Successfully saved ${nfoFilename} at ${nfoFullPath}`);
      }

      // Explicit disk verification check
      const posterExists = fs.existsSync(path.join(resolvedDir, posterFilename));
      const fanartExists = fs.existsSync(path.join(resolvedDir, fanartFilename));
      const verified = posterExists || fanartExists;

      return res.json({
        success: true,
        folderPath: sanitizedRelPath,
        resolvedPath: resolvedDir,
        filesWritten,
        verified,
        details: {
          ...details,
          [posterFilename]: posterExists,
          [fanartFilename]: fanartExists,
        },
        message: verified
          ? `Successfully saved and verified artwork in ${sanitizedRelPath}`
          : 'Files attempted, verification incomplete',
      });
    } catch (err: unknown) {
      if (err instanceof SambaPathAccessError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error('Failed writing artwork to Samba:', err);
      return res.status(500).json({ error: 'Failed to write artwork to Samba share', details: err instanceof Error ? err.message : undefined });
    }
  });

  // Verify whether artwork files exist on disk for a given Samba folder
  router.all(['/api/samba/verify-file'], async (req: Request, res: Response) => {
    try {
      const folderPath = (req.query.folderPath as string) || (req.body && req.body.folderPath);
      const filenamesParam = req.query.filenames || (req.body && req.body.filenames);

      if (!folderPath) {
        return res.status(400).json({ error: 'folderPath parameter is required' });
      }

      if (typeof folderPath !== 'string' || containsUnsafeTraversal(folderPath)) {
        return res.status(403).json({ error: 'Access denied: unsafe folderPath.' });
      }
      const sanitizedRelPath = sanitizeSambaPath(folderPath);
      let resolvedDir: string;
      try {
        resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });
      } catch (err: unknown) {
        return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({ error: err instanceof Error ? err.message : 'Access denied.' });
      }

      const folderExists = fs.existsSync(resolvedDir);
      const targetFiles: string[] = Array.isArray(filenamesParam)
        ? filenamesParam
        : typeof filenamesParam === 'string'
        ? filenamesParam.split(',').map((s) => s.trim())
        : ['poster.jpg', 'fanart.jpg'];

      const fileStatuses: Record<string, boolean> = {};
      let allExist = folderExists;

      for (const fn of targetFiles) {
        const cleanFn = sanitizeSambaSegment(fn);
        const filePath = path.join(resolvedDir, cleanFn);
        const exists = folderExists && fs.existsSync(filePath);
        fileStatuses[fn] = exists;
        if (!exists) allExist = false;
      }

      // Also check album variant: folder.jpg
      if (!fileStatuses['poster.jpg'] && folderExists) {
        const albumPosterPath = path.join(resolvedDir, 'folder.jpg');
        if (fs.existsSync(albumPosterPath)) {
          fileStatuses['folder.jpg'] = true;
        }
      }

      const hasAnyArtwork = Boolean(fileStatuses['poster.jpg'] || fileStatuses['fanart.jpg'] || fileStatuses['folder.jpg']);

      return res.json({
        success: true,
        folderPath: sanitizedRelPath,
        resolvedPath: resolvedDir,
        folderExists,
        files: fileStatuses,
        hasAnyArtwork,
        allExist,
        exists: hasAnyArtwork,
      });
    } catch (err: unknown) {
      console.error('Verify file error:', err);
      return res.status(500).json({ error: 'Failed to verify file on Samba share', details: err instanceof Error ? err.message : undefined });
    }
  });

  // Batch verify artwork status for multiple Samba folder paths in a single fast I/O call
  router.post('/api/samba/batch-verify', async (req: Request, res: Response) => {
    try {
      const { folderPaths, filenames = ['poster.jpg', 'fanart.jpg'] } = req.body || {};
      if (!Array.isArray(folderPaths) || folderPaths.length === 0) {
        return res.json({ success: true, results: {} });
      }

      const results: Record<string, { folderExists: boolean; hasAnyArtwork: boolean; files: Record<string, boolean> }> = {};

      for (const folderPath of folderPaths) {
        try {
          if (typeof folderPath !== 'string' || containsUnsafeTraversal(folderPath)) {
            results[String(folderPath)] = { folderExists: false, hasAnyArtwork: false, files: {} };
            continue;
          }
          const sanitizedRelPath = sanitizeSambaPath(folderPath);
          const resolvedDir = assertAllowedSambaPath(resolveSambaFullPath(sanitizedRelPath), { rejectDotfiles: true });
          const folderExists = fs.existsSync(resolvedDir);

          const fileStatuses: Record<string, boolean> = {};
          for (const fn of filenames) {
            const cleanFn = sanitizeSambaSegment(fn);
            const filePath = path.join(resolvedDir, cleanFn);
            fileStatuses[fn] = folderExists && fs.existsSync(filePath);
          }

          if (!fileStatuses['poster.jpg'] && folderExists) {
            const albumPosterPath = path.join(resolvedDir, 'folder.jpg');
            if (fs.existsSync(albumPosterPath)) {
              fileStatuses['folder.jpg'] = true;
            }
          }

          const hasAnyArtwork = Boolean(fileStatuses['poster.jpg'] || fileStatuses['fanart.jpg'] || fileStatuses['folder.jpg']);
          results[folderPath] = {
            folderExists,
            hasAnyArtwork,
            files: fileStatuses,
          };
        } catch {
          results[folderPath] = {
            folderExists: false,
            hasAnyArtwork: false,
            files: {},
          };
        }
      }

      return res.json({
        success: true,
        count: Object.keys(results).length,
        results,
      });
    } catch (err: unknown) {
      console.error('Batch verify error:', err);
      return res.status(500).json({ error: 'Failed to batch verify Samba paths', details: err instanceof Error ? err.message : undefined });
    }
  });

  // Quick Rename action: updates physical file on Samba share and synchronizes SQLite vault database
  router.post(['/api/samba/rename-item', '/api/samba/quick-rename'], async (req: Request, res: Response) => {
    try {
      const { oldPath, newName, mediaId } = req.body || {};
      if (!oldPath || !newName || typeof oldPath !== 'string' || typeof newName !== 'string') {
        return res.status(400).json({ error: 'oldPath and newName parameters are required' });
      }
      if (
        containsUnsafeTraversal(oldPath) ||
        containsUnsafeTraversal(newName) ||
        buildAllowedMediaCandidates(oldPath, { rejectDotfiles: true }).hadDisallowedInput
      ) {
        return res.status(403).json({
          success: false,
          physicalRenamed: false,
          physicalCreated: false,
          error: 'Access denied: path is outside allowed media roots or targets a hidden file.',
        });
      }

      const sanitizedOldRelPath = sanitizeSambaPath(oldPath);
      let oldFullPath: string;
      try {
        oldFullPath = assertAllowedSambaPath(resolveSambaFullPath(sanitizedOldRelPath), { rejectDotfiles: true });
      } catch (err: unknown) {
        return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
          success: false,
          physicalRenamed: false,
          physicalCreated: false,
          error: err instanceof Error ? err.message : 'Access denied.',
        });
      }

      // Determine target directory and clean target filename
      const oldDir = path.dirname(sanitizedOldRelPath);
      const cleanNewName = sanitizeSambaSegment(newName);

      if (!cleanNewName) {
        return res.status(400).json({ error: 'New filename cannot be empty after sanitization' });
      }

      const newRelPath = oldDir && oldDir !== '.' ? `${oldDir}/${cleanNewName}` : cleanNewName;
      let newFullPath: string;
      try {
        newFullPath = assertAllowedSambaPath(resolveSambaFullPath(newRelPath), { rejectDotfiles: true });
      } catch (err: unknown) {
        return res.status(err instanceof SambaPathAccessError ? err.statusCode : 403).json({
          success: false,
          physicalRenamed: false,
          physicalCreated: false,
          error: err instanceof Error ? err.message : 'Access denied.',
        });
      }

      let physicalRenamed = false;
      const physicalCreated = false;

      // Physical rename on Samba share filesystem
      if (!fs.existsSync(oldFullPath)) {
        return res.status(404).json({
          success: false,
          physicalRenamed: false,
          physicalCreated: false,
          oldPath: sanitizedOldRelPath,
          oldFullPath,
          error: 'Source file not found or storage volume is unmounted. No file was renamed.',
        });
      }

      const targetDir = path.dirname(newFullPath);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      fs.renameSync(oldFullPath, newFullPath);
      physicalRenamed = true;

      // Synchronize local SQLite vault
      const dbResult = await renameVaultMediaFile(sanitizedOldRelPath, newRelPath, cleanNewName, mediaId);

      return res.json({
        success: true,
        oldPath: sanitizedOldRelPath,
        newPath: newRelPath,
        newName: cleanNewName,
        oldFullPath,
        newFullPath,
        physicalRenamed,
        physicalCreated,
        sqliteUpdated: dbResult.success,
        newTitle: dbResult.newTitle,
        message: `Successfully renamed to '${cleanNewName}' and updated SQLite vault`,
      });
    } catch (err: unknown) {
      console.error('Quick rename error:', err);
      return res.status(500).json({ error: 'Failed to execute quick rename', details: err instanceof Error ? err.message : undefined });
    }
  });
}
