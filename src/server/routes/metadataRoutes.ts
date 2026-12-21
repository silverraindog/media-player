import { Router } from 'express';
import { MetadataRouterDeps } from '../metadata/types';
import { registerSearchAndCategorizeRoutes } from '../metadata/searchAndCategorizeRoutes';
import { registerBatchMetadataRoutes } from '../metadata/batchRoutes';
import { registerFilenameParserRoutes } from '../metadata/filenameParserRoutes';
import { registerSynopsisRoutes } from '../metadata/synopsisRoutes';

export type { MetadataRouterDeps };

export function createMetadataRouter(deps: MetadataRouterDeps) {
  const router = Router();
  registerSearchAndCategorizeRoutes(router, deps);
  registerBatchMetadataRoutes(router, deps);
  registerFilenameParserRoutes(router, deps);
  registerSynopsisRoutes(router, deps);
  return router;
}
