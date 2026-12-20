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
import type { MediaMetadata, SambaShareNode } from '../src/types';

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

  console.log(`\nUnit tests summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unit test runner failed:', err);
  process.exit(1);
});
