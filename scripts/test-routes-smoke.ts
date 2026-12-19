import express from 'express';
import http from 'http';
import { vaultRouter } from '../src/server/routes/vaultRoutes';
import { dbMediaRouter } from '../src/server/routes/dbMediaRoutes';
import { thumbnailRouter } from '../src/server/routes/thumbnailRoutes';
import { collectionRouter } from '../src/server/routes/collectionRoutes';
import { systemRouter } from '../src/server/routes/systemRoutes';

interface CheckResult {
  label: string;
  passed: boolean;
  status: number;
  detail?: string;
}

async function requestJson(
  baseUrl: string,
  method: string,
  path: string,
  body?: unknown
): Promise<{ status: number; json: any }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

async function main() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(vaultRouter);
  app.use(dbMediaRouter);
  app.use(thumbnailRouter);
  app.use(collectionRouter);
  app.use(systemRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const results: CheckResult[] = [];
  const check = async (
    label: string,
    method: string,
    path: string,
    expectedStatus: number,
    validate?: (json: any) => string | null,
    body?: unknown
  ) => {
    const { status, json } = await requestJson(baseUrl, method, path, body);
    const err = status !== expectedStatus ? `expected ${expectedStatus}, got ${status}` : validate?.(json) || null;
    results.push({ label, passed: err === null, status, detail: err || undefined });
  };

  try {
    // Read-only GET checks
    await check('GET /api/vault/storage-info', 'GET', '/api/vault/storage-info', 200, (j) =>
      j?.success === true ? null : 'missing success:true'
    );
    await check('GET /api/vault/state', 'GET', '/api/vault/state', 200, (j) =>
      j?.success === true && 'hasSavedState' in j ? null : 'invalid vault state payload'
    );
    await check('GET /api/db/stats', 'GET', '/api/db/stats', 200, (j) =>
      j?.success === true && j?.stats ? null : 'missing stats'
    );
    await check('GET /api/db/media/recent?limit=999', 'GET', '/api/db/media/recent?limit=999', 200, (j) =>
      j?.success === true && Array.isArray(j.items) && j.items.length <= 50 ? null : 'limit clamp failed'
    );
    await check('GET /api/db/history?limit=-5', 'GET', '/api/db/history?limit=-5', 200, (j) =>
      j?.success === true && Array.isArray(j.history) ? null : 'missing history array'
    );
    await check('GET /api/thumbnails/stats', 'GET', '/api/thumbnails/stats', 200, (j) =>
      j?.success === true && j?.stats ? null : 'missing thumbnail stats'
    );
    await check('GET /api/playlists', 'GET', '/api/playlists', 200, (j) =>
      j?.success === true && Array.isArray(j.playlists) ? null : 'missing playlists array'
    );
    await check('GET /api/collections', 'GET', '/api/collections', 200, (j) =>
      j?.success === true && Array.isArray(j.collections) ? null : 'missing collections array'
    );
    await check('GET /api/system/macos-permissions', 'GET', '/api/system/macos-permissions', 200, (j) =>
      typeof j?.isMacOS === 'boolean' ? null : 'missing isMacOS boolean'
    );

    // Validation 400 checks (non-mutating)
    await check('POST /api/vault/state invalid payload', 'POST', '/api/vault/state', 400, undefined, []);
    await check('POST /api/db/query empty sql', 'POST', '/api/db/query', 400, undefined, { sql: '   ' });
    await check('POST /api/thumbnails/cache missing fields', 'POST', '/api/thumbnails/cache', 400, undefined, {});
    await check('POST /api/thumbnails/cache/hit missing fields', 'POST', '/api/thumbnails/cache/hit', 400, undefined, {});
    await check('POST /api/playlists missing id/name', 'POST', '/api/playlists', 400, undefined, { rules: [] });
    await check('POST /api/collections missing name', 'POST', '/api/collections', 400, undefined, {});
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }

  let failed = 0;
  for (const r of results) {
    const icon = r.passed ? 'PASS' : 'FAIL';
    console.log(`[${icon}] ${r.label} (${r.status})${r.detail ? ` — ${r.detail}` : ''}`);
    if (!r.passed) failed++;
  }

  if (failed > 0) {
    console.error(`\n${failed}/${results.length} smoke checks failed.`);
    process.exit(1);
  }
  console.log(`\nAll ${results.length} route smoke checks passed.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Smoke test runner error:', err);
  process.exit(1);
});
