import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import zlib from 'zlib';
import { createServer as createViteServer } from 'vite';
import { vaultRouter } from './src/server/routes/vaultRoutes';
import { dbMediaRouter } from './src/server/routes/dbMediaRoutes';
import { thumbnailRouter } from './src/server/routes/thumbnailRoutes';
import { collectionRouter } from './src/server/routes/collectionRoutes';
import { systemRouter } from './src/server/routes/systemRoutes';
import { sambaUtilityRouter } from './src/server/routes/sambaUtilityRoutes';
import { mediaSettingsRouter } from './src/server/routes/mediaSettingsRoutes';
import { createMediaArtRouter } from './src/server/routes/mediaArtRoutes';
import { createMetadataRouter } from './src/server/routes/metadataRoutes';
import { createSambaFsRouter } from './src/server/routes/sambaFsRoutes';
import { createStreamingRouter } from './src/server/routes/streamingRoutes';
import {
  SAMBA_SHARE_ROOT,
  assertAllowedSambaPath,
  ensureSambaShareRootFolders,
  getImageBufferFromUrl,
  isSampleLibraryGeneratorEnabled,
  resolveSambaFullPath,
} from './src/server/sambaPaths';
import { resolveMediaKnowledge } from './src/server/mediaKnowledge';
import {
  callGeminiWithTimeout,
  fetchFromOMDb,
  fetchMediaArt,
  fetchSecondaryMetadataFromTVMazeOrTMDB,
  getGenAI,
  hasOmdbApiKey,
} from './src/server/metadataService';
import { flushPendingVaultWritesSync } from './src/server/database';

export {
  resolveFfmpegBinary,
  resolveFfprobeBinary,
  probeMediaFile,
  resolveHlsSegmentFilePath,
} from './src/server/routes/streamingRoutes';
export type { StreamProbeResult } from './src/server/routes/streamingRoutes';
export {
  MAX_SCAN_ITEMS,
  walkDirectoryRecursiveAsync,
} from './src/server/routes/sambaFsRoutes';
export type { WalkDirectoryOptions, WalkDirectoryStats } from './src/server/routes/sambaFsRoutes';

dotenv.config();

// Ensure common binary search directories (such as Apple Silicon Homebrew /opt/homebrew/bin) are included in PATH
const extraBinaryDirs = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/opt/local/bin', '/usr/bin'];
const currentPath = process.env.PATH || '';
const dirsToAdd = extraBinaryDirs.filter((d) => !currentPath.includes(d) && fs.existsSync(d));
if (dirsToAdd.length > 0) {
  process.env.PATH = `${dirsToAdd.join(':')}:${currentPath}`;
}

export function resolveServerPort(): number {
  const portFlagIdx = process.argv.findIndex((arg) => arg === '--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const parsed = parseInt(process.argv[portFlagIdx + 1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const eqFlag = process.argv.find((arg) => arg.startsWith('--port='));
  if (eqFlag) {
    const parsed = parseInt(eqFlag.split('=')[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  if (process.env.PORT && process.env.PORT !== process.env.NGINX_PORT) {
    const parsed = parseInt(process.env.PORT, 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return parseInt(process.env.DEFAULT_APP_PORT || '3000', 10);
}

export function createApp(port: number = resolveServerPort()) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  // Lightweight gzip compression for JSON API payloads > 2KB
  app.use('/api', (req: Request, res: Response, next) => {
    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (typeof acceptEncoding !== 'string' || !acceptEncoding.includes('gzip')) {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.headersSent) {
        return res;
      }
      const jsonStr = JSON.stringify(body);
      if (typeof jsonStr !== 'string') {
        return origJson(body);
      }
      const sendPlainJson = () => {
        if (res.headersSent) return;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(jsonStr);
      };
      if (jsonStr.length < 2048) {
        sendPlainJson();
        return res;
      }
      zlib.gzip(jsonStr, { level: 4 }, (err, compressed) => {
        if (res.headersSent) return;
        if (err) {
          sendPlainJson();
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Vary', 'Accept-Encoding');
        res.send(compressed);
      });
      return res;
    }) as any;
    next();
  });

  // Health Check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
      hasOmdbKey: hasOmdbApiKey(),
      sampleLibraryGeneratorEnabled: isSampleLibraryGeneratorEnabled(),
      timestamp: new Date().toISOString(),
    });
  });

  ensureSambaShareRootFolders();

  // Modular API routers (src/server/routes/)
  app.use(vaultRouter);
  app.use(dbMediaRouter);
  app.use(thumbnailRouter);
  app.use(collectionRouter);
  app.use(systemRouter);
  app.use(sambaUtilityRouter);
  app.use(mediaSettingsRouter);
  app.use(
    createMediaArtRouter({
      fetchMediaArt,
      fetchFromOMDb: (title, type, year) =>
        fetchFromOMDb(title, type, year !== undefined ? Number(year) : undefined),
      getGenAI,
      resolveSambaFullPath: (rel) => assertAllowedSambaPath(resolveSambaFullPath(rel), { rejectDotfiles: true }),
      getImageBufferFromUrl,
    })
  );
  app.use(
    createMetadataRouter({
      resolveMediaKnowledge,
      fetchMediaArt,
      fetchFromOMDb,
      fetchSecondaryMetadataFromTVMazeOrTMDB,
      callGeminiWithTimeout,
      getGenAI,
    })
  );
  app.use(
    createSambaFsRouter({
      callGeminiWithTimeout,
      getGenAI,
    })
  );
  const { router: streamingRouter, cleanupHlsSessions } = createStreamingRouter({ port });
  app.use(streamingRouter);

  // Explicit JSON 404 for unknown API routes (runs before SPA / Vite fallback)
  app.all('/api', (req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: 'API route not found',
      method: req.method,
      path: req.originalUrl,
    });
  });
  app.all('/api/*', (req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: 'API route not found',
      method: req.method,
      path: req.originalUrl,
    });
  });

  // Serve public static assets (hidden dotfiles blocked)
  app.use(express.static(path.join(process.cwd(), 'public'), { dotfiles: 'deny' }));

  // Direct static serving for local Samba share media strictly under /samba_share (no dotfiles, no directory listing)
  app.use(
    '/samba_share',
    express.static(SAMBA_SHARE_ROOT, {
      acceptRanges: true,
      dotfiles: 'deny',
      index: false,
    })
  );

  return { app, cleanupHlsSessions };
}

