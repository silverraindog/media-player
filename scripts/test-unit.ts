import assert from 'node:assert/strict';
import { runPathSanitizerTests } from '../src/utils/pathSanitizer.test';
import { isReadOnlySql } from '../src/server/db/sqlGuard';
import { calculateMediaSizeBytes } from '../src/server/db/mediaSize';
import { createRafBatcher, createRafLatest } from '../src/utils/rafBatcher';
import {
  authorizeSqlWriteRequest,
  extractAdminTokenFromHeaders,
  timingSafeTokenEqual,
} from '../src/server/authGuard';
import {
  collectSubtitleEntriesFromTree,
  detectSubtitleLanguageFromName,
  matchMediaSubtitlesOnDisk,
} from '../src/utils/subtitleScanner';
import {
  escapeXml,
  generateMetadataFile,
  generateMovieNfo,
  generateMusicAlbumNfo,
  generateTvShowNfo,
} from '../src/utils/nfoGenerator';
import {
  attemptMountSambaShare,
  normalizePathRelativeToShareRoot,
  normalizeScannedRelativePath,
  resolveLocalMountPath,
  resolveSambaPathToLocalMount,
  runSambaNetworkProbe,
  triggerFileDownload,
  validateSambaPlaybackPath,
} from '../src/utils/tauriBridge';
import { generateId } from '../src/utils/idGenerator';
import {
  buildLocalFanartDataUri,
  buildLocalPosterDataUri,
  isPlaceholderArtworkUrl,
  resolvePosterUrl,
} from '../src/utils/artworkFallback';
import {
  countAllFiles,
  countTotalFilesInFolder,
  countTotalFoldersInFolder,
  getFolderPreviewFiles,
  getMountPathForConfig,
} from '../src/components/samba/sambaTreeUtils';
import { localDbFallback } from '../src/utils/localDatabaseFallback';
import {
  applyVaultStatePatch,
  buildVaultStatePatch,
  isVaultStatePatch,
  type VaultStateSections,
} from '../src/utils/vaultStateDiff';
import type { MediaMetadata, SambaConfig, SambaShareNode } from '../src/types';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL  ${name}: ${err?.message || err}`);
  }
}

async function main() {
  console.log('\n--- Running SambaVault Unit Tests ---\n');

  await test('pathSanitizer suite passes all assertions', () => {
    const res = runPathSanitizerTests();
    if (res.failed > 0) {
      const details = res.results
        .filter((r) => !r.passed)
        .map((r) => `${r.name}: expected=${JSON.stringify(r.expected)} actual=${JSON.stringify(r.actual)}`)
        .join('; ');
      throw new Error(`${res.failed} path sanitizer test(s) failed: ${details}`);
    }
    assert.ok(res.passed > 0, 'Expected at least 1 path sanitizer assertion');
  });

  await test('isReadOnlySql allows safe SELECT / WITH / EXPLAIN / VALUES queries', () => {
    assert.equal(isReadOnlySql('SELECT * FROM media_items LIMIT 10;'), true);
    assert.equal(isReadOnlySql('  -- comment\nSELECT 1'), true);
    assert.equal(isReadOnlySql('/* block */ WITH cte AS (SELECT 1) SELECT * FROM cte'), true);
    assert.equal(isReadOnlySql('EXPLAIN QUERY PLAN SELECT * FROM media_items'), true);
    assert.equal(isReadOnlySql('VALUES (1, 2, 3)'), true);
    assert.equal(isReadOnlySql("SELECT 'DELETE FROM media_items; DROP TABLE x' AS text"), true);
  });

  await test('isReadOnlySql allows read-only PRAGMAs and blocks mutating PRAGMAs', () => {
    assert.equal(isReadOnlySql('PRAGMA table_info(media_items)'), true);
    assert.equal(isReadOnlySql('PRAGMA quick_check'), true);
    assert.equal(isReadOnlySql('PRAGMA journal_mode = WAL'), false);
    assert.equal(isReadOnlySql('PRAGMA cache_size(1000)'), false);
  });

  await test('isReadOnlySql blocks writes, multi-statements, and unclosed comments/quotes', () => {
    assert.equal(isReadOnlySql('DELETE FROM media_items'), false);
    assert.equal(isReadOnlySql('INSERT INTO media_items VALUES (1)'), false);
    assert.equal(isReadOnlySql('UPDATE media_items SET title = "x"'), false);
    assert.equal(isReadOnlySql('DROP TABLE media_items'), false);
    assert.equal(isReadOnlySql('SELECT 1; DROP TABLE media_items'), false);
    assert.equal(isReadOnlySql('WITH cte AS (SELECT 1) DELETE FROM media_items'), false);
    assert.equal(isReadOnlySql("SELECT 'unterminated"), false);
    assert.equal(isReadOnlySql('/* unterminated comment SELECT 1'), false);
    assert.equal(isReadOnlySql(''), false);
  });

  await test('authorizeSqlWriteRequest enforces ENABLE_SQL_WRITES and constant-time ADMIN_API_TOKEN', () => {
    assert.equal(timingSafeTokenEqual('secret-123', 'secret-123'), true);
    assert.equal(timingSafeTokenEqual('secret-123', 'secret-124'), false);
    assert.equal(timingSafeTokenEqual('', 'secret-123'), false);

    assert.equal(extractAdminTokenFromHeaders({ 'x-admin-token': ' tok-1 ' }), 'tok-1');
    assert.equal(extractAdminTokenFromHeaders({ authorization: 'Bearer tok-2' }), 'tok-2');
    assert.equal(extractAdminTokenFromHeaders({ authorization: 'Basic abc' }), '');

    assert.equal(
      authorizeSqlWriteRequest({ 'x-admin-token': 'tok' }, { ENABLE_SQL_WRITES: 'false', ADMIN_API_TOKEN: 'tok' } as any).authorized,
      false
    );
    assert.equal(
      authorizeSqlWriteRequest({ 'x-admin-token': 'tok' }, { ENABLE_SQL_WRITES: 'true', ADMIN_API_TOKEN: '' } as any).authorized,
      false
    );
    assert.equal(
      authorizeSqlWriteRequest({ 'x-admin-token': 'wrong' }, { ENABLE_SQL_WRITES: 'true', ADMIN_API_TOKEN: 'tok' } as any).authorized,
      false
    );
    assert.equal(
      authorizeSqlWriteRequest({ 'x-admin-token': 'tok' }, { ENABLE_SQL_WRITES: 'true', ADMIN_API_TOKEN: 'tok' } as any).authorized,
      true
    );
    assert.equal(
      authorizeSqlWriteRequest({ authorization: 'Bearer tok' }, { ENABLE_SQL_WRITES: 'true', ADMIN_API_TOKEN: 'tok' } as any).authorized,
      true
    );
  });

  await test('subtitleScanner detects languages, collects tree entries, and matches media on disk', () => {
    assert.equal(detectSubtitleLanguageFromName('Dune.2021.en.srt'), 'English (.srt)');
    assert.equal(detectSubtitleLanguageFromName('Amelie.fra.vtt'), 'French (.vtt)');
    assert.equal(detectSubtitleLanguageFromName('subs.ass'), 'Local (.ass)');

    const tree: SambaShareNode[] = [
      {
        id: 'movies-folder',
        name: 'Movies',
        path: 'Movies',
        type: 'folder',
        children: [
          {
            id: 'dune-folder',
            name: 'Dune (2021)',
            path: 'Movies/Dune (2021)',
            type: 'folder',
            subtitleFiles: ['Dune (2021).eng.srt'],
            children: [
              {
                id: 'dune-mkv',
                name: 'Dune (2021).mkv',
                path: 'Movies/Dune (2021)/Dune (2021).mkv',
                type: 'file',
              },
            ],
          },
          {
            id: 'orphan-sub',
            name: 'Arrival.es.vtt',
            path: 'Movies/Arrival.es.vtt',
            type: 'file',
          },
        ],
      },
    ];

    const entries = collectSubtitleEntriesFromTree(tree);
    assert.equal(entries.length, 2);

    const media: MediaMetadata[] = [
      {
        id: 'm1',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: '',
        genres: [],
        rating: 8.1,
        posterUrl: '',
        fanartUrl: '',
        folderPath: 'Movies/Dune (2021)',
      },
      {
        id: 'm2',
        title: 'Arrival',
        type: 'movie',
        year: 2016,
        overview: '',
        genres: [],
        rating: 8.0,
        posterUrl: '',
        fanartUrl: '',
        folderPath: 'Movies/Arrival (2016)',
      },
      {
        id: 'm3',
        title: 'Unmatched Film',
        type: 'movie',
        year: 2022,
        overview: '',
        genres: [],
        rating: 7.0,
        posterUrl: '',
        fanartUrl: '',
        folderPath: 'Movies/Unmatched Film',
      },
    ];

    const scanResults = matchMediaSubtitlesOnDisk(media, tree);
    assert.equal(scanResults[0].status, 'found');
    assert.equal(scanResults[0].languageSummary, 'English (.srt)');
    assert.equal(scanResults[1].status, 'found');
    assert.equal(scanResults[1].languageSummary, 'Spanish (.vtt)');
    assert.equal(scanResults[2].status, 'missing');
    assert.equal(scanResults[2].languageSummary, 'No local subtitle file');
  });

  await test('calculateMediaSizeBytes respects explicit file_size_bytes and raw_data', () => {
    assert.equal(
      calculateMediaSizeBytes({ media_type: 'movie', title: 'Any', file_size_bytes: 123456 }),
      123456
    );
    assert.equal(
      calculateMediaSizeBytes({
        media_type: 'movie',
        title: 'Any',
        raw_data: JSON.stringify({ fileSizeBytes: 987654 }),
      }),
      987654
    );
    assert.equal(
      calculateMediaSizeBytes({
        media_type: 'series',
        title: 'Custom Show',
        raw_data: JSON.stringify({ seasons: [{ episodes: [1, 2, 3] }, { episodeCount: 2 }] }),
      }),
      5 * 2900000000
    );
  });

  await test('calculateMediaSizeBytes falls back safely on malformed JSON and unknown titles', () => {
    const origWarn = console.warn;
    let warned = false;
    console.warn = () => {
      warned = true;
    };
    try {
      const size = calculateMediaSizeBytes({
        media_type: 'album',
        title: 'Unknown LP',
        raw_data: '{bad json',
      });
      assert.equal(size, 880000000);
      assert.equal(warned, true, 'Expected warning log on malformed raw_data JSON');
    } finally {
      console.warn = origWarn;
    }
    assert.equal(calculateMediaSizeBytes({ media_type: 'movie', title: 'Dune' }), 24800000000);
    assert.equal(calculateMediaSizeBytes({ media_type: 'series', title: 'Severance' }), 12800000000);
  });

  await test('createRafBatcher buffers, flushes, and cancels cleanly', () => {
    const flushes: number[][] = [];
    const batcher = createRafBatcher<number>((batch) => flushes.push(batch));

    batcher.push(1);
    batcher.pushMany([2, 3]);
    assert.equal(batcher.pendingCount(), 3);

    batcher.flushNow();
    assert.equal(batcher.pendingCount(), 0);
    assert.deepEqual(flushes, [[1, 2, 3]]);

    batcher.push(99);
    batcher.cancel();
    assert.equal(batcher.pendingCount(), 0);
    batcher.flushNow();
    assert.deepEqual(flushes, [[1, 2, 3]]);
  });

  await test('createRafLatest coalesces rapid updates to the latest value', () => {
    const seen: string[] = [];
    const latest = createRafLatest<string>((val) => seen.push(val));

    latest.schedule('first');
    latest.schedule('second');
    latest.schedule('final');
    latest.flushNow();
    assert.deepEqual(seen, ['final']);

    latest.schedule('discarded');
    latest.cancel();
    latest.flushNow();
    assert.deepEqual(seen, ['final']);
  });

  await test('nfoGenerator escapes XML and omits unknown IDs, votes, studios, and labels', () => {
    assert.equal(escapeXml(`A & B <"C"> 'D'`), 'A &amp; B &lt;&quot;C&quot;&gt; &apos;D&apos;');

    const minimalMovie: MediaMetadata = {
      id: 'mov-1',
      title: 'Dune & Friends <2>',
      type: 'movie',
      year: 2021,
      overview: 'Desert planet <epic>',
      genres: ['Sci-Fi & Fantasy'],
      rating: 8.34,
      posterUrl: 'https://example.com/poster.jpg',
      fanartUrl: 'https://example.com/fanart.jpg',
    };
    const minimalMovieNfo = generateMovieNfo(minimalMovie);
    assert.match(minimalMovieNfo, /<title>Dune &amp; Friends &lt;2&gt;<\/title>/);
    assert.match(minimalMovieNfo, /<rating>8\.3<\/rating>/);
    assert.equal(minimalMovieNfo.includes('<votes>'), false);
    assert.equal(minimalMovieNfo.includes('<id>'), false);
    assert.equal(minimalMovieNfo.includes('<tmdbid>'), false);
    assert.equal(minimalMovieNfo.includes('<studio>'), false);

    const richMovieNfo = generateMetadataFile({
      ...minimalMovie,
      votes: 4200,
      imdbId: 'tt1160419',
      tmdbId: '438631',
      studio: 'Legendary & Co',
    });
    assert.match(richMovieNfo, /<votes>4200<\/votes>/);
    assert.match(richMovieNfo, /<id>tt1160419<\/id>/);
    assert.match(richMovieNfo, /<tmdbid>438631<\/tmdbid>/);
    assert.match(richMovieNfo, /<studio>Legendary &amp; Co<\/studio>/);

    const minimalShowNfo = generateTvShowNfo({
      ...minimalMovie,
      type: 'series',
    });
    assert.equal(minimalShowNfo.includes('<imdbid>'), false);
    assert.equal(minimalShowNfo.includes('<studio>'), false);

    const minimalAlbumNfo = generateMusicAlbumNfo({
      ...minimalMovie,
      type: 'album',
    });
    assert.equal(minimalAlbumNfo.includes('<label>'), false);
    assert.equal(minimalAlbumNfo.includes('<musicbrainzalbumid>'), false);

    const richAlbumNfo = generateMetadataFile({
      ...minimalMovie,
      type: 'album',
      recordLabel: 'Warp <Records>',
      musicBrainzId: 'mbid-1234',
    });
    assert.match(richAlbumNfo, /<label>Warp &lt;Records&gt;<\/label>/);
    assert.match(richAlbumNfo, /<musicbrainzalbumid>mbid-1234<\/musicbrainzalbumid>/);
  });

  await test('tauriBridge mount & probe return honest TAURI_UNAVAILABLE results in browser/Node mode', async () => {
    const mountRes = await attemptMountSambaShare({
      server: '192.168.1.50',
      share: 'media',
    });
    assert.equal(mountRes.success, false);
    assert.equal(mountRes.stderr, 'TAURI_UNAVAILABLE');
    assert.match(mountRes.message, /native desktop runtime/i);

    const probeRes = await runSambaNetworkProbe('192.168.1.50', 'media');
    assert.equal(probeRes.success, false);
    assert.match(probeRes.output, /desktop app mode/i);
  });

  await test('tauriBridge path normalization and validation helpers handle SMB, mount, and proxy paths', () => {
    assert.equal(normalizeScannedRelativePath('///Movies/Dune.mkv'), 'Movies/Dune.mkv');

    assert.equal(
      resolveLocalMountPath('smb://192.168.1.10/media/Movies/Dune.mkv', 'media'),
      '/Volumes/media/Movies/Dune.mkv'
    );
    assert.equal(
      resolveLocalMountPath('/api/samba/stream?path=%2FVolumes%2Fmedia%2FSeries%2FEp1.mkv', 'media'),
      '/Volumes/media/Series/Ep1.mkv'
    );
    assert.equal(
      resolveLocalMountPath('https://cdn.example.com/video.mp4', 'media'),
      'https://cdn.example.com/video.mp4'
    );

    assert.equal(
      normalizePathRelativeToShareRoot('/Volumes/media/Shows/Severance/S01E01.mkv', '/Volumes/media/Shows'),
      'Shows/Severance/S01E01.mkv'
    );

    const mapped = resolveSambaPathToLocalMount('smb://nas/media/Movies/Heat.mkv', '/Volumes/media', 'media');
    assert.equal(mapped.resolvedLocalPath, '/Volumes/media/Movies/Heat.mkv');
    assert.equal(mapped.hasMappingMismatch, true);

    assert.equal(validateSambaPlaybackPath('').valid, false);
    assert.equal(validateSambaPlaybackPath('/api/samba/stream?path=x').protocol, 'http');
    assert.equal(validateSambaPlaybackPath('smb://nas/media/a.mkv').protocol, 'smb');
    assert.equal(validateSambaPlaybackPath('Movies/Dune.mkv', { share: 'vault' }).valid, true);
  });

  await test('triggerFileDownload returns honest error outside desktop runtime without simulating delay', async () => {
    const start = Date.now();
    const state = await triggerFileDownload('/Volumes/media/Movies/Dune.mkv', 'Dune.mkv');
    const elapsed = Date.now() - start;
    assert.equal(state, 'error');
    assert.ok(elapsed < 500, `Expected immediate honest error, took ${elapsed}ms`);
  });

  await test('generateId returns unique non-empty identifiers with optional prefix', () => {
    const bare = generateId();
    assert.ok(bare.length > 0);
    const a = generateId('hist');
    const b = generateId('hist');
    assert.match(a, /^hist-.+/);
    assert.match(b, /^hist-.+/);
    assert.notEqual(a, b);
  });

  await test('artworkFallback generates local SVG data URIs and detects placeholder URLs', () => {
    const poster = buildLocalPosterDataUri('Dune <2021> & Beyond', 'movie');
    assert.ok(poster.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.ok(decodeURIComponent(poster).includes('MOVIE'));
    assert.ok(decodeURIComponent(poster).includes('Dune &lt;2021&gt; &amp; Beyond'));

    const fanart = buildLocalFanartDataUri('Severance', 'series');
    assert.ok(fanart.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.ok(decodeURIComponent(fanart).includes('Severance'));

    assert.equal(isPlaceholderArtworkUrl(''), true);
    assert.equal(isPlaceholderArtworkUrl(null), true);
    assert.equal(isPlaceholderArtworkUrl('https://images.unsplash.com/photo-123'), true);
    assert.equal(isPlaceholderArtworkUrl(poster), true);
    assert.equal(isPlaceholderArtworkUrl('https://cdn.example.com/poster.jpg'), false);

    assert.equal(
      resolvePosterUrl('https://cdn.example.com/poster.jpg', 'Dune', 'movie'),
      'https://cdn.example.com/poster.jpg'
    );
    assert.ok(
      resolvePosterUrl('https://images.unsplash.com/photo-123', 'Dune', 'movie').startsWith('data:image/svg+xml;charset=utf-8,')
    );
    assert.ok(
      resolvePosterUrl(undefined, 'Album', 'album').startsWith('data:image/svg+xml;charset=utf-8,')
    );
  });

  await test('sambaTreeUtils resolves mount paths, counts files/folders, and caps folder previews at 5', () => {
    const config: SambaConfig = {
      server: '192.168.1.10',
      share: 'media',
      username: 'guest',
      mountPath: '/Volumes/nas_media/',
    };
    assert.equal(
      getMountPathForConfig('smb://192.168.1.10/media/Movies/Dune.mkv', config),
      '/Volumes/nas_media/Movies/Dune.mkv'
    );
    assert.equal(
      getMountPathForConfig('/mnt/media/Series/Show/S01E01.mkv', config),
      '/Volumes/nas_media/Series/Show/S01E01.mkv'
    );

    const rootNode: SambaShareNode = {
      id: 'root',
      name: 'Movies',
      path: 'Movies',
      type: 'folder',
      children: [
        { id: 'f1', name: 'A.mkv', path: 'Movies/A.mkv', type: 'file', size: '1 GB' },
        {
          id: 'sub1',
          name: 'Trilogy',
          path: 'Movies/Trilogy',
          type: 'folder',
          children: [
            { id: 'f2', name: 'B.mp4', path: 'Movies/Trilogy/B.mp4', type: 'file' },
            { id: 'f3', name: 'C.srt', path: 'Movies/Trilogy/C.srt', type: 'file' },
            { id: 'f4', name: 'D.nfo', path: 'Movies/Trilogy/D.nfo', type: 'file' },
            { id: 'f5', name: 'E.jpg', path: 'Movies/Trilogy/E.jpg', type: 'file' },
            { id: 'f6', name: 'F.mkv', path: 'Movies/Trilogy/F.mkv', type: 'file' },
          ],
        },
        { id: 'sub2', name: 'Empty', path: 'Movies/Empty', type: 'folder', children: [] },
      ],
    };

    assert.equal(countAllFiles([rootNode]), 6);
    assert.equal(countTotalFilesInFolder(rootNode), 6);
    assert.equal(countTotalFoldersInFolder(rootNode), 2);
    const previews = getFolderPreviewFiles(rootNode);
    assert.equal(previews.length, 5);
    assert.equal(previews[0].name, 'A.mkv');
    assert.equal(previews[0].ext, 'mkv');
  });

  await test('localDbFallback returns honest HTTP 503 offline errors for all server-only API routes', async () => {
    for (const [url, method] of [
      ['/api/samba/sync-scan', 'POST'],
      ['/api/samba/batch-verify', 'POST'],
      ['/api/vault/stats', 'GET'],
      ['/api/metadata/categorize', 'POST'],
      ['/api/samba/whoami', 'GET'],
      ['/api/samba/who-am-i', 'GET'],
      ['/api/samba/user-info', 'GET'],
      ['/api/samba/scan-volume', 'POST'],
      ['/api/samba/scan', 'POST'],
      ['/api/samba/quick-scan', 'POST'],
      ['/api/samba/network-diagnostics', 'GET'],
      ['/api/unknown-route', 'GET'],
    ] as const) {
      const response = localDbFallback.handleDbRequestFallback(url, method);
      assert.ok(response, `Expected fallback Response for ${method} ${url}`);
      assert.equal(response.status, 503, `Expected 503 for ${method} ${url}`);
      const payload = await response.json();
      assert.equal(payload.success, false, `Expected success=false for ${url}`);
      assert.equal(payload.offline, true, `Expected offline=true for ${url}`);
      assert.equal(typeof payload.error, 'string', `Expected error string for ${url}`);
      assert.ok(payload.error.length > 0, `Expected non-empty error for ${url}`);

      if (url === '/api/samba/network-diagnostics') {
        assert.equal(payload.isMounted, false);
        assert.equal(payload.smbVersion, 'Unknown');
      }
    }

    assert.equal(localDbFallback.handleDbRequestFallback('/not-an-api-path', 'GET'), null);
  });

  await test('vaultStateDiff detects, builds, and applies incremental state patches accurately', () => {
    assert.equal(isVaultStatePatch(null), false);
    assert.equal(isVaultStatePatch({ mediaLibrary: [] }), false);
    assert.equal(isVaultStatePatch({ __incremental: true }), true);

    const prev: VaultStateSections = {
      mediaLibrary: [
        { id: 'm1', title: 'Dune', year: 2021, localBlobUrl: 'blob:http://localhost/old' },
        { id: 'm2', title: 'Arrival', year: 2016 },
      ],
      sambaConfig: { server: '192.168.1.10', share: 'media', username: 'guest' },
      removedMediaIds: ['old-1'],
      syncLogs: [{ id: 'log-1', title: 'Init' }],
    };

    // Identical state produces null patch
    assert.equal(buildVaultStatePatch(prev, prev), null);

    const next: VaultStateSections = {
      mediaLibrary: [
        { id: 'm3', title: 'Heat', year: 1995, nfoContent: '<movie />' },
        { id: 'm1', title: 'Dune: Part One', year: 2021 },
      ],
      sambaConfig: { server: '192.168.1.20', share: 'media' },
      removedMediaIds: ['old-1', 'm2'],
      syncLogs: [
        { id: 'log-2', title: 'Synced' },
        { id: 'log-1', title: 'Init' },
      ],
    };

    const patch = buildVaultStatePatch(next, prev);
    assert.ok(patch, 'Expected incremental patch for modified state');
    assert.equal(isVaultStatePatch(patch), true);
    assert.ok(patch.mediaLibraryDelta);
    assert.deepEqual(patch.mediaLibraryDelta.removedIds, ['m2']);
    assert.deepEqual(patch.sambaConfigPatch?.deletedKeys, ['username']);
    assert.equal(patch.sambaConfigPatch?.set?.server, '192.168.1.20');

    const applied = applyVaultStatePatch(prev, patch);
    assert.deepEqual(
      (applied.mediaLibrary || []).map((m: any) => m.id),
      ['m3', 'm1']
    );
    assert.equal((applied.mediaLibrary || [])[1].title, 'Dune: Part One');
    assert.equal('nfoContent' in (applied.mediaLibrary || [])[0], false);
    assert.equal(applied.sambaConfig?.server, '192.168.1.20');
    assert.equal('username' in (applied.sambaConfig || {}), false);
    assert.deepEqual(applied.removedMediaIds, ['old-1', 'm2']);
    assert.deepEqual(
      (applied.syncLogs || []).map((l: any) => l.id),
      ['log-2', 'log-1']
    );
  });

  console.log(`\nUnit tests summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unit test runner failed:', err);
  process.exit(1);
});
