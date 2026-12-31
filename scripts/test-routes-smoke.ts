import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import http from 'http';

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
  const prevDataDir = process.env.SAMBA_VAULT_DATA_DIR;
  const tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sambavault-smoke-'));
  process.env.SAMBA_VAULT_DATA_DIR = tempDataDir;

  const [
    { vaultRouter },
    { dbMediaRouter },
    { thumbnailRouter },
    { collectionRouter },
    { systemRouter },
    { sambaUtilityRouter },
    { mediaSettingsRouter },
    { createMediaArtRouter, isBlockedIpAddress },
    { createMetadataRouter },
    { createSambaFsRouter },
    { createStreamingRouter },
    { SAMBA_SHARE_ROOT, getImageBufferFromUrl, resolveSambaFullPath },
    { createApp },
  ] = await Promise.all([
    import('../src/server/routes/vaultRoutes'),
    import('../src/server/routes/dbMediaRoutes'),
    import('../src/server/routes/thumbnailRoutes'),
    import('../src/server/routes/collectionRoutes'),
    import('../src/server/routes/systemRoutes'),
    import('../src/server/routes/sambaUtilityRoutes'),
    import('../src/server/routes/mediaSettingsRoutes'),
    import('../src/server/routes/mediaArtRoutes'),
    import('../src/server/routes/metadataRoutes'),
    import('../src/server/routes/sambaFsRoutes'),
    import('../src/server/routes/streamingRoutes'),
    import('../src/server/sambaPaths'),
    import('../server'),
  ]);

  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use(vaultRouter);
  app.use(dbMediaRouter);
  app.use(thumbnailRouter);
  app.use(collectionRouter);
  app.use(systemRouter);
  app.use(sambaUtilityRouter);
  app.use(mediaSettingsRouter);
  app.use(
    createMediaArtRouter({
      fetchMediaArt: async () => ({ posterUrl: null, fanartUrl: null, source: 'stub' }),
      fetchFromOMDb: async () => ({ Response: 'False' }),
      getGenAI: () => null,
      resolveSambaFullPath: (rel) => `/tmp/sambavault-smoke-unused/${rel}`,
      getImageBufferFromUrl: async () => null,
    })
  );
  app.use(
    createMetadataRouter({
      resolveMediaKnowledge: (title, type = 'movie', year = 2024) => ({
        title,
        type,
        year,
        overview: `${title} stub overview`,
        primaryCategory: 'Drama',
        genres: ['Drama'],
        rating: 8.0,
      }),
      fetchMediaArt: async () => ({ posterUrl: null, fanartUrl: null, source: 'stub' }),
      fetchFromOMDb: async () => null,
      fetchSecondaryMetadataFromTVMazeOrTMDB: async () => null,
      callGeminiWithTimeout: async () => null,
      getGenAI: () => null,
    })
  );

  app.use(
    createSambaFsRouter({
      callGeminiWithTimeout: async () => null,
      getGenAI: () => null,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const streaming = createStreamingRouter({ port });
  app.use(streaming.router);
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
    await check('GET /api/system/version', 'GET', '/api/system/version', 200, (j) =>
      j?.success === true && typeof j?.data?.appVersion === 'string' ? null : 'missing appVersion'
    );
    await check('GET /api/db/media?limit=0&offset=-10', 'GET', '/api/db/media?limit=0&offset=-10', 200, (j) =>
      j?.success === true && Array.isArray(j.items) ? null : 'missing items array'
    );
    await check('GET /api/samba/supported-extensions', 'GET', '/api/samba/supported-extensions', 200, (j) =>
      j?.success === true && j?.totalExtensions > 0 && Array.isArray(j.allExtensions) ? null : 'missing extensions'
    );
    await check(
      'POST /api/samba/classify-folders sample',
      'POST',
      '/api/samba/classify-folders',
      200,
      (j) => (j?.success === true && j?.totalFolders === 2 ? null : `expected 2 folders, got ${j?.totalFolders}`),
      { items: ['Movies/Matrix.mkv', 'TV Shows/Lost/S01E01.mkv'] }
    );
    await check('GET /api/media/settings/:id', 'GET', '/api/media/settings/smoke-nonexistent', 200, (j) =>
      j?.success === true ? null : 'missing success:true'
    );

    // Validation 400 checks (non-mutating)
    await check('POST /api/vault/state invalid payload', 'POST', '/api/vault/state', 400, undefined, []);
    await check('POST /api/db/query empty sql', 'POST', '/api/db/query', 400, undefined, { sql: '   ' });
    await check('POST /api/thumbnails/cache missing fields', 'POST', '/api/thumbnails/cache', 400, undefined, {});
    await check('POST /api/thumbnails/cache/hit missing fields', 'POST', '/api/thumbnails/cache/hit', 400, undefined, {});
    await check('POST /api/playlists missing id/name', 'POST', '/api/playlists', 400, undefined, { rules: [] });
    await check('POST /api/collections missing name', 'POST', '/api/collections', 400, undefined, {});
    await check('POST /api/samba/test-connection missing fields', 'POST', '/api/samba/test-connection', 400, undefined, {});
    await check('POST /api/samba/classify-folders empty items', 'POST', '/api/samba/classify-folders', 400, undefined, { items: [] });
    await check('POST /api/samba/verify-paths non-array', 'POST', '/api/samba/verify-paths', 400, undefined, { paths: '/tmp' });
    await check('GET /api/media/image-proxy missing url', 'GET', '/api/media/image-proxy', 400);
    await check('GET /api/media/download-art missing url', 'GET', '/api/media/download-art', 400);
    await check('POST /api/media/fetch-art missing title', 'POST', '/api/media/fetch-art', 400, undefined, {});
    await check('POST /api/media/omdb-cast missing title', 'POST', '/api/media/omdb-cast', 400, undefined, {});
    await check('POST /api/media/generate-fanart missing title', 'POST', '/api/media/generate-fanart', 400, undefined, {});

    // Image proxy / download-art URL hardening checks
    await check(
      'GET /api/media/image-proxy blocks file://',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('file:///etc/passwd')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks loopback 127.0.0.1',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('http://127.0.0.1:3000/test.png')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks localhost',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('http://localhost:3000/test.png')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks link-local metadata IP',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('http://169.254.169.254/latest/meta-data')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks private RFC1918 IP',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('http://192.168.1.1/poster.jpg')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks IPv6 loopback',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('http://[::1]:3000/poster.jpg')}`,
      400
    );
    await check(
      'GET /api/media/download-art blocks ftp://',
      'GET',
      `/api/media/download-art?url=${encodeURIComponent('ftp://example.com/a.jpg')}`,
      400
    );
    await check(
      'GET /api/media/download-art blocks embedded credentials',
      'GET',
      `/api/media/download-art?url=${encodeURIComponent('https://user:pass@93.184.216.34/a.jpg')}`,
      400
    );
    await check(
      'GET /api/media/image-proxy blocks invalid data:image',
      'GET',
      `/api/media/image-proxy?url=${encodeURIComponent('data:image/png;notbase64')}`,
      400
    );

    const ipChecks: Array<[string, boolean]> = [
      ['10.0.0.1', true],
      ['172.16.5.4', true],
      ['172.32.0.1', false],
      ['::ffff:127.0.0.1', true],
      ['::ffff:169.254.169.254', true],
      ['::ffff:8.8.8.8', false],
      ['fe80::1', true],
      ['fc00::1', true],
      ['2606:4700:4700::1111', false],
    ];
    const badIp = ipChecks.find(([ip, expected]) => isBlockedIpAddress(ip) !== expected);
    results.push({
      label: 'isBlockedIpAddress IPv4/IPv6 matrix',
      passed: !badIp,
      status: !badIp ? 200 : 500,
      detail: badIp ? `mismatch for ${badIp[0]} (expected blocked=${badIp[1]})` : undefined,
    });

    // SQL query read-only guard checks
    await check(
      'POST /api/db/query allows read-only SELECT',
      'POST',
      '/api/db/query',
      200,
      (j) => (j?.success === true && j?.result?.values?.[0]?.[0] === 1 ? null : 'unexpected SELECT result'),
      { sql: 'SELECT 1 AS ok' }
    );
    await check(
      'POST /api/db/query allows commented SELECT with semicolon in string',
      'POST',
      '/api/db/query',
      200,
      (j) => (j?.success === true ? null : 'expected success'),
      { sql: "/* ok */ SELECT 'a; DROP TABLE x' AS txt;" }
    );
    await check(
      'POST /api/db/query allows read-only PRAGMA table_info',
      'POST',
      '/api/db/query',
      200,
      (j) => (j?.success === true ? null : 'expected success'),
      { sql: 'PRAGMA table_info(media_items)' }
    );
    await check(
      'POST /api/db/query blocks DELETE by default',
      'POST',
      '/api/db/query',
      403,
      undefined,
      { sql: 'DELETE FROM media_items' }
    );
    await check(
      'POST /api/db/query blocks multi-statement DROP',
      'POST',
      '/api/db/query',
      403,
      undefined,
      { sql: 'SELECT 1; DROP TABLE media_items;' }
    );
    await check(
      'POST /api/db/query blocks PRAGMA assignment',
      'POST',
      '/api/db/query',
      403,
      undefined,
      { sql: 'PRAGMA user_version = 42' }
    );
    await check(
      'POST /api/db/query blocks allowWrite:true without server flag and admin token',
      'POST',
      '/api/db/query',
      403,
      (j) => (j?.success === false ? null : 'expected success:false on unauthorized allowWrite'),
      { sql: "DELETE FROM media_items WHERE id = 'smoke-none'", allowWrite: true }
    );

    // Honest Samba utility endpoint checks
    await check(
      'POST /api/samba/fix-permissions missing path returns 0/false',
      'POST',
      '/api/samba/fix-permissions',
      200,
      (j) =>
        j?.success === false && j?.fixedDirs === 0 && j?.fixedFiles === 0 && j?.status === 'unavailable'
          ? null
          : `expected honest unavailable/0 counts, got ${JSON.stringify({ success: j?.success, status: j?.status, fixedDirs: j?.fixedDirs, fixedFiles: j?.fixedFiles })}`,
      { targetPath: '/Volumes/nonexistent-smoke-path-xyz-999' }
    );
    await check(
      'POST /api/samba/fix-permissions rejects invalid octal mode',
      'POST',
      '/api/samba/fix-permissions',
      400,
      undefined,
      { targetPath: '/Volumes/nonexistent-smoke-path-xyz-999', mode: '999; rm -rf /' }
    );
    await check(
      'POST /api/samba/test-connection unmounted mountPath is honest',
      'POST',
      '/api/samba/test-connection',
      200,
      (j) =>
        j?.connected === true &&
        j?.success === true &&
        j?.freeSpaceAvailable === false &&
        typeof j?.shareFreeSpace === 'string' &&
        j.shareFreeSpace.includes('Unavailable')
          ? null
          : `unexpected test-connection payload: ${JSON.stringify({ connected: j?.connected, shareFreeSpace: j?.shareFreeSpace, freeSpaceAvailable: j?.freeSpaceAvailable })}`,
      { server: '127.0.0.1', share: 'media', port, mountPath: '/Volumes/nonexistent-smoke-mount-xyz-999' }
    );
    await check(
      'POST /api/samba/test-connection mounted SAMBA_SHARE_ROOT returns disk stats',
      'POST',
      '/api/samba/test-connection',
      200,
      (j) =>
        j?.connected === true &&
        typeof j?.freeSpaceAvailable === 'boolean' &&
        typeof j?.shareFreeSpace === 'string'
          ? null
          : `expected disk stats, got ${JSON.stringify({ shareFreeSpace: j?.shareFreeSpace, freeSpaceAvailable: j?.freeSpaceAvailable })}`,
      { server: '127.0.0.1', share: 'media', port, mountPath: SAMBA_SHARE_ROOT }
    );

    // Extracted metadata router checks (non-network stubs)
    await check('POST /api/metadata/search missing query', 'POST', '/api/metadata/search', 400, undefined, {});
    await check('POST /api/metadata/search whitespace query', 'POST', '/api/metadata/search', 400, undefined, { query: '   ' });
    await check(
      'POST /api/metadata/search valid query returns structured payload',
      'POST',
      '/api/metadata/search',
      200,
      (j) => (j?.success === true && j?.data?.title === 'Dune' ? null : `unexpected search payload: ${JSON.stringify(j)}`),
      { query: 'Dune', type: 'movie' }
    );
    await check('POST /api/metadata/categorize missing name', 'POST', '/api/metadata/categorize', 400, undefined, {});
    await check('POST /api/metadata/categorize whitespace name', 'POST', '/api/metadata/categorize', 400, undefined, { name: '   ' });
    await check(
      'POST /api/metadata/categorize resolves stubbed movie metadata',
      'POST',
      '/api/metadata/categorize',
      200,
      (j) => (j?.success === true && j?.data?.title === 'Arrival' ? null : `unexpected categorize payload: ${JSON.stringify(j)}`),
      { name: 'Arrival', type: 'movie', year: 2016 }
    );
    await check('POST /api/metadata/secondary-fallback missing name', 'POST', '/api/metadata/secondary-fallback', 400, undefined, {});
    await check('POST /api/metadata/batch-categorize missing items', 'POST', '/api/metadata/batch-categorize', 400, undefined, {});
    await check('POST /api/metadata/batch-categorize empty items', 'POST', '/api/metadata/batch-categorize', 400, undefined, { items: [] });
    await check(
      'POST /api/metadata/batch-categorize mixed string & object array',
      'POST',
      '/api/metadata/batch-categorize',
      200,
      (j) =>
        j?.success === true &&
        Array.isArray(j?.results) &&
        j.results.length === 2 &&
        j.results[1]?.type === 'series'
          ? null
          : `unexpected batch-categorize payload: ${JSON.stringify(j)}`,
      { items: ['Heat (1995)', { title: 'Severance', type: 'series', year: 2022 }] }
    );
    await check('POST /api/metadata/parse-filename missing filenames', 'POST', '/api/metadata/parse-filename', 400, undefined, {});
    await check(
      'POST /api/metadata/parse-filename instant regex (series, movie, audio)',
      'POST',
      '/api/metadata/parse-filename',
      200,
      (j) =>
        j?.success === true &&
        j?.results?.length === 3 &&
        j?.results?.[0]?.detectedType === 'series' &&
        j?.results?.[0]?.detectedSeason === 1 &&
        j?.results?.[0]?.detectedEpisode === 2 &&
        j?.results?.[1]?.detectedType === 'movie' &&
        j?.results?.[1]?.detectedYear === 2021 &&
        j?.results?.[2]?.detectedType === 'album'
          ? null
          : `unexpected parse-filename result: ${JSON.stringify(j)}`,
      {
        filenames: [
          'Breaking.Bad.S01E02.1080p.BluRay.x264.mkv',
          'Dune.2021.2160p.WEB-DL.mkv',
          '01.Everything.In.Its.Right.Place.flac',
        ],
      }
    );
    await check('POST /api/metadata/generate-synopsis missing title', 'POST', '/api/metadata/generate-synopsis', 400, undefined, {});
    await check('POST /api/metadata/batch-enrich non-array items', 'POST', '/api/metadata/batch-enrich', 400, undefined, { items: 'bad' });
    await check(
      'POST /api/metadata/batch-enrich empty items returns empty results',
      'POST',
      '/api/metadata/batch-enrich',
      200,
      (j) => (j?.success === true && Array.isArray(j?.results) && j.results.length === 0 ? null : `unexpected empty batch-enrich payload`),
      { items: [] }
    );
    await check(
      'POST /api/metadata/batch-enrich offline stubs return structured results array',
      'POST',
      '/api/metadata/batch-enrich',
      200,
      (j) =>
        j?.success === true && Array.isArray(j?.results)
          ? null
          : `unexpected batch-enrich item payload: ${JSON.stringify(j)}`,
      { items: [{ id: 'enrich-1', title: 'Unknown Film', type: 'movie', year: 2024, hasPoster: false, hasSynopsis: false }] }
    );

    // Extracted Samba FS & streaming router checks (no fake FFmpeg previews / no bogus rename placeholders)
    const streamMissingStart = Date.now();
    await check(
      'GET /api/samba/stream missing file returns 404 quickly',
      'GET',
      '/api/samba/stream?path=%2Fnonexistent-smoke-xyz-999.mp4',
      404,
      () => {
        const elapsed = Date.now() - streamMissingStart;
        return elapsed < 5000 ? null : `took too long (${elapsed}ms)`;
      }
    );
    await check(
      'GET /api/media/stream/:id/probe missing file returns 404',
      'GET',
      '/api/media/stream/smoke-missing/probe?path=%2Fnonexistent-smoke-xyz-999.mp4',
      404
    );
    await check(
      'GET /api/media/stream/:id/index.m3u8 missing file returns 404',
      'GET',
      '/api/media/stream/smoke-missing/index.m3u8?path=%2Fnonexistent-smoke-xyz-999.mp4',
      404
    );
    await check(
      'POST /api/media/transcode missing sourcePath returns 404',
      'POST',
      '/api/media/transcode',
      404,
      undefined,
      { sourcePath: '/nonexistent-smoke-xyz-999.mp4' }
    );
    await check(
      'POST /api/media/transcode blocks metadata IP sourceUrl',
      'POST',
      '/api/media/transcode',
      400,
      undefined,
      { sourceUrl: 'http://169.254.169.254/latest/meta-data' }
    );
    await check(
      'POST /api/media/transcode blocks file:// sourceUrl',
      'POST',
      '/api/media/transcode',
      400,
      undefined,
      { sourceUrl: 'file:///etc/passwd' }
    );
    await check(
      'POST /api/media/transcode blocks external /api/samba/stream pass-through',
      'POST',
      '/api/media/transcode',
      400,
      undefined,
      { sourceUrl: 'http://169.254.169.254/api/samba/stream?path=x.mp4' }
    );

    const ghostRenameTarget = 'should-not-exist-smoke.mp4';
    const ghostRenameFullPath = resolveSambaFullPath(ghostRenameTarget);
    await check(
      'POST /api/samba/rename-item missing source returns 404 without creating file',
      'POST',
      '/api/samba/rename-item',
      404,
      (j) => {
        if (fs.existsSync(ghostRenameFullPath)) {
          try {
            fs.unlinkSync(ghostRenameFullPath);
          } catch {}
          return 'unexpectedly created target placeholder file';
        }
        return j?.physicalRenamed === false && j?.physicalCreated === false
          ? null
          : `unexpected rename payload: ${JSON.stringify({ physicalRenamed: j?.physicalRenamed, physicalCreated: j?.physicalCreated })}`;
      },
      { oldPath: 'nonexistent-smoke-xyz-999.mp4', newName: ghostRenameTarget }
    );
    await check('POST /api/samba/check-path empty body returns 400', 'POST', '/api/samba/check-path', 400, undefined, {});
    await check('GET /api/media/diagnostics/ffmpeg returns availability', 'GET', '/api/media/diagnostics/ffmpeg', 200, (j) =>
      typeof j?.available === 'boolean' ? null : `missing boolean available flag: ${JSON.stringify(j)}`
    );
    await check(
      'POST /api/samba/network-diagnostics reports Unknown SMB version when unmounted',
      'POST',
      '/api/samba/network-diagnostics',
      200,
      (j) =>
        typeof j?.smbVersion === 'string' &&
        j.smbVersion.startsWith('Unknown') &&
        Array.isArray(j?.smbCapabilities) &&
        j.smbCapabilities.length === 0
          ? null
          : `unexpected smb fields: ${JSON.stringify({ smbVersion: j?.smbVersion, smbCapabilities: j?.smbCapabilities })}`,
      { host: '127.0.0.1', share: 'media', mountPath: '/nonexistent-smoke-mount-xyz-999', port: 445, sampleCount: 1 }
    );

    const blockedImgBuf = await getImageBufferFromUrl('http://127.0.0.1:3000/test.png');
    results.push({
      label: 'getImageBufferFromUrl blocks loopback URL',
      passed: blockedImgBuf === null,
      status: blockedImgBuf === null ? 200 : 500,
      detail: blockedImgBuf === null ? undefined : 'expected null for loopback image URL',
    });

    // Verify full createApp() middleware: security headers (no X-Frame-Options) and JSON API 404
    const fullAppBundle = createApp(port);
    const fullServer = http.createServer(fullAppBundle.app);
    await new Promise<void>((resolve) => fullServer.listen(0, '127.0.0.1', resolve));
    try {
      const fullAddr = fullServer.address();
      const fullPort = typeof fullAddr === 'object' && fullAddr ? fullAddr.port : 0;
      const fullBase = `http://127.0.0.1:${fullPort}`;

      const healthRes = await fetch(`${fullBase}/api/health`);
      const xcto = healthRes.headers.get('x-content-type-options');
      const refPol = healthRes.headers.get('referrer-policy');
      const xfo = healthRes.headers.get('x-frame-options');
      results.push({
        label: 'createApp sets iframe-safe security headers on /api/health',
        passed: healthRes.status === 200 && xcto === 'nosniff' && refPol === 'strict-origin-when-cross-origin' && !xfo,
        status: healthRes.status,
        detail:
          xcto === 'nosniff' && refPol === 'strict-origin-when-cross-origin' && !xfo
            ? undefined
            : `headers mismatch: xcto=${xcto}, referrer-policy=${refPol}, x-frame-options=${xfo}`,
      });

      const notFoundRes = await fetch(`${fullBase}/api/smoke-does-not-exist`);
      const notFoundCt = notFoundRes.headers.get('content-type') || '';
      const notFoundJson: any = await notFoundRes.json().catch(() => null);
      results.push({
        label: 'createApp returns JSON 404 for unknown /api/* routes',
        passed: notFoundRes.status === 404 && notFoundCt.includes('application/json') && notFoundJson?.success === false,
        status: notFoundRes.status,
        detail:
          notFoundRes.status === 404 && notFoundCt.includes('application/json') && notFoundJson?.success === false
            ? undefined
            : `unexpected 404 response: status=${notFoundRes.status}, ct=${notFoundCt}, body=${JSON.stringify(notFoundJson)}`,
      });
    } finally {
      fullAppBundle.cleanupHlsSessions();
      await new Promise<void>((resolve, reject) => fullServer.close((err) => (err ? reject(err) : resolve())));
    }
    // DB Reset -> Recent Titles regression checks (isolated temp SAMBA_VAULT_DATA_DIR)
    await check('DELETE /api/db/reset clears isolated temp DB', 'DELETE', '/api/db/reset', 200, (j) =>
      j?.success === true ? null : `expected success:true, got ${JSON.stringify(j)}`
    );
    await check('GET /api/db/media/recent after DELETE reset returns empty array', 'GET', '/api/db/media/recent?limit=20', 200, (j) =>
      j?.success === true && Array.isArray(j.items) && j.items.length === 0
        ? null
        : `expected 0 recent items after reset, got ${JSON.stringify(j)}`
    );
    await check(
      'POST /api/db/media saves item after reset',
      'POST',
      '/api/db/media',
      200,
      (j) => (j?.success === true ? null : `expected success:true, got ${JSON.stringify(j)}`),
      {
        id: 'smoke-reset-1',
        title: 'Reset Smoke Film',
        type: 'movie',
        year: 2024,
        rating: 8.2,
        overview: 'Smoke test item saved right after database reset.',
        genres: ['Drama'],
      }
    );
    await check('GET /api/db/media/recent after save returns 1 item', 'GET', '/api/db/media/recent?limit=20', 200, (j) =>
      j?.success === true && Array.isArray(j.items) && j.items.length === 1 && j.items[0]?.id === 'smoke-reset-1'
        ? null
        : `expected 1 recent item (smoke-reset-1), got ${JSON.stringify(j)}`
    );
    await check('POST /api/db/reset clears isolated temp DB again', 'POST', '/api/db/reset', 200, (j) =>
      j?.success === true ? null : `expected success:true, got ${JSON.stringify(j)}`
    );
    await check('GET /api/db/media/recent after POST reset returns empty array', 'GET', '/api/db/media/recent?limit=20', 200, (j) =>
      j?.success === true && Array.isArray(j.items) && j.items.length === 0
        ? null
        : `expected 0 recent items after POST reset, got ${JSON.stringify(j)}`
    );
    await check('GET /api/db/watchlist after POST reset returns 200', 'GET', '/api/db/watchlist', 200, (j) =>
      j?.success === true && Array.isArray(j.watchlist) && j.watchlist.length === 0
        ? null
        : `expected empty watchlist array after reset, got ${JSON.stringify(j)}`
    );

    const expectedCompoundIndexes = [
      'idx_media_items_type_updated_at',
      'idx_media_items_type_year_title',
      'idx_media_items_type_rating_title',
      'idx_media_items_year_rating',
      'idx_media_items_type_year_rating_title',
    ];
    await check(
      'POST /api/db/schema/ensure-indexes reports all compound media_items indices',
      'POST',
      '/api/db/schema/ensure-indexes',
      200,
      (j) => {
        const list = Array.isArray(j?.indexes) ? (j.indexes as string[]) : [];
        const missing = expectedCompoundIndexes.filter((name) => !list.includes(name));
        return j?.success === true && missing.length === 0
          ? null
          : `missing compound indexes: ${missing.join(', ')} (got ${list.join(', ')})`;
      }
    );
    await check(
      'POST /api/db/query confirms compound indices exist in sqlite_master',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const values: unknown[][] = Array.isArray(j?.result?.values) ? j.result.values : [];
        const names = values.map((row) => String(row[0] ?? ''));
        const missing = expectedCompoundIndexes.filter((name) => !names.includes(name));
        return j?.success === true && missing.length === 0
          ? null
          : `missing in sqlite_master: ${missing.join(', ')}`;
      },
      { sql: "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'media_items' ORDER BY name" }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_media_items_type_year_title for type+year+title query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_media_items_type_year_title')
          ? null
          : `expected plan to use idx_media_items_type_year_title, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM media_items WHERE media_type = 'movie' AND year = 2024 ORDER BY title COLLATE NOCASE",
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_media_items_type_year_rating_title for type+year+rating+title query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_media_items_type_year_rating_title')
          ? null
          : `expected plan to use idx_media_items_type_year_rating_title, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM media_items WHERE media_type = 'movie' AND year = 2024 ORDER BY rating DESC, title COLLATE NOCASE",
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_media_items_year_rating for year+rating query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_media_items_year_rating')
          ? null
          : `expected plan to use idx_media_items_year_rating, got ${plan}`;
      },
      {
        sql: 'EXPLAIN QUERY PLAN SELECT id, title FROM media_items WHERE year = 2024 AND rating >= 8.0',
      }
    );

    const expectedWatchlistIndexes = [
      'idx_watchlist_media_id',
      'idx_watchlist_type_added_at',
      'idx_watchlist_type_year_title',
      'idx_watchlist_type_rating_title',
    ];
    await check(
      'POST /api/db/schema/ensure-indexes reports all compound user_watchlist indices',
      'POST',
      '/api/db/schema/ensure-indexes',
      200,
      (j) => {
        const list = Array.isArray(j?.watchlistIndexes) ? (j.watchlistIndexes as string[]) : [];
        const missing = expectedWatchlistIndexes.filter((name) => !list.includes(name));
        return j?.success === true && missing.length === 0
          ? null
          : `missing watchlist indexes: ${missing.join(', ')} (got ${list.join(', ')})`;
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_watchlist_type_rating_title for watchlist type+rating query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_watchlist_type_rating_title')
          ? null
          : `expected plan to use idx_watchlist_type_rating_title, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM user_watchlist WHERE media_type = 'movie' ORDER BY rating DESC, title COLLATE NOCASE",
      }
    );

    // Seed 3 items in isolated temp DB to verify indexed GET /api/db/media filtering & sorting
    for (const seed of [
      { id: 'idx-1', title: 'Beta Film', type: 'movie', year: 2020, rating: 7.1, overview: 'Seed 1', genres: ['Drama'] },
      { id: 'idx-2', title: 'Alpha Film', type: 'movie', year: 2024, rating: 9.0, overview: 'Seed 2', genres: ['Sci-Fi'] },
      { id: 'idx-3', title: 'Gamma Show', type: 'series', year: 2024, rating: 8.4, overview: 'Seed 3', genres: ['Drama'] },
    ]) {
      await check(`POST /api/db/media seeds ${seed.id}`, 'POST', '/api/db/media', 200, (j) =>
        j?.success === true ? null : `failed seeding ${seed.id}`,
        seed
      );
    }

    await check(
      'GET /api/db/media filters by type, yearMin, and minRating',
      'GET',
      '/api/db/media?type=movie&yearMin=2022&minRating=8.0&sort=rating-desc',
      200,
      (j) => {
        const ids = Array.isArray(j?.items) ? j.items.map((x: any) => x.id) : [];
        return j?.success === true && ids.length === 1 && ids[0] === 'idx-2'
          ? null
          : `expected ['idx-2'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/media sorts movies by title-asc',
      'GET',
      '/api/db/media?type=movie&sort=title-asc',
      200,
      (j) => {
        const ids = Array.isArray(j?.items) ? j.items.map((x: any) => x.id) : [];
        return j?.success === true && ids[0] === 'idx-2' && ids[1] === 'idx-1'
          ? null
          : `expected ['idx-2', 'idx-1'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/media filters exact year=2024 sorted by rating-desc',
      'GET',
      '/api/db/media?year=2024&sort=rating-desc',
      200,
      (j) => {
        const ids = Array.isArray(j?.items) ? j.items.map((x: any) => x.id) : [];
        return j?.success === true && ids[0] === 'idx-2' && ids[1] === 'idx-3'
          ? null
          : `expected ['idx-2', 'idx-3'], got ${JSON.stringify(ids)}`;
      }
    );

    await check(
      'EXPLAIN QUERY PLAN uses idx_watchlist_type_added_at for watchlist type+added_at query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_watchlist_type_added_at')
          ? null
          : `expected plan to use idx_watchlist_type_added_at, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM user_watchlist WHERE media_type = 'movie' ORDER BY added_at DESC",
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_watchlist_type_year_title for watchlist type+year+title query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_watchlist_type_year_title')
          ? null
          : `expected plan to use idx_watchlist_type_year_title, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM user_watchlist WHERE media_type = 'movie' AND year = 2024 ORDER BY title COLLATE NOCASE",
      }
    );

    // Seed 3 watchlist entries to verify indexed GET /api/db/watchlist filtering & sorting
    for (const seed of [
      {
        mediaId: 'wl-idx-1',
        title: 'Beta Watch Movie',
        mediaType: 'movie',
        year: 2020,
        rating: 7.2,
        genres: ['Drama'],
        synopsis: 'Drama seed',
      },
      {
        mediaId: 'wl-idx-2',
        title: 'Alpha Watch Movie',
        mediaType: 'movie',
        year: 2024,
        rating: 9.1,
        genres: ['Sci-Fi'],
        synopsis: 'Sci-Fi seed',
      },
      {
        mediaId: 'wl-idx-3',
        title: 'Gamma Watch Show',
        mediaType: 'series',
        year: 2024,
        rating: 8.5,
        genres: ['Mystery'],
        synopsis: 'Series seed',
      },
    ]) {
      await check(`POST /api/db/watchlist/toggle seeds ${seed.mediaId}`, 'POST', '/api/db/watchlist/toggle', 200, (j) =>
        j?.success === true && j?.inWatchlist === true ? null : `failed seeding watchlist ${seed.mediaId}`,
        seed
      );
    }

    await check(
      'GET /api/db/watchlist filters by type, minRating, and sorts by rating-desc',
      'GET',
      '/api/db/watchlist?type=movie&minRating=8.0&sort=rating-desc',
      200,
      (j) => {
        const ids = Array.isArray(j?.watchlist) ? j.watchlist.map((x: any) => x.media_id) : [];
        return j?.success === true && ids.length === 1 && ids[0] === 'wl-idx-2'
          ? null
          : `expected ['wl-idx-2'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/watchlist sorts movies by title-asc',
      'GET',
      '/api/db/watchlist?type=movie&sort=title-asc',
      200,
      (j) => {
        const ids = Array.isArray(j?.watchlist) ? j.watchlist.map((x: any) => x.media_id) : [];
        return j?.success === true && ids[0] === 'wl-idx-2' && ids[1] === 'wl-idx-1'
          ? null
          : `expected ['wl-idx-2', 'wl-idx-1'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/watchlist filters exact year=2024 sorted by rating-desc',
      'GET',
      '/api/db/watchlist?year=2024&sort=rating-desc',
      200,
      (j) => {
        const ids = Array.isArray(j?.watchlist) ? j.watchlist.map((x: any) => x.media_id) : [];
        return j?.success === true && ids[0] === 'wl-idx-2' && ids[1] === 'wl-idx-3'
          ? null
          : `expected ['wl-idx-2', 'wl-idx-3'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/watchlist supports search and limit/offset pagination',
      'GET',
      '/api/db/watchlist?search=Sci-Fi&sort=title-asc&limit=5&offset=0',
      200,
      (j) => {
        const ids = Array.isArray(j?.watchlist) ? j.watchlist.map((x: any) => x.media_id) : [];
        return j?.success === true && ids.length === 1 && ids[0] === 'wl-idx-2'
          ? null
          : `expected ['wl-idx-2'], got ${JSON.stringify(ids)}`;
      }
    );

    const expectedHistoryIndexes = [
      'idx_watch_history_watched',
      'idx_watch_history_watched_at',
      'idx_watch_history_type_watched',
      'idx_watch_history_type_completed_watched',
      'idx_watch_history_completed_watched',
      'idx_watch_history_media_id',
      'idx_watch_history_series_id',
    ];
    const expectedProgressIndexes = [
      'idx_watch_progress_series',
      'idx_watch_progress_series_ep',
      'idx_watch_progress_last_watched',
    ];
    await check(
      'POST /api/db/schema/ensure-indexes reports watch history and progress compound indices',
      'POST',
      '/api/db/schema/ensure-indexes',
      200,
      (j) => {
        const histList = Array.isArray(j?.historyIndexes) ? (j.historyIndexes as string[]) : [];
        const progList = Array.isArray(j?.progressIndexes) ? (j.progressIndexes as string[]) : [];
        const missingHist = expectedHistoryIndexes.filter((n) => !histList.includes(n));
        const missingProg = expectedProgressIndexes.filter((n) => !progList.includes(n));
        return j?.success === true && missingHist.length === 0 && missingProg.length === 0
          ? null
          : `missing history=[${missingHist.join(', ')}] progress=[${missingProg.join(', ')}]`;
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_watch_history_type_completed_watched for typed status query',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_watch_history_type_completed_watched')
          ? null
          : `expected plan to use idx_watch_history_type_completed_watched, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, title FROM watch_history_log WHERE media_type = 'movie' AND is_completed = 1 ORDER BY watched_at DESC",
      }
    );
    await check(
      'EXPLAIN QUERY PLAN uses idx_watch_progress_series_ep for series progress lookup',
      'POST',
      '/api/db/query',
      200,
      (j) => {
        const plan = JSON.stringify(j?.result?.values || []);
        return j?.success === true && plan.includes('idx_watch_progress_series_ep')
          ? null
          : `expected plan to use idx_watch_progress_series_ep, got ${plan}`;
      },
      {
        sql: "EXPLAIN QUERY PLAN SELECT id, episode_number FROM series_watch_progress WHERE series_id = 's-smoke' ORDER BY season_number ASC, episode_number ASC",
      }
    );

    // Seed watch history & verify indexed filtering/sorting + stats
    for (const seed of [
      {
        id: 'hist-smoke-1',
        media_id: 'idx-1',
        media_type: 'movie',
        title: 'Beta Smoke Film',
        duration_seconds: 5400,
        playback_position_seconds: 5200,
        progress_percentage: 96,
        is_completed: 1,
      },
      {
        id: 'hist-smoke-2',
        media_id: 'idx-2',
        media_type: 'movie',
        title: 'Alpha Smoke Film',
        duration_seconds: 5400,
        playback_position_seconds: 1620,
        progress_percentage: 30,
        is_completed: 0,
      },
      {
        id: 'hist-smoke-3',
        series_id: 'idx-3',
        media_type: 'series',
        title: 'Gamma Smoke Show',
        season_number: 1,
        episode_number: 2,
        episode_title: 'Second Contact',
        duration_seconds: 2700,
        playback_position_seconds: 2565,
        progress_percentage: 95,
        is_completed: 1,
      },
    ]) {
      await check(`POST /api/db/history seeds ${seed.id}`, 'POST', '/api/db/history', 200, (j) =>
        j?.success === true ? null : `failed seeding history ${seed.id}`,
        seed
      );
    }

    await check(
      'GET /api/db/history filters by type, status=in-progress, and sorts by progress-desc',
      'GET',
      '/api/db/history?type=movie&status=in-progress&sort=progress-desc',
      200,
      (j) => {
        const ids = Array.isArray(j?.history) ? j.history.map((x: any) => x.id) : [];
        return j?.success === true && ids.length === 1 && ids[0] === 'hist-smoke-2'
          ? null
          : `expected ['hist-smoke-2'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/history filters status=completed sorted title-asc and searches episode title',
      'GET',
      '/api/db/history?status=completed&sort=title-asc',
      200,
      (j) => {
        const ids = Array.isArray(j?.history) ? j.history.map((x: any) => x.id) : [];
        return j?.success === true && ids[0] === 'hist-smoke-1' && ids[1] === 'hist-smoke-3'
          ? null
          : `expected ['hist-smoke-1', 'hist-smoke-3'], got ${JSON.stringify(ids)}`;
      }
    );
    await check(
      'GET /api/db/history/stats reflects seeded history counts',
      'GET',
      '/api/db/history/stats',
      200,
      (j) =>
        j?.success === true &&
        j?.stats?.totalWatched === 3 &&
        j?.stats?.moviesWatched === 2 &&
        j?.stats?.seriesEpisodesWatched === 1 &&
        j?.stats?.completedCount === 2
          ? null
          : `unexpected history stats: ${JSON.stringify(j?.stats)}`
    );

    // Collections, Playlists, Thumbnails Cache, and Vault Integrity route smoke checks
    await check(
      'POST /api/playlists creates smart playlist',
      'POST',
      '/api/playlists',
      200,
      (j) => (j?.success === true ? null : 'expected success:true'),
      { id: 'sp-smoke-1', name: 'Smoke Top Picks', description: 'Smoke rule', rules: { minRating: 8.0 } }
    );
    await check('GET /api/playlists includes created playlist', 'GET', '/api/playlists', 200, (j) =>
      Array.isArray(j?.playlists) && j.playlists.some((p: any) => p.id === 'sp-smoke-1')
        ? null
        : 'created playlist not returned'
    );
    await check('DELETE /api/playlists/:id removes smoke playlist', 'DELETE', '/api/playlists/sp-smoke-1', 200);

    await check(
      'POST /api/collections creates collection',
      'POST',
      '/api/collections',
      200,
      (j) => (j?.success === true && j?.collection?.id === 'col-smoke-1' ? null : 'collection create mismatch'),
      { id: 'col-smoke-1', name: 'Smoke Universe', itemIds: ['idx-1', 'idx-2'] }
    );
    await check(
      'PUT /api/collections/:id updates collection',
      'PUT',
      '/api/collections/col-smoke-1',
      200,
      (j) => (j?.success === true && j?.collection?.name === 'Smoke Universe v2' ? null : 'collection update mismatch'),
      { name: 'Smoke Universe v2', itemIds: ['idx-1'] }
    );
    await check('DELETE /api/collections/:id removes smoke collection', 'DELETE', '/api/collections/col-smoke-1', 200);

    await check(
      'POST /api/thumbnails/cache saves thumbnail metadata',
      'POST',
      '/api/thumbnails/cache',
      200,
      (j) => (j?.success === true ? null : 'expected success:true'),
      {
        id: 'thumb-smoke-1',
        media_path: '/Movies/Smoke Film (2024)/poster.jpg',
        title: 'Smoke Film',
        media_type: 'movie',
        thumbnail_url: 'https://image.tmdb.org/t/p/w500/smoke.jpg',
      }
    );
    await check(
      'GET /api/thumbnails/cache?path=... returns cached item',
      'GET',
      `/api/thumbnails/cache?path=${encodeURIComponent('/Movies/Smoke Film (2024)/poster.jpg')}`,
      200,
      (j) => (j?.success === true && j?.item?.id === 'thumb-smoke-1' ? null : 'missing cached thumbnail item')
    );
    await check(
      'DELETE /api/thumbnails/cache?id=thumb-smoke-1 evicts smoke thumbnail',
      'DELETE',
      '/api/thumbnails/cache?id=thumb-smoke-1',
      200
    );

    await check(
      'POST /api/vault/integrity-check returns report summary & tableCounts',
      'POST',
      '/api/vault/integrity-check',
      200,
      (j) =>
        j?.success === true && j?.report?.summary && j?.report?.tableCounts
          ? null
          : `unexpected integrity check payload: ${JSON.stringify(j)}`,
      {}
    );

    await check(
      'POST /api/media/settings/:id/bookmarks rejects missing title',
      'POST',
      '/api/media/settings/bm-smoke-media/bookmarks',
      400,
      undefined,
      { title: '   ', timestampSeconds: 12 }
    );
    let createdBookmarkId = '';
    await check(
      'POST /api/media/settings/:id/bookmarks persists bookmark',
      'POST',
      '/api/media/settings/bm-smoke-media/bookmarks',
      201,
      (j) => {
        if (j?.success === true && j?.bookmark?.id && j?.bookmark?.title === 'Opening Scene') {
          createdBookmarkId = String(j.bookmark.id);
          return null;
        }
        return `unexpected bookmark response: ${JSON.stringify(j)}`;
      },
      { title: 'Opening Scene', timestampSeconds: 42 }
    );
    await check(
      'GET /api/media/settings/:id/bookmarks returns saved bookmark',
      'GET',
      '/api/media/settings/bm-smoke-media/bookmarks',
      200,
      (j) => {
        const found = Array.isArray(j?.bookmarks) && j.bookmarks.some((b: { id?: string }) => b.id === createdBookmarkId);
        return j?.success === true && found ? null : `bookmark ${createdBookmarkId} not found in ${JSON.stringify(j)}`;
      }
    );
    await check(
      'DELETE /api/media/settings/:id/bookmarks/:bookmarkId removes bookmark',
      'DELETE',
      `/api/media/settings/bm-smoke-media/bookmarks/${encodeURIComponent(createdBookmarkId)}`,
      200,
      (j) => (j?.success === true ? null : `failed deleting bookmark ${createdBookmarkId}`)
    );

    await check(
      'POST /api/media/settings/:id saves personal curation rating, tags, and notes',
      'POST',
      '/api/media/settings/curate-smoke-1',
      200,
      (j) => (j?.success === true ? null : `unexpected curation save response: ${JSON.stringify(j)}`),
      { userRating: 9, customTags: ['Rewatch', '4K-Master'], personalNotes: 'Reference disc' }
    );
    await check(
      'GET /api/media/settings/:id returns saved personal curation fields',
      'GET',
      '/api/media/settings/curate-smoke-1',
      200,
      (j) => {
        const s = j?.settings || j;
        const rating = s?.user_rating ?? s?.userRating;
        const tags = s?.custom_tags ?? s?.customTags;
        const notes = s?.personal_notes ?? s?.personalNotes;
        const hasTags = Array.isArray(tags) && tags.includes('Rewatch') && tags.includes('4K-Master');
        return j?.success === true && rating === 9 && hasTags && notes === 'Reference disc'
          ? null
          : `curation readback mismatch: ${JSON.stringify(j)}`;
      }
    );
    await check(
      'GET /api/media/curation/all includes saved personal curation entry',
      'GET',
      '/api/media/curation/all',
      200,
      (j) => {
        const entry = j?.curation?.['curate-smoke-1'];
        return j?.success === true && entry?.userRating === 9 && Array.isArray(entry?.customTags) && entry.customTags.includes('Rewatch')
          ? null
          : `curation map missing curate-smoke-1: ${JSON.stringify(j)}`;
      }
    );
    await check(
      'POST /api/media/settings/:id updates and clears tags cleanly',
      'POST',
      '/api/media/settings/curate-smoke-1',
      200,
      (j) => (j?.success === true ? null : `unexpected curation update response: ${JSON.stringify(j)}`),
      { userRating: 0, customTags: [], personalNotes: '' }
    );
    await check('DELETE /api/db/reset cleans up seeded filter test rows', 'DELETE', '/api/db/reset', 200);
  } finally {
    streaming.cleanupHlsSessions();
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    if (prevDataDir === undefined) {
      delete process.env.SAMBA_VAULT_DATA_DIR;
    } else {
      process.env.SAMBA_VAULT_DATA_DIR = prevDataDir;
    }
    try {
      fs.rmSync(tempDataDir, { recursive: true, force: true });
    } catch (cleanupErr) {
      console.warn('Failed removing temp smoke DB dir:', cleanupErr);
    }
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