export async function startServer() {
  const PORT = resolveServerPort();
  const { app, cleanupHlsSessions } = createApp(PORT);
  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

  if (process.env.NODE_ENV !== 'production') {
    // Express runs in middlewareMode on a single proxied port without attaching a WS upgrade server,
    // so leave Vite HMR/WebSocket disabled unless explicitly opted in. Vite 8 still emits
    // transport.connect() inside @vite/client even with hmr:false/ws:false, which causes
    // "WebSocket closed without opened" errors in the browser console.
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    const disableClientWsPlugin = {
      name: 'sambavault-disable-vite-client-ws',
      enforce: 'post' as const,
      transform(code: string, id: string) {
        if (
          id.includes('@vite/client') ||
          id.endsWith('/vite/dist/client/client.mjs') ||
          id.endsWith('\\vite\\dist\\client\\client.mjs')
        ) {
          const target = 'transport.connect(createHMRHandler(handleMessage));';
          if (code.includes(target)) {
            return {
              code: code.replace(
                target,
                '/* HMR WebSocket disabled by SambaVault server middleware mode */'
              ),
              map: null,
            };
          }
        }
        return null;
      },
    };
    const vitePromise = createViteServer({
      plugins: enableHmr ? [] : [disableClientWsPlugin],
      server: {
        middlewareMode: true,
        hmr: enableHmr ? undefined : false,
        ws: enableHmr ? undefined : false,
      },
      appType: 'spa',
    }).then((vite) => {
      viteServer = vite;
      return vite;
    });
    vitePromise.catch((err) => {
      console.error('Vite middleware initialization failed:', err);
    });
    app.use(async (req, res, next) => {
      try {
        const vite = viteServer || (await vitePromise);
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const candidateDirs = [
      path.join(process.cwd(), 'dist-frontend'),
      path.join(process.cwd(), 'dist'),
      path.join(__dirname, '../dist-frontend'),
      path.join(__dirname, '..'),
    ];
    const distPath =
      candidateDirs.find((d) => fs.existsSync(path.join(d, 'index.html'))) ||
      path.join(process.cwd(), 'dist-frontend');
    app.use(express.static(distPath, { dotfiles: 'deny' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  Server ready on port ${PORT}\n`);
    console.log(`  ➜  Local:   http://localhost:${PORT}/`);
    console.log(`  ➜  Network: http://0.0.0.0:${PORT}/\n`);
  });

  server.on('error', (err: any) => {
    console.error('Server listen error:', err);
    process.exit(1);
  });

  const handleGracefulShutdown = async () => {
    cleanupHlsSessions();
    try {
      flushPendingVaultWritesSync();
    } catch (err) {
      console.warn('Warning flushing pending vault writes during shutdown:', err);
    }
    try {
      if (viteServer) await viteServer.close();
    } catch (err) {
      console.warn('Warning closing Vite server during shutdown:', err);
    }
    try {
      server.close();
    } catch (err) {
      console.warn('Warning closing HTTP server during shutdown:', err);
    }
    process.exit(0);
  };

  process.once('SIGINT', handleGracefulShutdown);
  process.once('SIGTERM', handleGracefulShutdown);
  process.once('beforeExit', () => {
    try {
      flushPendingVaultWritesSync();
    } catch (err) {
      console.warn('Warning flushing pending vault writes on beforeExit:', err);
    }
  });

  return server;
}

const isDirectExecution = (() => {
  if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
    return true;
  }
  const entry = process.argv[1];
  if (!entry) return false;
  const base = path.basename(path.resolve(entry));
  return base === 'server.ts' || base === 'server.cjs' || base === 'server.js';
})();

if (isDirectExecution && process.env.SAMBAVAULT_NO_AUTOSTART !== 'true') {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
