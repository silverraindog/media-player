import { Router } from 'express';
import {
  MAX_SCAN_ITEMS,
  walkDirectoryRecursiveAsync,
  type WalkDirectoryOptions,
  type WalkDirectoryStats,
} from '../sambaWalker';
import { registerSambaDiagnosticsRoutes } from '../samba-fs/diagnosticsRoutes';
import { registerSambaArtworkAndRenameRoutes } from '../samba-fs/artworkAndRenameRoutes';
import { registerSambaIdentityRoutes } from '../samba-fs/identityRoutes';
import { registerSambaScanRoutes } from '../samba-fs/scanRoutes';

export {
  MAX_SCAN_ITEMS,
  walkDirectoryRecursiveAsync,
  type WalkDirectoryOptions,
  type WalkDirectoryStats,
};

export interface SambaFsRouterDeps {
  callGeminiWithTimeout: (prompt: string, timeoutMs?: number) => Promise<string | null>;
  getGenAI: () => any;
}

export function createSambaFsRouter(deps: SambaFsRouterDeps): Router {
  const router = Router();
  registerSambaDiagnosticsRoutes(router);
  registerSambaArtworkAndRenameRoutes(router);
  registerSambaIdentityRoutes(router);
  registerSambaScanRoutes(router, deps);
  return router;
}
