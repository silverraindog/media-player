import type { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  SAMBA_SHARE_ROOT,
  SambaPathAccessError,
  assertAllowedSambaPath,
  canonicalizePathForAccessCheck,
  containsUnsafeTraversal,
  isPathWithinRoot,
  isSampleLibraryGeneratorEnabled,
  resolveSambaFullPath,
} from '../sambaPaths';
import { getComprehensiveSampleFilePaths } from '../sampleLibraryPaths';
import { MAX_SCAN_ITEMS, walkDirectoryRecursiveAsync } from '../sambaWalker';

export interface SambaScanRouteDeps {
  callGeminiWithTimeout: (prompt: string, timeoutMs?: number) => Promise<string | null>;
  getGenAI: () => unknown;
}

export function registerSambaScanRoutes(router: Router, deps: SambaScanRouteDeps): void {
  const { callGeminiWithTimeout, getGenAI } = deps;

  // Recursive Scan Volume Endpoint (Bounded-Concurrency Async OSWalk)
  router.all('/api/samba/scan-volume', async (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const customMountPath = (req.body?.mountPath || req.body?.customMountPath || req.body?.targetPath || req.body?.path || req.query?.mountPath || req.query?.customMountPath || req.query?.targetPath) as string | undefined;
      const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
      const safeScan = Boolean(req.body?.safeScan ?? req.body?.safe_scan ?? false);
      const maxDepth = Number(req.body?.max_depth || req.body?.maxDepth || req.query?.max_depth || req.query?.maxDepth) || (safeScan ? 12 : 30);
      const extensions = Array.isArray(req.body?.extensions) ? req.body.extensions : undefined;
      const requestedMaxItems = Number(req.body?.maxItems);
      const defaultMaxItems = safeScan ? 50_000 : MAX_SCAN_ITEMS;
      const maxItems = Number.isFinite(requestedMaxItems) && requestedMaxItems !== 0
        ? Math.min(MAX_SCAN_ITEMS, Math.max(1, Math.floor(requestedMaxItems)))
        : defaultMaxItems;
      const concurrency = Number(req.body?.concurrency) || 12;

      if (containsUnsafeTraversal(String(customSharePath || '')) || containsUnsafeTraversal(String(customMountPath || ''))) {
        return res.status(403).json({ success: false, error: 'Access denied: unsafe path traversal is not allowed.' });
      }
      let targetRoot: string;
      try {
        targetRoot = assertAllowedSambaPath(resolveSambaFullPath(customSharePath || '', customMountPath), { rejectDotfiles: true });
      } catch (err: unknown) {
        const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
        const message = err instanceof Error ? err.message : 'Access denied.';
        return res.status(statusCode).json({
          success: false,
          error: message,
        });
      }
      let fallbackUsed = false;
      const requestedTarget = targetRoot;

      if (!fs.existsSync(targetRoot)) {
        const normalizedTarget = targetRoot.replace(/\\/g, '/');
        const volMediaMatch = normalizedTarget.match(/^\/Volumes\/([^\/]+)(?:\/(.*))?$/i);
        if (volMediaMatch) {
          const shareName = volMediaMatch[1];
          const subPath = volMediaMatch[2] || '';
          const candidates = [
            subPath ? path.join('/mnt', shareName, subPath) : path.join('/mnt', shareName),
            subPath ? path.join('/media', shareName, subPath) : path.join('/media', shareName),
            subPath ? path.join(SAMBA_SHARE_ROOT, subPath) : SAMBA_SHARE_ROOT,
          ];
          const foundCandidate = candidates.find((cand) => fs.existsSync(cand));
          if (foundCandidate) {
            targetRoot = foundCandidate;
            fallbackUsed = true;
          }
        } else if (!customMountPath && !customSharePath && fs.existsSync(SAMBA_SHARE_ROOT)) {
          targetRoot = SAMBA_SHARE_ROOT;
          fallbackUsed = true;
        }
      }

      if (!fs.existsSync(targetRoot)) {
        return res.json({
          success: true,
          scanMode: 'recursive_bounded_oswalk',
          maxDepth,
          resolvedPath: targetRoot,
          requestedPath: requestedTarget,
          fallbackUsed: false,
          items: [],
          errors: [`Target path does not exist or is not mounted on host: ${targetRoot}`],
          totalScanned: 0,
          durationMs: Date.now() - startTime,
          timestamp: Date.now(),
        });
      }

      const { items, errors, stats } = await walkDirectoryRecursiveAsync(targetRoot, targetRoot, 0, maxDepth, new Set(), {
        maxItems,
        concurrency,
        allowedExtensions: extensions,
      });

      const durationMs = Date.now() - startTime;

      console.log(
        `[SambaOSWalk] Scanned ${targetRoot}${fallbackUsed ? ` (fallback from ${requestedTarget})` : ''}: ${stats.filesFound} files, ${stats.dirsFound} dirs (depth ${stats.maxDepthReached}, skipped ${stats.skippedSystemEntries} system entries) in ${durationMs}ms`
      );

      return res.json({
        success: true,
        scanMode: 'recursive_bounded_oswalk',
        maxDepth,
        resolvedPath: targetRoot,
        requestedPath: requestedTarget,
        fallbackUsed,
        items,
        errors,
        stats,
        totalScanned: items.length,
        durationMs,
        timestamp: Date.now(),
      });
    } catch (err: unknown) {
      console.error('Recursive scan error:', err);
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({
        error: 'Failed to perform recursive scan on Samba share',
        details: msg,
      });
    }
  });

  // Endpoint to generate sample Samba share structure (disabled unless explicitly enabled via env + confirm:true)
  router.post('/api/samba/generate-large-library', async (req: Request, res: Response) => {
    try {
      if (!isSampleLibraryGeneratorEnabled()) {
        return res.status(403).json({
          success: false,
          error: 'Sample library generator is disabled. Set ENABLE_SAMPLE_LIBRARY_GENERATOR=true on the server to enable it.',
        });
      }
      if (req.body?.confirm !== true) {
        return res.status(400).json({
          success: false,
          error: 'Explicit confirmation ({ confirm: true }) is required to generate sample library files.',
        });
      }

      const canonicalRoot = canonicalizePathForAccessCheck(SAMBA_SHARE_ROOT);
      const allSampleFiles = getComprehensiveSampleFilePaths();
      let createdCount = 0;
      allSampleFiles.forEach((rel) => {
        if (containsUnsafeTraversal(rel)) return;
        const full = path.resolve(canonicalRoot, rel);
        if (!isPathWithinRoot(full, canonicalRoot)) return;
        const dir = path.dirname(full);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        if (!fs.existsSync(full)) {
          try {
            fs.writeFileSync(full, 'SAMPLE_MEDIA_PLACEHOLDER_DATA', 'utf8');
            createdCount++;
          } catch (err: unknown) {
            console.warn(`[generate-large-library] failed writing "${full}":`, err instanceof Error ? err.message : err);
          }
        }
      });

      const { items } = await walkDirectoryRecursiveAsync(canonicalRoot, canonicalRoot);

      return res.json({
        success: true,
        message: `Generated library in Samba share with ${items.length} total items (${createdCount} new files written).`,
        totalFiles: items.filter((i) => !i.is_dir).length,
        totalDirectories: items.filter((i) => i.is_dir).length,
        totalItems: items.length,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({ error: 'Failed to generate large library', details: msg });
    }
  });

  // Strictly read-only shallow non-recursive QuickScan endpoint for top-level Samba directories
  const handleQuickScan = (req: Request, res: Response) => {
    const startTime = Date.now();
    try {
      const customSharePath = (req.body?.sharePath || req.query?.sharePath) as string | undefined;
      if (customSharePath && (typeof customSharePath !== 'string' || containsUnsafeTraversal(customSharePath))) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: unsafe sharePath is not allowed.',
        });
      }

      const rawTarget = customSharePath ? resolveSambaFullPath(customSharePath) : SAMBA_SHARE_ROOT;
      let targetRoot: string;
      try {
        targetRoot = assertAllowedSambaPath(rawTarget, { rejectDotfiles: true });
      } catch (err: unknown) {
        const statusCode = err instanceof SambaPathAccessError ? err.statusCode : 403;
        const message = err instanceof Error ? err.message : 'Access denied.';
        return res.status(statusCode).json({
          success: false,
          error: message,
        });
      }

      if (!fs.existsSync(targetRoot)) {
        return res.status(404).json({
          success: false,
          exists: false,
          isMounted: false,
          scanMode: 'shallow',
          scanDepth: 1,
          topLevelDirectories: [],
          totalFolders: 0,
          durationMs: Date.now() - startTime,
          timestamp: Date.now(),
          error: `Share path is not mounted or does not exist: "${customSharePath || targetRoot}". QuickScan is read-only and does not create folders.`,
        });
      }

      if (!fs.statSync(targetRoot).isDirectory()) {
        return res.status(400).json({
          success: false,
          exists: true,
          isMounted: true,
          error: 'QuickScan target path must be a directory.',
        });
      }

      const entries = fs.readdirSync(targetRoot, { withFileTypes: true });

      const topLevelDirectories = entries
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => {
          const fullDirPath = path.join(targetRoot, entry.name);
          let itemCount = 0;
          let subFolders: string[] = [];

          try {
            const childEntries = fs.readdirSync(fullDirPath, { withFileTypes: true });
            itemCount = childEntries.length;
            subFolders = childEntries
              .filter((c) => c.isDirectory() && !c.name.startsWith('.'))
              .map((c) => c.name);
          } catch (err: unknown) {
            console.warn(`[quick-scan] failed reading child directory "${fullDirPath}":`, err instanceof Error ? err.message : err);
            itemCount = 0;
          }

          return {
            name: entry.name,
            path: entry.name,
            isDirectory: true,
            itemCount,
            subFolders,
          };
        });

      const durationMs = Date.now() - startTime;

      return res.json({
        success: true,
        scanMode: 'shallow',
        scanDepth: 1,
        topLevelDirectories,
        totalFolders: topLevelDirectories.length,
        durationMs,
        timestamp: Date.now(),
        message: `Shallow scan of ${topLevelDirectories.length} top-level Samba directories completed in ${durationMs}ms without re-indexing media files.`,
      });
    } catch (err: unknown) {
      console.error('Quick scan error:', err);
      const msg = err instanceof Error ? err.message : String(err);
      return res.status(500).json({
        error: 'Failed to perform shallow QuickScan on Samba share',
        details: msg,
      });
    }
  };
  router.get('/api/samba/quick-scan', handleQuickScan);
  router.post('/api/samba/quick-scan', handleQuickScan);

  // Recursive Media Finder & Metadata Sync for any Samba share structure
  router.post('/api/samba/sync-scan', async (req: Request, res: Response) => {
    try {
      const { items, safeScan = false } = req.body;
      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'items array of paths/filenames is required' });
      }

      const ai = getGenAI();

      const parsedItems = items.map((rawPath: string, idx: number) => {
        const parts = rawPath.split('/').filter(Boolean);
        const fileName = parts[parts.length - 1] || rawPath;
        const topCategory = (parts[0] || '').toLowerCase();

        let detectedType: 'movie' | 'series' | 'album' = 'movie';
        let detectedTitle = fileName.replace(/\.[^/.]+$/, '').replace(/[._]/g, ' ');
        let detectedYear: number | undefined;
        let detectedSeason: number | undefined;
        let detectedEpisode: number | undefined;

        const isAudioExt = /\.(flac|mp3|m4a|m4b|aac|ogg|oga|opus|wav|aiff|alac|wma|ape|wv|dsf|dff|mid)$/i.test(fileName);
        const isBookExt = /\.(epub|pdf|mobi|azw|azw3|cbr|cbz|djvu|fb2)$/i.test(fileName);

        if (
          topCategory.includes('series') ||
          topCategory.includes('show') ||
          topCategory.includes('anime') ||
          topCategory.includes('docu')
        ) {
          detectedType = 'series';
        } else if (
          topCategory.includes('music') ||
          topCategory.includes('audio') ||
          topCategory.includes('album') ||
          topCategory.includes('book') ||
          isAudioExt ||
          isBookExt
        ) {
          detectedType = 'album';
        } else {
          detectedType = 'movie';
        }

        const sMatch = fileName.match(/s(\d{1,2})e(\d{1,2})/i);
        const sFolderMatch = parts.find((p) => /season\s*(\d{1,2})|^s(\d{1,2})$/i.test(p));
        const isExtrasFolder = parts.some((p) => /specials?|extras?|bonus|featurettes?|behind\s*the\s*scenes/i.test(p));

        if (sMatch) {
          detectedType = 'series';
          detectedSeason = parseInt(sMatch[1], 10);
          detectedEpisode = parseInt(sMatch[2], 10);
        } else if (isExtrasFolder) {
          detectedType = 'series';
          detectedSeason = 0;
        } else if (sFolderMatch) {
          detectedType = 'series';
          const match = sFolderMatch.match(/season\s*(\d{1,2})|^s(\d{1,2})$/i);
          if (match) detectedSeason = parseInt(match[1] || match[2], 10);
        }

        const rootContainers = [
          'series', 'tv shows', 'tv', 'shows', 'anime', 'documentaries', 'media', 'videos', 'sort',
          'downloads', 'complete', 'share', 'storage', 'video', 'movies', 'nas', 'public', 'disk1', 'disk2',
          'franchises', 'franchise', 'collections', 'collection', 'box sets', 'box sets & collections', 'sagas',
          'extras', 'specials', 'bonus',
        ];
        const isSeasonOrSubdir = (seg: string) =>
          /^(?:season|staffel|saison|temporada|stagione|series)[\s._-]?\d+/i.test(seg) ||
          /^s\d{1,2}(?:[\s._-].*)?$/i.test(seg) ||
          /^(?:specials?|extras?|bonus|featurettes?|behind\s*the\s*scenes|trailers?|interviews?|deleted\s*scenes?|shorts?|sp|other|samples?|featurette)(?:[\s._-].*)?$/i.test(seg) ||
          /^(?:disc|disk|cd|dvd|part|volume|vol|side|behind\s*the\s*truth)[\s._-]?\d*/i.test(seg) ||
          /^\d{1,3}$/.test(seg);

        let foundSeriesFolder = '';
        for (let i = parts.length - 2; i >= 0; i--) {
          const seg = parts[i].trim();
          if (!isSeasonOrSubdir(seg) && !rootContainers.includes(seg.toLowerCase())) {
            foundSeriesFolder = seg;
            break;
          }
        }

        if (foundSeriesFolder) {
          detectedTitle = foundSeriesFolder;
        } else if (parts.length >= 3 && (topCategory.includes('series') || topCategory.includes('anime') || topCategory.includes('docu'))) {
          detectedTitle = parts[1];
        } else if (parts.length >= 4 && topCategory.includes('franchise')) {
          detectedTitle = parts[2] || parts[1];
        } else if (parts.length >= 3 && (topCategory.includes('music') || topCategory.includes('audio'))) {
          detectedTitle = parts[2] || parts[1];
        } else if (parts.length >= 2 && (topCategory.includes('movie') || topCategory.includes('film') || topCategory.includes('audio') || topCategory.includes('book'))) {
          detectedTitle = parts[1];
        } else if (sMatch) {
          detectedTitle = detectedTitle.split(/s\d{1,2}e\d{1,2}/i)[0].trim();
        }

        const yearInTitleMatch = detectedTitle.match(/\((\d{4})\)/);
        if (yearInTitleMatch) {
          detectedYear = parseInt(yearInTitleMatch[1], 10);
          detectedTitle = detectedTitle.replace(/\(\d{4}\)/, '').trim();
        }

        if (!detectedYear) {
          const yMatch = fileName.match(/(19\d{2}|20\d{2})/) || rawPath.match(/(19\d{2}|20\d{2})/);
          if (yMatch) {
            detectedYear = parseInt(yMatch[1], 10);
          }
        }

        return {
          id: `scan-${idx}-${Date.now()}`,
          rawPath,
          fileName,
          detectedType,
          detectedTitle: detectedTitle || 'Unknown Title',
          detectedYear: detectedYear || 2024,
          detectedSeason,
          detectedEpisode,
          confidence: 0.9,
        };
      });

      if (safeScan || !ai) {
        return res.json({
          success: true,
          source: 'local-heuristic-safe',
          results: parsedItems,
        });
      }

      const prompt = `You are a high-performance media scanner for Samba shares and NAS servers (Kodi, Plex, Jellyfin).
The user scanned their Samba share (which does NOT use standard "TV Shows" folders, but arbitrary directory layouts).
Analyze the following list of discovered files/paths on the share and identify each unique Movie or Series, extracting its clean canonical title, media type, release year, overview/plot synopsis, rating (0-10), genres, and recommended clean filename.

Discovered paths/filenames:
${JSON.stringify(items.slice(0, 50), null, 2)}

Return a valid JSON array of objects with the structure:
[
  {
    "rawPath": "the original file path from input",
    "detectedType": "movie" | "series" | "album",
    "title": "Canonical Clean Title",
    "year": 2024,
    "overview": "Comprehensive 1-2 sentence plot summary",
    "genres": ["Genre1", "Genre2"],
    "rating": 8.5,
    "season": 1,
    "episode": 1,
    "cleanFormattedFilename": "Canonical - S01E01 - Title.mkv or Title (Year).mkv",
    "cleanFolderPath": "Relative clean folder structure",
    "posterUrl": ""
  }
]`;

      const aiText = await callGeminiWithTimeout(prompt, 4500);
      if (aiText) {
        let parsedArray: Record<string, unknown>[] = [];
        try {
          parsedArray = JSON.parse(aiText);
        } catch {
          const cleaned = aiText.replace(/```json\n?|\n?```/g, '').trim();
          try {
            parsedArray = JSON.parse(cleaned);
          } catch (parseErr: unknown) {
            console.warn('[sync-scan] failed to parse cleaned Gemini JSON response:', parseErr instanceof Error ? parseErr.message : parseErr);
          }
        }

        if (Array.isArray(parsedArray) && parsedArray.length > 0) {
          const results = parsedArray.map((item: Record<string, unknown>, idx: number) => ({
            id: `sync-${idx}-${Date.now()}`,
            ...item,
          }));

          return res.json({
            success: true,
            source: 'gemini-ai',
            results,
          });
        }
      }

      return res.json({
        success: true,
        source: 'local-heuristic-engine',
        results: parsedItems,
      });
    } catch (error: unknown) {
      console.error('Samba sync scan fallback:', error);
      return res.json({
        success: true,
        source: 'fallback',
        results: [],
      });
    }
  });
}
