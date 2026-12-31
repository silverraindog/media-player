import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { createMediaRepo } from '../src/server/db/mediaRepo';
import { createHistoryRepo } from '../src/server/db/historyRepo';
import { createCollectionsRepo } from '../src/server/db/collectionsRepo';
import { createThumbnailRepo } from '../src/server/db/thumbnailRepo';
import { createBookmarksRepo } from '../src/server/db/bookmarksRepo';
import { createIntegrityService } from '../src/server/db/integrityService';
import { extractVideoHdrInfo } from '../src/server/mediaTranscoder';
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
  hasRealArtworkUrl,
  isLegacyStockArtworkUrl,
  isPlaceholderArtworkUrl,
  resolvePosterUrl,
} from '../src/utils/artworkFallback';
import { computeDeterministicJitterMs } from '../src/utils/metadataCategorizer';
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
import {
  detectMediaType,
  extractEpisodeInfoFromFilename,
  extractResolution,
  extractSeasonNumberFromPath,
  findUnimportedUnsortedNodes,
  parseTitleAndYear,
} from '../src/utils/mediaExtractor';
import {
  buildUnifiedCollections,
  extractCollectionFromPath,
} from '../src/utils/collections';
import {
  autoFixNfoXmlSyntax,
  insertAllMissingTagsIntoXml,
  insertMissingTagIntoXml,
  validateNfoXmlContent,
} from '../src/utils/nfoXmlHelpers';
import {
  clearOfflineCacheActive,
  dismissOfflineBanner,
  getOfflineStatusSnapshot,
  subscribeOfflineStatus,
} from '../src/utils/offlineStatusStore';
import {
  extractCommandPaletteTracks,
  filterCommandPaletteItems,
  scoreFuzzyMatch,
} from '../src/utils/commandPaletteSearch';
import { auditMediaLibrary } from '../src/utils/libraryAudit';
import {
  applyBatchEnrichResults,
  buildBatchEnrichRequestItems,
  cleanStaleBlobUrlsFromItem,
  cleanStaleBlobUrlsFromLibrary,
  mergeDuplicateMediaEntries,
} from '../src/utils/libraryMergeCleanup';
import {
  BUILTIN_EQ_PRESETS,
  clampEqSettings,
  DEFAULT_EQ_SETTINGS,
  deleteCustomEqPreset,
  hasActiveCustomEq,
  loadCustomEqPresets,
  loadSavedEqSettings,
  saveCustomEqPreset,
  saveEqSettings,
} from '../src/utils/playerAudioPreferences';
import {
  buildTrackQueueOrder,
  cycleRepeatMode,
  getNextQueuePosition,
  getPreviousQueuePosition,
  loadMusicQueuePrefs,
  pickRandomTrackIndex,
  saveMusicQueuePrefs,
  sortAlbumTracks,
} from '../src/utils/musicQueueHelpers';
import {
  applySubtitleOffsetToTrack,
  clampSubtitleOffsetMs,
  formatSubtitleOffsetSeconds,
  MAX_SUBTITLE_OFFSET_MS,
  MIN_SUBTITLE_OFFSET_MS,
  type CueWithOriginals,
} from '../src/utils/subtitleSyncHelpers';
import type {
  LibraryDistributionStatsResponse,
  MediaCollection,
  MediaMetadata,
  SambaConfig,
  SambaShareNode,
  WatchHistoryItem,
  WatchlistItem,
} from '../src/types';
import {
  computeWatchProgressPayload,
  findResumeHistoryEntry,
  formatResumeTimestamp,
  resolveEpisodeFromHistory,
  shouldAutoResume,
} from '../src/utils/playbackResumeHelpers';
import {
  convertSrtToVtt,
  formatSleepTimerRemaining,
  isSrtContent,
  isVttContent,
  parseSubtitleFileToVtt,
} from '../src/utils/srtToVtt';
import {
  evaluateSmartCollection,
  formatSmartRuleSummary,
  loadSmartCollections,
  saveSmartCollections,
} from '../src/utils/smartCollectionRules';
import { buildWatchlistCsv, buildWatchlistJson } from '../src/utils/watchlistExport';
import {
  buildNfoBatchZipBlob,
  buildNfoEntryPath,
  sanitizeArchiveEntryName,
} from '../src/utils/nfoBatchExport';
import JSZip from 'jszip';
import {
  clampPlaybackSpeed,
  formatPlaybackSpeed,
  PLAYBACK_SPEED_MAX,
  PLAYBACK_SPEED_MIN,
  stepPlaybackSpeed,
} from '../src/utils/playbackSpeedHelpers';
import {
  addTrackToPlaylist,
  buildCustomPlaylistM3u,
  createCustomAudioPlaylist,
  moveTrackInPlaylist,
  removeTrackFromPlaylist,
} from '../src/utils/musicPlaylists';
import { buildContinueWatchingList } from '../src/utils/continueWatching';
import {
  buildLibraryStatsCsv,
  buildLibraryStatsReportJson,
  extractCodecAndHdrDistribution,
} from '../src/utils/libraryStatsExport';
import {
  buildScreenshotFilename,
  EMPTY_AB_LOOP,
  formatAbTimestamp,
  setAbPointA,
  setAbPointB,
  shouldLoopSeek,
} from '../src/utils/abLoopAndCapture';
import {
  buildFilterPreset,
  BUILT_IN_FILTER_PRESETS,
  clampUserRating,
  normalizeCustomTags,
  sanitizePersonalNotes,
} from '../src/utils/mediaCurationHelpers';
import { rankSimilarMedia } from '../src/utils/similarMediaHelpers';
import { buildWatchActivitySummary } from '../src/utils/watchActivityStats';
import {
  buildSubtitleCueCss,
  normalizeSubtitleAppearance,
} from '../src/utils/subtitleAppearance';
import {
  computeSeekTarget,
  normalizeSkipIntervalSeconds,
  SKIP_INTRO_SECONDS,
} from '../src/utils/playbackSkipHelpers';
import {
  buildLyricsTrackKey,
  findActiveLyricIndex,
  formatLyricTimestamp,
  parseLrcLyrics,
} from '../src/utils/lrcParser';
import {
  computeScanDiffReport,
  extractScanItemPaths,
} from '../src/utils/scanDiffReport';
import {
  buildSelectiveRestorePayload,
  parseBackupFileContent,
} from '../src/utils/backupRestorePreview';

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
    assert.equal((applied.sambaConfig as Record<string, unknown> | undefined)?.server, '192.168.1.20');
    assert.equal('username' in (applied.sambaConfig || {}), false);
    assert.deepEqual(applied.removedMediaIds, ['old-1', 'm2']);
    assert.deepEqual(
      (applied.syncLogs || []).map((l: any) => l.id),
      ['log-2', 'log-1']
    );
  });

  await test('mediaExtractor parses titles, seasons, episodes, resolution, and unsorted nodes accurately', () => {
    const parsedMovie = parseTitleAndYear('Arrival (2016) [1080p] BluRay x264.mkv');
    assert.equal(parsedMovie.title, 'Arrival');
    assert.equal(parsedMovie.year, 2016);

    const parsedSeries = parseTitleAndYear('Severance.S02E03.1080p.WEB-DL.mkv');
    assert.equal(parsedSeries.title, 'Severance');
    assert.equal(parsedSeries.season, 2);
    assert.equal(parsedSeries.episode, 3);

    assert.equal(extractSeasonNumberFromPath('/Volumes/media/Shows/Severance/Season 02/S02E01.mkv'), 2);
    assert.equal(extractSeasonNumberFromPath('/Volumes/media/Shows/Severance/Specials/Bonus.mkv'), 0);

    const epInfo = extractEpisodeInfoFromFilename('Severance.S02E03.Who.Is.Alive.1080p.mkv', 1);
    assert.deepEqual(epInfo, { season: 2, episode: 3, episodeTitle: 'Who Is Alive' });

    assert.equal(detectMediaType('Music/Album/01 - Track.flac'), 'album');
    assert.equal(detectMediaType('Shows/Severance/S01E01.mkv'), 'series');
    assert.equal(detectMediaType('Movies/Heat (1995)/Heat.mkv'), 'movie');
    assert.equal(extractResolution('Movie.2160p.HDR.mkv'), '4K');
    assert.equal(extractResolution('Show.S01E01.1080p.WEB-DL.mkv'), '1080p');

    const tree: SambaShareNode[] = [
      {
        id: 'unsorted',
        name: 'Unsorted',
        path: 'Unsorted',
        type: 'folder',
        children: [
          { id: 'u1', name: 'New.Film.2024.mkv', path: 'Unsorted/New.Film.2024.mkv', type: 'file' },
          { id: 'u2', name: 'Known.Film.2023.mkv', path: 'Unsorted/Known.Film.2023.mkv', type: 'file' },
          { id: 'u3', name: 'notes.txt', path: 'Unsorted/notes.txt', type: 'file' },
        ],
      },
    ];
    const existing: MediaMetadata[] = [
      {
        id: 'known-1',
        title: 'Known Film',
        type: 'movie',
        year: 2023,
        overview: '',
        genres: [],
        rating: 7.5,
        posterUrl: '',
        fanartUrl: '',
        path: 'Unsorted/Known.Film.2023.mkv',
      },
    ];
    const unimported = findUnimportedUnsortedNodes(tree, existing);
    assert.deepEqual(unimported.folderPaths, ['Unsorted']);
    assert.equal(unimported.fileNodes.length, 1);
    assert.equal(unimported.fileNodes[0].node.name, 'New.Film.2024.mkv');
  });

  await test('buildUnifiedCollections merges custom and folder collections, honors exclusions, and classifies formats', () => {
    assert.deepEqual(
      extractCollectionFromPath('/Volumes/media/Franchises/MCU/Iron Man (2008)/Iron Man.mkv'),
      { name: 'MCU', matchedRootPath: '/Volumes/media/Franchises/MCU', matchedRootSegment: 'Franchises' }
    );
    assert.deepEqual(
      extractCollectionFromPath('collections/Dune/Dune.2021.mkv'),
      { name: 'Dune', matchedRootPath: 'collections/Dune', matchedRootSegment: 'collections' }
    );

    const library: MediaMetadata[] = [
      {
        id: 'm1',
        title: 'Iron Man',
        type: 'movie',
        year: 2008,
        overview: 'Armor hero.',
        genres: ['Action'],
        rating: 7.9,
        posterUrl: 'https://cdn.example.com/im.jpg',
        fanartUrl: '',
        folderPath: 'Franchises/MCU/Iron Man (2008)',
      },
      {
        id: 's1',
        title: 'Loki',
        type: 'series',
        year: 2021,
        overview: 'Multiverse.',
        genres: ['Sci-Fi'],
        rating: 8.2,
        posterUrl: 'https://cdn.example.com/loki.jpg',
        fanartUrl: '',
        folderPath: 'Franchises/MCU/Loki',
      },
      {
        id: 'a1',
        title: 'MCU Soundtrack',
        type: 'album',
        year: 2019,
        overview: 'Score.',
        genres: ['Soundtrack'],
        rating: 8.0,
        posterUrl: '',
        fanartUrl: '',
      },
    ];

    const custom: MediaCollection[] = [
      {
        id: 'col-mcu',
        name: 'MCU',
        description: 'Marvel Cinematic Universe',
        source: 'custom',
        itemIds: ['m1', 'a1'],
        excludedItemIds: ['s1'],
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const unified = buildUnifiedCollections(library, custom);
    assert.equal(unified.length, 1);
    const mcu = unified[0];
    assert.equal(mcu.source, 'hybrid');
    assert.equal(mcu.movies.length, 1);
    assert.equal(mcu.music.length, 1);
    assert.equal(mcu.series.length, 0, 'Expected excluded series s1 to stay excluded');
    assert.equal(mcu.items.length, 2);
  });

  await test('nfoXmlHelpers validates syntax, detects missing Kodi tags, inserts tags, and auto-fixes XML', () => {
    const emptyRes = validateNfoXmlContent('   ');
    assert.equal(emptyRes.isValid, false);
    assert.equal(emptyRes.errors[0].message, 'XML document is empty');

    const badXml = `<movie>\n  <title>Dune & Friends</title>\n  <plot>Sand planet.\n</movie>`;
    const badRes = validateNfoXmlContent(badXml);
    assert.equal(badRes.isValid, false);
    assert.ok(badRes.errors.some((e) => e.message.includes("Unescaped '&'")));
    assert.ok(badRes.errors.some((e) => e.message.includes('Mismatched closing tag')));

    const fixedAmp = autoFixNfoXmlSyntax(`<movie>\n  <title>Dune & Friends</title>\n</movie>`);
    assert.ok(fixedAmp.startsWith('<?xml version="1.0"'));
    assert.ok(fixedAmp.includes('<title>Dune &amp; Friends</title>'));

    const validSparseRes = validateNfoXmlContent(fixedAmp, {
      title: 'Dune',
      year: 2021,
      overview: 'Desert world',
      rating: 8.4,
      genres: ['Sci-Fi'],
    });
    assert.equal(validSparseRes.isValid, true);
    assert.deepEqual(
      validSparseRes.missingTags.map((t) => t.tag),
      ['plot', 'rating', 'year', 'genre']
    );

    const withPlot = insertMissingTagIntoXml(fixedAmp, validSparseRes.missingTags[0]);
    assert.ok(withPlot.includes('<plot>Desert world</plot>'));

    const withAll = insertAllMissingTagsIntoXml(fixedAmp, validSparseRes.missingTags);
    const afterInsertRes = validateNfoXmlContent(withAll);
    assert.equal(afterInsertRes.isValid, true);
    assert.equal(afterInsertRes.missingTags.length, 0);
  });

  await test('offlineStatusStore activates on localDbFallback cached reads and resets when cleared', async () => {
    clearOfflineCacheActive();
    assert.equal(getOfflineStatusSnapshot().isOfflineCached, false);

    const seenStates: boolean[] = [];
    const unsubscribe = subscribeOfflineStatus((snap) => {
      seenStates.push(snap.isOfflineCached);
    });

    try {
      for (const route of ['/api/db/media', '/api/db/history', '/api/collections', '/api/vault/state']) {
        clearOfflineCacheActive();
        const res = localDbFallback.handleDbRequestFallback(route, 'GET');
        assert.ok(res, `Expected cached Response for GET ${route}`);
        assert.equal(res.status, 200, `Expected HTTP 200 cache hit for GET ${route}`);
        const payload = await res.json();
        assert.equal(payload.source, 'local_storage_cache');
        const snap = getOfflineStatusSnapshot();
        assert.equal(snap.isOfflineCached, true);
        assert.equal(snap.lastFallbackRoute, route);
        assert.equal(snap.dismissed, false);
      }

      dismissOfflineBanner();
      assert.equal(getOfflineStatusSnapshot().dismissed, true);

      clearOfflineCacheActive();
      const cleared = getOfflineStatusSnapshot();
      assert.equal(cleared.isOfflineCached, false);
      assert.equal(cleared.lastFallbackRoute, null);
      assert.ok(seenStates.includes(true));
      assert.equal(seenStates[seenStates.length - 1], false);
    } finally {
      unsubscribe();
      clearOfflineCacheActive();
    }
  });

  await test('artworkFallback centralized helpers and computeDeterministicJitterMs work deterministically', () => {
    assert.equal(isLegacyStockArtworkUrl('https://images.unsplash.com/photo-123'), true);
    assert.equal(isLegacyStockArtworkUrl('https://image.tmdb.org/t/p/w500/abc.jpg'), false);
    assert.equal(isLegacyStockArtworkUrl(null), false);

    assert.equal(hasRealArtworkUrl('https://image.tmdb.org/t/p/w500/abc.jpg'), true);
    assert.equal(hasRealArtworkUrl('https://images.unsplash.com/photo-123'), false);
    assert.equal(hasRealArtworkUrl('data:image/svg+xml;utf8,<svg/>'), false);
    assert.equal(hasRealArtworkUrl(''), false);
    assert.equal(hasRealArtworkUrl(undefined), false);

    const a = computeDeterministicJitterMs('movie:dune:2021', 1, 150);
    const b = computeDeterministicJitterMs('movie:dune:2021', 1, 150);
    const c = computeDeterministicJitterMs('movie:dune:2021', 2, 150);
    assert.equal(a, b, 'jitter must be deterministic for identical seed and attempt');
    assert.ok(a >= 0 && a < 150, 'jitter must stay within [0, maxMs)');
    assert.ok(c >= 0 && c < 150, 'jitter must stay within [0, maxMs)');
    assert.equal(computeDeterministicJitterMs('seed', 1, 0), 0);
  });

  await test('createMediaRepo searchWatchlistInDb filters, sorts, paginates, and uses compound indices', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    try {
      db.run(`
        CREATE TABLE media_items (
          id TEXT PRIMARY KEY,
          media_type TEXT NOT NULL,
          title TEXT NOT NULL,
          original_title TEXT,
          synopsis TEXT NOT NULL,
          year INTEGER,
          rating REAL,
          poster_url TEXT,
          fanart_url TEXT,
          genres TEXT,
          cast TEXT,
          recommended_folder TEXT,
          raw_data TEXT,
          file_size_bytes INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now')),
          file_path TEXT
        );
        CREATE TABLE series_watch_progress (id TEXT PRIMARY KEY, series_id TEXT NOT NULL);
        CREATE TABLE thumbnail_metadata_cache (id TEXT PRIMARY KEY, media_path TEXT NOT NULL UNIQUE, title TEXT NOT NULL, last_accessed_at INTEGER NOT NULL);
        CREATE TABLE watch_history_log (id TEXT PRIMARY KEY, media_id TEXT, series_id TEXT, title TEXT NOT NULL);
        CREATE TABLE user_watchlist (
          id TEXT PRIMARY KEY,
          media_id TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          media_type TEXT NOT NULL,
          year INTEGER,
          rating REAL,
          poster_url TEXT,
          genres TEXT,
          synopsis TEXT,
          added_at TEXT DEFAULT (datetime('now'))
        );
      `);

      const repo = createMediaRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {},
        hasDbInstance: () => true,
      });

      const idxRes = await repo.ensureMediaLibraryIndexes();
      assert.equal(idxRes.success, true);
      assert.ok(idxRes.watchlistIndexes.includes('idx_watchlist_type_added_at'));
      assert.ok(idxRes.watchlistIndexes.includes('idx_watchlist_type_year_title'));
      assert.ok(idxRes.watchlistIndexes.includes('idx_watchlist_type_rating_title'));

      await repo.toggleWatchlistInDb({
        mediaId: 'wl-1',
        title: 'Beta Odyssey',
        mediaType: 'movie',
        year: 2020,
        rating: 7.4,
        genres: ['Drama'],
        synopsis: 'Quiet drama film',
      });
      await repo.toggleWatchlistInDb({
        mediaId: 'wl-2',
        title: 'Alpha Horizon',
        mediaType: 'movie',
        year: 2024,
        rating: 9.2,
        genres: ['Sci-Fi'],
        synopsis: 'Epic space mission',
      });
      await repo.toggleWatchlistInDb({
        mediaId: 'wl-3',
        title: 'Gamma Signal',
        mediaType: 'series',
        year: 2024,
        rating: 8.6,
        genres: ['Mystery'],
        synopsis: 'Serialized thriller',
      });

      const topRatedMovies = await repo.searchWatchlistInDb({
        mediaType: 'movie',
        minRating: 8.0,
        sort: 'rating-desc',
      });
      assert.deepEqual(
        topRatedMovies.map((w) => w.media_id),
        ['wl-2']
      );

      const alphaMovies = await repo.searchWatchlistInDb({
        mediaType: 'movie',
        sort: 'title-asc',
      });
      assert.deepEqual(
        alphaMovies.map((w) => w.media_id),
        ['wl-2', 'wl-1']
      );

      const year2024 = await repo.searchWatchlistInDb({
        year: 2024,
        sort: 'rating-desc',
      });
      assert.deepEqual(
        year2024.map((w) => w.media_id),
        ['wl-2', 'wl-3']
      );

      const genreMatches = await repo.searchWatchlistInDb({
        search: 'Sci-Fi',
      });
      assert.deepEqual(
        genreMatches.map((w) => w.media_id),
        ['wl-2']
      );

      const paged = await repo.searchWatchlistInDb({
        sort: 'rating-desc',
        limit: 1,
        offset: 1,
      });
      assert.deepEqual(
        paged.map((w) => w.media_id),
        ['wl-3']
      );

      const fallbackSorted = await repo.searchWatchlistInDb({ sort: 'not-a-valid-sort' });
      assert.equal(fallbackSorted.length, 3);

      const explainPlan = (sql: string) => {
        const res = db.exec(`EXPLAIN QUERY PLAN ${sql}`);
        return JSON.stringify(res[0]?.values || []);
      };

      assert.ok(
        explainPlan("SELECT id, title FROM user_watchlist WHERE media_type = 'movie' ORDER BY added_at DESC").includes(
          'idx_watchlist_type_added_at'
        )
      );
      assert.ok(
        explainPlan(
          "SELECT id, title FROM user_watchlist WHERE media_type = 'movie' AND year = 2024 ORDER BY title COLLATE NOCASE"
        ).includes('idx_watchlist_type_year_title')
      );
      assert.ok(
        explainPlan(
          "SELECT id, title FROM user_watchlist WHERE media_type = 'movie' ORDER BY rating DESC, title COLLATE NOCASE"
        ).includes('idx_watchlist_type_rating_title')
      );
    } finally {
      db.close();
    }
  });

  await test('localDbFallback handles /api/db/watchlist filter, sort, and pagination queries offline', async () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;
    clearOfflineCacheActive();

    try {
      localDbFallback.syncWatchlistFromApi([
        {
          id: 'w1',
          media_id: 'm-beta',
          title: 'Beta Movie',
          media_type: 'movie',
          year: 2019,
          rating: 7.2,
          genres: 'Drama',
          synopsis: 'Quiet drama',
          added_at: '2026-01-01T10:00:00Z',
        },
        {
          id: 'w2',
          media_id: 'm-alpha',
          title: 'Alpha Movie',
          media_type: 'movie',
          year: 2024,
          rating: 9.1,
          genres: 'Sci-Fi',
          synopsis: 'Deep space adventure',
          added_at: '2026-01-02T10:00:00Z',
        },
        {
          id: 'w3',
          media_id: 's-gamma',
          title: 'Gamma Series',
          media_type: 'series',
          year: 2024,
          rating: 8.6,
          genres: 'Mystery',
          synopsis: 'Case file',
          added_at: '2026-01-03T10:00:00Z',
        },
      ]);

      const filteredRes = localDbFallback.handleDbRequestFallback(
        '/api/db/watchlist?type=movie&minRating=8.0&sort=rating-desc',
        'GET'
      );
      assert.ok(filteredRes);
      assert.equal(filteredRes.status, 200);
      const filteredPayload = await filteredRes.json();
      assert.deepEqual(
        filteredPayload.watchlist.map((w: any) => w.media_id),
        ['m-alpha']
      );

      const alphaRes = localDbFallback.handleDbRequestFallback(
        '/api/db/watchlist?type=movie&sort=title-asc',
        'GET'
      );
      assert.ok(alphaRes);
      const alphaPayload = await alphaRes.json();
      assert.deepEqual(
        alphaPayload.watchlist.map((w: any) => w.media_id),
        ['m-alpha', 'm-beta']
      );

      const searchPagedRes = localDbFallback.handleDbRequestFallback(
        '/api/db/watchlist?year=2024&sort=rating-desc&limit=1&offset=1',
        'GET'
      );
      assert.ok(searchPagedRes);
      const searchPagedPayload = await searchPagedRes.json();
      assert.deepEqual(
        searchPagedPayload.watchlist.map((w: any) => w.media_id),
        ['s-gamma']
      );
    } finally {
      clearOfflineCacheActive();
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('createHistoryRepo filters by type/status/search, sorts, tracks progress, and uses compound indices', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    try {
      db.run(`
        CREATE TABLE media_items (
          id TEXT PRIMARY KEY,
          media_type TEXT NOT NULL,
          title TEXT NOT NULL,
          original_title TEXT,
          synopsis TEXT NOT NULL,
          year INTEGER,
          rating REAL,
          poster_url TEXT,
          fanart_url TEXT,
          genres TEXT,
          cast TEXT,
          recommended_folder TEXT,
          raw_data TEXT,
          file_size_bytes INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now')),
          file_path TEXT
        );
        CREATE TABLE series_watch_progress (
          id TEXT PRIMARY KEY,
          series_id TEXT NOT NULL,
          series_title TEXT NOT NULL,
          season_number INTEGER NOT NULL,
          episode_number INTEGER NOT NULL,
          episode_title TEXT,
          playback_position_seconds INTEGER DEFAULT 0,
          total_duration_seconds INTEGER DEFAULT 0,
          progress_percentage REAL DEFAULT 0,
          is_completed INTEGER DEFAULT 0,
          last_watched_at TEXT DEFAULT (datetime('now')),
          notes TEXT
        );
        CREATE TABLE thumbnail_metadata_cache (
          id TEXT PRIMARY KEY,
          media_path TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          last_accessed_at INTEGER NOT NULL
        );
        CREATE TABLE watch_history_log (
          id TEXT PRIMARY KEY,
          media_id TEXT,
          series_id TEXT,
          media_type TEXT DEFAULT 'movie',
          title TEXT NOT NULL,
          season_number INTEGER,
          episode_number INTEGER,
          episode_title TEXT,
          poster_url TEXT,
          duration_seconds INTEGER DEFAULT 0,
          playback_position_seconds INTEGER DEFAULT 0,
          progress_percentage REAL DEFAULT 0,
          is_completed INTEGER DEFAULT 0,
          watched_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE user_watchlist (
          id TEXT PRIMARY KEY,
          media_id TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          media_type TEXT NOT NULL,
          year INTEGER,
          rating REAL,
          poster_url TEXT,
          genres TEXT,
          synopsis TEXT,
          added_at TEXT DEFAULT (datetime('now'))
        );
      `);

      const mediaRepo = createMediaRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {},
        hasDbInstance: () => true,
      });
      const historyRepo = createHistoryRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {},
      });

      const idxRes = await mediaRepo.ensureMediaLibraryIndexes();
      assert.equal(idxRes.success, true);
      assert.ok(idxRes.historyIndexes.includes('idx_watch_history_type_watched'));
      assert.ok(idxRes.historyIndexes.includes('idx_watch_history_type_completed_watched'));
      assert.ok(idxRes.historyIndexes.includes('idx_watch_history_completed_watched'));
      assert.ok(idxRes.progressIndexes.includes('idx_watch_progress_series_ep'));

      await historyRepo.recordWatchHistoryInDb({
        id: 'h-beta',
        media_id: 'm-beta',
        media_type: 'movie',
        title: 'Beta Completed Film',
        duration_seconds: 6000,
        playback_position_seconds: 5800,
        progress_percentage: 96.7,
        is_completed: 1,
      });
      await historyRepo.recordWatchHistoryInDb({
        id: 'h-alpha',
        media_id: 'm-alpha',
        media_type: 'movie',
        title: 'Alpha In-Progress Film',
        duration_seconds: 6000,
        playback_position_seconds: 2700,
        progress_percentage: 45,
        is_completed: 0,
      });
      await historyRepo.recordWatchHistoryInDb({
        id: 'h-gamma',
        series_id: 's-gamma',
        media_type: 'series',
        title: 'Gamma Signal',
        season_number: 1,
        episode_number: 2,
        episode_title: 'The Relay',
        duration_seconds: 3000,
        playback_position_seconds: 2850,
        progress_percentage: 95,
        is_completed: 1,
      });

      const inProgressMovies = await historyRepo.getWatchHistoryFromDb({
        mediaType: 'movie',
        status: 'in-progress',
      });
      assert.deepEqual(
        inProgressMovies.map((h) => h.id),
        ['h-alpha']
      );

      const completedAll = await historyRepo.getWatchHistoryFromDb({
        status: 'completed',
        sort: 'title-asc',
      });
      assert.deepEqual(
        completedAll.map((h) => h.id),
        ['h-beta', 'h-gamma']
      );

      const sortedByProgress = await historyRepo.getWatchHistoryFromDb({
        sort: 'progress-desc',
      });
      assert.deepEqual(
        sortedByProgress.map((h) => h.id),
        ['h-beta', 'h-gamma', 'h-alpha']
      );

      const searchMatch = await historyRepo.getWatchHistoryFromDb({
        search: 'Relay',
      });
      assert.deepEqual(
        searchMatch.map((h) => h.id),
        ['h-gamma']
      );

      const paged = await historyRepo.getWatchHistoryFromDb({
        sort: 'progress-desc',
        limit: 1,
        offset: 1,
      });
      assert.deepEqual(
        paged.map((h) => h.id),
        ['h-gamma']
      );

      const stats = await historyRepo.getWatchHistoryStats();
      assert.equal(stats.totalWatched, 3);
      assert.equal(stats.moviesWatched, 2);
      assert.equal(stats.seriesEpisodesWatched, 1);
      assert.equal(stats.completedCount, 2);

      await historyRepo.updateWatchProgressInDb({
        series_id: 's-gamma',
        series_title: 'Gamma Signal',
        season_number: 1,
        episode_number: 3,
        episode_title: 'Afterglow',
        playback_position_seconds: 1200,
        total_duration_seconds: 2400,
        progress_percentage: 50,
        is_completed: false,
      });
      const seriesList = await historyRepo.getAllProgressForSeries('s-gamma');
      assert.ok(seriesList.some((p) => p.episode_number === 3 && p.progress_percentage === 50));
      const latestSeries = await historyRepo.getSeriesProgress('s-gamma');
      assert.equal(latestSeries?.episode_number, 3);

      const explainPlan = (sql: string) => {
        const res = db.exec(`EXPLAIN QUERY PLAN ${sql}`);
        return JSON.stringify(res[0]?.values || []);
      };

      assert.ok(
        explainPlan(
          "SELECT id, title FROM watch_history_log WHERE media_type = 'movie' ORDER BY watched_at DESC"
        ).includes('idx_watch_history_type_watched')
      );
      assert.ok(
        explainPlan(
          "SELECT id, title FROM watch_history_log WHERE media_type = 'movie' AND is_completed = 1 ORDER BY watched_at DESC"
        ).includes('idx_watch_history_type_completed_watched')
      );
      assert.ok(
        explainPlan(
          "SELECT id, episode_number FROM series_watch_progress WHERE series_id = 's-gamma' ORDER BY season_number ASC, episode_number ASC"
        ).includes('idx_watch_progress_series_ep')
      );

      await historyRepo.deleteWatchHistoryItemFromDb('h-alpha');
      assert.equal((await historyRepo.getWatchHistoryFromDb()).length, 2);
      await historyRepo.clearWatchHistoryFromDb();
      assert.equal((await historyRepo.getWatchHistoryFromDb()).length, 0);
    } finally {
      db.close();
    }
  });

  await test('createCollectionsRepo manages smart playlists and collections with prepared statements', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    try {
      db.run(`
        CREATE TABLE smart_playlists (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          rules_json TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );
        CREATE TABLE media_collections (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          description TEXT,
          poster_url TEXT,
          fanart_url TEXT,
          source TEXT DEFAULT 'custom',
          folder_path TEXT,
          item_ids_json TEXT NOT NULL,
          excluded_item_ids_json TEXT DEFAULT '[]',
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );
      `);

      const repo = createCollectionsRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {},
      });

      await repo.saveSmartPlaylist({
        id: 'sp-1',
        name: 'Top Sci-Fi',
        description: 'High rated sci-fi picks',
        rules: { mediaType: 'movie', minRating: 8.5, genre: 'Sci-Fi' },
      });
      const playlists = await repo.getAllSmartPlaylists();
      assert.equal(playlists.length, 1);
      assert.equal(playlists[0].name, 'Top Sci-Fi');
      assert.equal(playlists[0].rules.minRating, 8.5);
      await repo.deleteSmartPlaylist('sp-1');
      assert.equal((await repo.getAllSmartPlaylists()).length, 0);

      const savedCol = await repo.saveCollectionToDb({
        name: 'Dune Saga',
        description: 'Arrakis universe',
        source: 'folder',
        folderPath: '/Movies/Collections/Dune',
        itemIds: ['m-1', 'm-2'],
        excludedItemIds: ['m-3'],
      });
      assert.ok(savedCol.id.startsWith('col-'));
      const collections = await repo.getAllCollectionsFromDb();
      assert.equal(collections.length, 1);
      assert.deepEqual(collections[0].itemIds, ['m-1', 'm-2']);
      assert.deepEqual(collections[0].excludedItemIds, ['m-3']);
      assert.equal(collections[0].source, 'folder');

      await repo.deleteCollectionFromDb(savedCol.id);
      assert.equal((await repo.getAllCollectionsFromDb()).length, 0);
    } finally {
      db.close();
    }
  });

  await test('createThumbnailRepo saves, batches, counts hits, and computes stats without db.exec', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    try {
      db.run(`
        CREATE TABLE thumbnail_metadata_cache (
          id TEXT PRIMARY KEY,
          media_path TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          media_type TEXT NOT NULL,
          thumbnail_url TEXT NOT NULL,
          fanart_url TEXT,
          width INTEGER DEFAULT 600,
          height INTEGER DEFAULT 900,
          aspect_ratio TEXT DEFAULT 'poster',
          color_dominant TEXT DEFAULT '#1e293b',
          source TEXT DEFAULT 'matched_media',
          file_size_bytes INTEGER DEFAULT 0,
          format TEXT DEFAULT 'jpg',
          resolution_label TEXT DEFAULT '600 x 900 (2:3)',
          cached_at INTEGER NOT NULL,
          last_accessed_at INTEGER NOT NULL,
          hit_count INTEGER DEFAULT 1
        );
      `);

      const repo = createThumbnailRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {},
      });

      const now = Date.now();
      await repo.saveThumbnailToDb({
        id: 'th-1',
        media_path: '/Movies/Dune (2021)/poster.jpg',
        title: 'Dune',
        media_type: 'movie',
        thumbnail_url: 'https://image.tmdb.org/t/p/w500/dune.jpg',
        width: 500,
        height: 750,
        aspect_ratio: 'poster',
        color_dominant: '#0f172a',
        source: 'tmdb',
        file_size_bytes: 12000,
        format: 'jpg',
        resolution_label: '500 x 750',
        cached_at: now - 1000,
        last_accessed_at: now - 1000,
        hit_count: 1,
      });

      const batchCount = await repo.batchSaveThumbnailsToDb([
        {
          id: 'th-2',
          media_path: '/Movies/Arrival (2016)/poster.jpg',
          title: 'Arrival',
          media_type: 'movie',
          thumbnail_url: 'https://image.tmdb.org/t/p/w500/arrival.jpg',
          width: 500,
          height: 750,
          aspect_ratio: 'poster',
          color_dominant: '#1e293b',
          source: 'tmdb',
          file_size_bytes: 10000,
          format: 'jpg',
          resolution_label: '500 x 750',
          cached_at: now,
          last_accessed_at: now,
          hit_count: 2,
        },
      ]);
      assert.equal(batchCount, 1);

      await repo.incrementThumbnailHitInDb('/Movies/Dune (2021)/poster.jpg');
      const byPath = await repo.getCachedThumbnailByPath('/Movies/Dune (2021)/poster.jpg');
      assert.equal(byPath?.hit_count, 2);

      const stats = await repo.getThumbnailCacheDbStats();
      assert.equal(stats.totalCached, 2);
      assert.equal(stats.totalHits, 4);

      await repo.clearThumbnailCacheInDb('th-1');
      assert.equal((await repo.getAllCachedThumbnailsFromDb()).length, 1);
      await repo.clearThumbnailCacheInDb();
      assert.equal((await repo.getAllCachedThumbnailsFromDb()).length, 0);
    } finally {
      db.close();
    }
  });

  await test('createIntegrityService identifies broken/stale/orphaned rows and cleans them', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    try {
      db.run(`
        CREATE TABLE media_items (
          id TEXT PRIMARY KEY,
          media_type TEXT NOT NULL,
          title TEXT NOT NULL,
          original_title TEXT,
          synopsis TEXT NOT NULL,
          year INTEGER,
          rating REAL,
          poster_url TEXT,
          fanart_url TEXT,
          genres TEXT,
          cast TEXT,
          recommended_folder TEXT,
          raw_data TEXT,
          file_size_bytes INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now')),
          file_path TEXT
        );
        CREATE TABLE series_watch_progress (id TEXT PRIMARY KEY, series_id TEXT NOT NULL, series_title TEXT, season_number INTEGER, episode_number INTEGER);
        CREATE TABLE watch_history_log (id TEXT PRIMARY KEY, media_id TEXT, series_id TEXT, title TEXT NOT NULL);
        CREATE TABLE user_watchlist (id TEXT PRIMARY KEY, media_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL, media_type TEXT NOT NULL);
        CREATE TABLE media_playback_settings (media_id TEXT PRIMARY KEY, subtitle_offset_ms INTEGER, last_watched_seconds INTEGER);
        CREATE TABLE media_chapter_bookmarks (id TEXT PRIMARY KEY, media_id TEXT NOT NULL, title TEXT NOT NULL, timestamp_seconds REAL NOT NULL, created_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE media_collections (id TEXT PRIMARY KEY, name TEXT NOT NULL, item_ids_json TEXT NOT NULL, excluded_item_ids_json TEXT DEFAULT '[]', updated_at TEXT DEFAULT (datetime('now')));
        CREATE TABLE thumbnail_metadata_cache (id TEXT PRIMARY KEY, media_path TEXT NOT NULL UNIQUE, title TEXT NOT NULL, media_type TEXT NOT NULL);
      `);

      db.run(
        `INSERT INTO media_items (id, media_type, title, synopsis, recommended_folder, file_path, raw_data)
         VALUES ('valid-1', 'movie', 'Valid Film', 'Overview', 'Movies/Valid Film (2024)/', 'blob:http://localhost/abc', '{"localBlobUrl":"blob:http://localhost/abc"}')`
      );
      db.run(
        `INSERT INTO user_watchlist (id, media_id, title, media_type) VALUES ('w-orphan', 'missing-media', 'Ghost Title', 'movie')`
      );
      db.run(
        `INSERT INTO series_watch_progress (id, series_id, series_title, season_number, episode_number) VALUES ('p-orphan', 'missing-series', 'Ghost Show', 1, 1)`
      );
      db.run(
        `INSERT INTO media_chapter_bookmarks (id, media_id, title, timestamp_seconds) VALUES ('bm-valid', 'valid-1', 'Opening', 15), ('bm-orphan', 'missing-media', 'Ghost Scene', 90)`
      );
      db.run(
        `INSERT INTO media_collections (id, name, item_ids_json, excluded_item_ids_json) VALUES ('col-1', 'Mix', '["valid-1","missing-media"]', '[]')`
      );

      const service = createIntegrityService({
        getDatabase: async () => db,
        persistDbToDiskSync: () => {},
        getVaultStateFromDisk: () => null,
        dbPath: ':memory:',
      });

      const report = await service.runVaultIntegrityCheck();
      assert.equal(report.summary.totalMediaItems, 1);
      assert.equal(report.summary.staleBlobCount, 1);
      assert.equal(report.summary.orphanedMetadataCount, 4);
      assert.equal(report.summary.danglingCollectionRefsCount, 1);
      assert.equal(report.tableCounts.media_chapter_bookmarks, 2);

      const cleaned = await service.cleanVaultIntegrityIssues({
        removeAllOrphans: true,
        clearStaleBlobUrls: true,
      });
      assert.equal(cleaned.success, true);
      assert.equal(cleaned.clearedBlobUrls, 1);
      assert.equal(cleaned.removedOrphanedRows, 3);
      assert.equal(cleaned.prunedCollectionRefs, 1);

      const postReport = await service.runVaultIntegrityCheck();
      assert.equal(postReport.summary.staleBlobCount, 0);
      assert.equal(postReport.summary.orphanedMetadataCount, 0);
      assert.equal(postReport.tableCounts.media_chapter_bookmarks, 1);
    } finally {
      db.close();
    }
  });

  await test('localDbFallback handles /api/db/history filter, status, sort, search, and stats offline', async () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;
    clearOfflineCacheActive();

    try {
      localDbFallback.syncWatchHistoryFromApi([
        {
          id: 'hf-1',
          media_id: 'm-beta',
          media_type: 'movie',
          title: 'Beta Odyssey',
          playback_position_seconds: 5800,
          duration_seconds: 6000,
          progress_percentage: 97,
          is_completed: 1,
          watched_at: '2026-02-01T10:00:00Z',
        },
        {
          id: 'hf-2',
          media_id: 'm-alpha',
          media_type: 'movie',
          title: 'Alpha Horizon',
          playback_position_seconds: 1800,
          duration_seconds: 6000,
          progress_percentage: 30,
          is_completed: 0,
          watched_at: '2026-02-02T10:00:00Z',
        },
        {
          id: 'hf-3',
          series_id: 's-gamma',
          media_type: 'series',
          title: 'Gamma Signal',
          season_number: 1,
          episode_number: 4,
          episode_title: 'Echoes',
          playback_position_seconds: 2400,
          duration_seconds: 2600,
          progress_percentage: 92,
          is_completed: 1,
          watched_at: '2026-02-03T10:00:00Z',
        },
      ]);

      const inProgressRes = localDbFallback.handleDbRequestFallback(
        '/api/db/history?type=movie&status=in-progress',
        'GET'
      );
      assert.ok(inProgressRes);
      const inProgressPayload = await inProgressRes.json();
      assert.deepEqual(
        inProgressPayload.history.map((h: { id: string }) => h.id),
        ['hf-2']
      );

      const completedSortedRes = localDbFallback.handleDbRequestFallback(
        '/api/db/history?status=completed&sort=title-asc',
        'GET'
      );
      assert.ok(completedSortedRes);
      const completedSortedPayload = await completedSortedRes.json();
      assert.deepEqual(
        completedSortedPayload.history.map((h: { id: string }) => h.id),
        ['hf-1', 'hf-3']
      );

      const searchProgressRes = localDbFallback.handleDbRequestFallback(
        '/api/db/history?search=Echoes&sort=progress-desc',
        'GET'
      );
      assert.ok(searchProgressRes);
      const searchProgressPayload = await searchProgressRes.json();
      assert.deepEqual(
        searchProgressPayload.history.map((h: { id: string }) => h.id),
        ['hf-3']
      );

      const statsRes = localDbFallback.handleDbRequestFallback('/api/db/history/stats', 'GET');
      assert.ok(statsRes);
      const statsPayload = await statsRes.json();
      assert.equal(statsPayload.stats.totalWatched, 3);
      assert.equal(statsPayload.stats.moviesWatched, 2);
      assert.equal(statsPayload.stats.seriesEpisodesWatched, 1);
      assert.equal(statsPayload.stats.completedCount, 2);
    } finally {
      clearOfflineCacheActive();
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('createBookmarksRepo adds, sorts ascending, deletes, and handles missing rows', async () => {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    let persistCount = 0;
    try {
      db.run(`
        CREATE TABLE media_chapter_bookmarks (
          id TEXT PRIMARY KEY,
          media_id TEXT NOT NULL,
          title TEXT NOT NULL,
          timestamp_seconds REAL NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );
      `);
      const repo = createBookmarksRepo({
        getDatabase: async () => db,
        persistDbToDisk: () => {
          persistCount++;
        },
      });

      const bmLate = await repo.addMediaChapterBookmark('mov-1', 'Finale', 3600);
      const bmEarly = await repo.addMediaChapterBookmark('mov-1', '  Intro  ', 12.5);
      const bmNeg = await repo.addMediaChapterBookmark('mov-1', 'Zero Clamp', -15);
      await repo.addMediaChapterBookmark('mov-2', 'Other Title', 45);

      assert.ok(bmLate.id.startsWith('bm_'));
      assert.equal(bmEarly.title, 'Intro');
      assert.equal(bmNeg.timestamp_seconds, 0);
      assert.equal(persistCount, 4);

      const list = await repo.getMediaChapterBookmarks('mov-1');
      assert.deepEqual(
        list.map((b) => b.title),
        ['Zero Clamp', 'Intro', 'Finale']
      );

      assert.equal(await repo.deleteMediaChapterBookmark('mov-1', bmEarly.id), true);
      assert.equal(persistCount, 5);
      assert.equal(await repo.deleteMediaChapterBookmark('mov-1', 'bm_does_not_exist'), false);
      assert.equal(persistCount, 5);
      assert.equal(await repo.deleteMediaChapterBookmark('mov-2', bmLate.id), false);

      const remaining = await repo.getMediaChapterBookmarks('mov-1');
      assert.equal(remaining.length, 2);
    } finally {
      db.close();
    }
  });

  await test('extractVideoHdrInfo parses Dolby Vision, HDR10 PQ, HLG, SDR, and bit depth', async () => {
    const dv = extractVideoHdrInfo({
      color_space: 'bt2020nc',
      color_transfer: 'smpte2084',
      color_primaries: 'bt2020',
      color_range: 'tv',
      bits_per_raw_sample: '10',
      side_data_list: [
        { side_data_type: 'DOVI configuration record', dv_profile: 8, dv_bl_signal_compatibility_id: 1 },
      ],
    });
    assert.equal(dv.hdr_format, 'Dolby Vision');
    assert.equal(dv.dolby_vision_profile, 'Profile 8.1');
    assert.equal(dv.bits_per_raw_sample, 10);
    assert.equal(dv.color_primaries, 'bt2020');

    const hdr10 = extractVideoHdrInfo({
      color_transfer: 'smpte2084',
      bits_per_raw_sample: 10,
    });
    assert.equal(hdr10.hdr_format, 'HDR10 (PQ)');
    assert.equal(hdr10.dolby_vision_profile, undefined);
    assert.equal(hdr10.bits_per_raw_sample, 10);

    const hlg = extractVideoHdrInfo({ color_transfer: 'arib-std-b67' });
    assert.equal(hlg.hdr_format, 'HLG');

    const sdr = extractVideoHdrInfo({ color_transfer: 'bt709', bits_per_raw_sample: '0' });
    assert.equal(sdr.hdr_format, undefined);
    assert.equal(sdr.bits_per_raw_sample, undefined);
  });

  await test('localDbFallback handles /api/media/settings/:id/bookmarks GET, POST, DELETE offline', async () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;
    clearOfflineCacheActive();

    try {
      const badPost = localDbFallback.handleDbRequestFallback('/api/media/settings/mov-off/bookmarks', 'POST', {
        title: '',
        timestampSeconds: 10,
      });
      assert.equal(badPost?.status, 400);

      const post1 = localDbFallback.handleDbRequestFallback('/api/media/settings/mov-off/bookmarks', 'POST', {
        title: 'Act II',
        timestampSeconds: 1200,
      });
      assert.equal(post1?.status, 201);
      const created1 = await post1!.json();
      assert.equal(created1.success, true);

      const post2 = localDbFallback.handleDbRequestFallback('/api/media/settings/mov-off/bookmarks', 'POST', {
        title: 'Cold Open',
        timestampSeconds: 30,
      });
      assert.equal(post2?.status, 201);
      const created2 = await post2!.json();

      const getRes = localDbFallback.handleDbRequestFallback('/api/media/settings/mov-off/bookmarks', 'GET');
      assert.equal(getRes?.status, 200);
      const listed = await getRes!.json();
      assert.deepEqual(
        listed.bookmarks.map((b: { title: string }) => b.title),
        ['Cold Open', 'Act II']
      );

      const delRes = localDbFallback.handleDbRequestFallback(
        `/api/media/settings/mov-off/bookmarks/${encodeURIComponent(created2.bookmark.id)}`,
        'DELETE'
      );
      assert.equal(delRes?.status, 200);

      const missingDel = localDbFallback.handleDbRequestFallback(
        `/api/media/settings/mov-off/bookmarks/${encodeURIComponent(created2.bookmark.id)}`,
        'DELETE'
      );
      assert.equal(missingDel?.status, 404);

      const finalGet = localDbFallback.handleDbRequestFallback('/api/media/settings/mov-off/bookmarks', 'GET');
      const finalPayload = await finalGet!.json();
      assert.deepEqual(
        finalPayload.bookmarks.map((b: { id: string }) => b.id),
        [created1.bookmark.id]
      );
    } finally {
      clearOfflineCacheActive();
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('commandPaletteSearch scores fuzzy matches and filters actions, tabs, and media', () => {
    assert.ok(scoreFuzzyMatch('Dune', 'Dune') > scoreFuzzyMatch('Dune', 'Dune: Part Two'));
    assert.ok(scoreFuzzyMatch('Dune', 'Dune: Part Two') > scoreFuzzyMatch('Dune', 'Arrival'));
    assert.equal(scoreFuzzyMatch('zzzzzz', 'Dune'), 0);
    assert.ok(scoreFuzzyMatch('sqlv', 'SQLite Vault') > 0);

    const sampleLibrary: MediaMetadata[] = [
      {
        id: 'cp-1',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: 'Desert world epic',
        genres: ['Sci-Fi'],
        rating: 8.1,
        posterUrl: 'https://cdn.example.com/dune.jpg',
        fanartUrl: '',
      },
      {
        id: 'cp-2',
        title: 'Arrival',
        type: 'movie',
        year: 2016,
        overview: 'First contact linguistics',
        genres: ['Sci-Fi'],
        rating: 8.0,
        posterUrl: 'https://cdn.example.com/arrival.jpg',
        fanartUrl: '',
      },
      {
        id: 'cp-3',
        title: 'Severance',
        type: 'series',
        year: 2022,
        overview: 'Macrodata refinement',
        genres: ['Thriller'],
        rating: 8.7,
        posterUrl: 'https://cdn.example.com/sev.jpg',
        fanartUrl: '',
      },
    ];

    const emptyRes = filterCommandPaletteItems({
      query: '',
      mediaLibrary: sampleLibrary,
      maxActions: 2,
      maxTabs: 3,
      maxMedia: 2,
    });
    assert.equal(emptyRes.actions.length, 2);
    assert.equal(emptyRes.tabs.length, 3);
    assert.equal(emptyRes.media.length, 2);

    const mediaQueryRes = filterCommandPaletteItems({
      query: 'Dune',
      mediaLibrary: sampleLibrary,
    });
    assert.equal(mediaQueryRes.media.length, 1);
    assert.equal(mediaQueryRes.media[0].id, 'cp-1');

    const tabActionRes = filterCommandPaletteItems({
      query: 'integrity',
      mediaLibrary: sampleLibrary,
    });
    assert.ok(tabActionRes.actions.some((a) => a.id === 'action-integrity-check'));
    assert.ok(tabActionRes.tabs.some((t) => t.tab === 'console'));
  });

  await test('auditMediaLibrary detects completeness, missing fields, stale blob URLs, and duplicates', () => {
    const library: MediaMetadata[] = [
      {
        id: 'healthy-1',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: 'A mythic and emotionally charged hero journey on Arrakis.',
        genres: ['Sci-Fi', 'Adventure'],
        rating: 8.2,
        posterUrl: 'https://image.tmdb.org/t/p/w500/dune.jpg',
        fanartUrl: 'https://image.tmdb.org/t/p/original/dune-bg.jpg',
        path: 'Movies/Dune (2021)/Dune.mkv',
      },
      {
        id: 'dup-a',
        title: 'Heat!',
        type: 'movie',
        year: 1995,
        overview: 'Too short',
        genres: [],
        rating: 8.3,
        posterUrl: 'data:image/svg+xml;utf8,<svg/>',
        fanartUrl: '',
        playbackUrl: 'blob:http://localhost:3000/stale-uuid',
      },
      {
        id: 'dup-b',
        title: 'Heat',
        type: 'movie',
        year: 1995,
        overview: 'Master criminal Neil McCauley faces off against Vincent Hanna.',
        genres: ['Crime'],
        rating: 8.3,
        posterUrl: 'https://image.tmdb.org/t/p/w500/heat.jpg',
        fanartUrl: 'https://image.tmdb.org/t/p/original/heat-bg.jpg',
        folderPath: 'Movies/Heat (1995)',
      },
    ];

    const report = auditMediaLibrary(library);
    assert.equal(report.totalItems, 3);
    assert.equal(report.healthyCount, 2);
    assert.equal(report.missingPosterCount, 1);
    assert.equal(report.missingFanartCount, 1);
    assert.equal(report.missingOverviewCount, 1);
    assert.equal(report.missingGenresCount, 1);
    assert.equal(report.missingPathCount, 0);
    assert.equal(report.staleBlobCount, 1);
    assert.equal(report.duplicateGroupCount, 1);
    assert.equal(report.duplicateGroups[0].items.length, 2);
    assert.equal(report.flaggedItems.length, 1);
    assert.equal(report.flaggedItems[0].media.id, 'dup-a');
    assert.equal(report.flaggedItems[0].completenessScore, 20);
    assert.equal(report.completenessPercent, 73);
  });

  await test('libraryMergeCleanup strips stale blob URLs across items, tracks, and episodes', () => {
    const dirtyMovie: MediaMetadata = {
      id: 'blob-mov',
      title: 'Blob Movie',
      type: 'movie',
      year: 2022,
      overview: 'Has stale blob urls',
      genres: ['Drama'],
      rating: 7.4,
      posterUrl: 'blob:http://localhost:3000/poster-uuid',
      fanartUrl: 'blob:http://localhost:3000/fanart-uuid',
      localBlobUrl: 'blob:http://localhost:3000/video-uuid',
      playbackUrl: 'blob:http://localhost:3000/stream-uuid',
      path: 'Movies/Blob Movie (2022)/Blob.mkv',
    };
    const movieClean = cleanStaleBlobUrlsFromItem(dirtyMovie);
    assert.equal(movieClean.changed, true);
    assert.equal(movieClean.strippedCount, 4);
    assert.equal(movieClean.cleaned.localBlobUrl, undefined);
    assert.equal(movieClean.cleaned.playbackUrl, 'Movies/Blob Movie (2022)/Blob.mkv');
    assert.equal(movieClean.cleaned.posterUrl, '');
    assert.equal(movieClean.cleaned.fanartUrl, '');

    const dirtySeriesAndAlbum: MediaMetadata[] = [
      {
        id: 'blob-ser',
        title: 'Blob Show',
        type: 'series',
        year: 2023,
        overview: 'Nested episode blob',
        genres: ['Sci-Fi'],
        rating: 8.0,
        posterUrl: 'https://cdn.example.com/show.jpg',
        fanartUrl: '',
        seasons: [
          {
            seasonNumber: 1,
            episodes: [
              {
                episodeNumber: 1,
                seasonNumber: 1,
                title: 'Pilot',
                overview: 'First episode',
                filePath: 'TV/Blob Show/S01E01.mkv',
                playbackUrl: 'blob:http://localhost:3000/ep1',
              },
              {
                episodeNumber: 2,
                seasonNumber: 1,
                title: 'Second',
                overview: 'Clean episode',
                playbackUrl: 'TV/Blob Show/S01E02.mkv',
              },
            ],
          },
        ],
      },
      {
        id: 'blob-alb',
        title: 'Blob Album',
        type: 'album',
        year: 2021,
        overview: 'Nested track blob',
        genres: ['Electronic'],
        rating: 8.5,
        posterUrl: 'https://cdn.example.com/alb.jpg',
        fanartUrl: '',
        tracks: [
          { trackNumber: 1, title: 'Opening', playbackUrl: 'blob:http://localhost:3000/t1' },
          { trackNumber: 2, title: 'Clean Track', playbackUrl: 'Music/Album/02.flac' },
        ],
      },
      {
        id: 'clean-item',
        title: 'Already Clean',
        type: 'movie',
        year: 2020,
        overview: 'Nothing to strip',
        genres: ['Action'],
        rating: 7.0,
        posterUrl: 'https://cdn.example.com/clean.jpg',
        fanartUrl: '',
      },
    ];

    const libClean = cleanStaleBlobUrlsFromLibrary(dirtySeriesAndAlbum);
    assert.equal(libClean.updatedItems.length, 2);
    assert.equal(libClean.totalStripped, 2);
    assert.equal(libClean.updatedItems[0].seasons?.[0].episodes?.[0].playbackUrl, 'TV/Blob Show/S01E01.mkv');
    assert.equal(libClean.updatedItems[1].tracks?.[0].playbackUrl, undefined);
    assert.equal(libClean.updatedItems[1].tracks?.[1].playbackUrl, 'Music/Album/02.flac');
  });

  await test('mergeDuplicateMediaEntries keeps richest metadata, merges versions, and cleans blobs', () => {
    const weakPrimary: MediaMetadata = {
      id: 'dup-1',
      title: 'Blade Runner',
      type: 'movie',
      year: 1982,
      overview: 'Short',
      genres: ['Sci-Fi'],
      rating: 7.9,
      posterUrl: 'data:image/svg+xml;utf8,<svg/>',
      fanartUrl: '',
      playbackUrl: 'blob:http://localhost:3000/old-blob',
      path: 'Movies/Blade Runner (1982)/BR_Theatrical.mkv',
      matchedFilename: 'BR_Theatrical.mkv',
    };
    const richerDuplicate: MediaMetadata = {
      id: 'dup-2',
      title: 'Blade Runner',
      type: 'movie',
      year: 1982,
      overview: 'A blade runner must pursue and terminate four replicants who stole a ship in space.',
      genres: ['Sci-Fi', 'Noir'],
      rating: 8.1,
      votes: 820000,
      posterUrl: 'https://image.tmdb.org/t/p/w500/br.jpg',
      fanartUrl: 'https://image.tmdb.org/t/p/original/br-bg.jpg',
      directors: ['Ridley Scott'],
      cast: [{ name: 'Harrison Ford', role: 'Rick Deckard' }],
      path: 'Movies/Blade Runner (1982)/BR_FinalCut.mkv',
      matchedFilename: 'BR_FinalCut.mkv',
    };

    const { merged, redundantIds } = mergeDuplicateMediaEntries([weakPrimary, richerDuplicate], 'dup-1');
    assert.equal(merged.id, 'dup-1');
    assert.deepEqual(redundantIds, ['dup-2']);
    assert.equal(merged.posterUrl, 'https://image.tmdb.org/t/p/w500/br.jpg');
    assert.equal(merged.fanartUrl, 'https://image.tmdb.org/t/p/original/br-bg.jpg');
    assert.ok(merged.overview.includes('four replicants'));
    assert.deepEqual(merged.genres, ['Sci-Fi', 'Noir']);
    assert.equal(merged.rating, 8.1);
    assert.equal(merged.votes, 820000);
    assert.deepEqual(merged.directors, ['Ridley Scott']);
    assert.equal(merged.playbackUrl, 'Movies/Blade Runner (1982)/BR_Theatrical.mkv');
    assert.equal(merged.isMultiVersion, true);
    assert.equal(merged.versions?.length, 2);
  });

  await test('buildBatchEnrichRequestItems and applyBatchEnrichResults enrich only missing fields safely', () => {
    const library: MediaMetadata[] = [
      {
        id: 'complete-1',
        title: 'Complete Film',
        type: 'movie',
        year: 2020,
        overview: 'A complete description that exceeds fifteen characters.',
        genres: ['Drama'],
        rating: 8.0,
        posterUrl: 'https://image.tmdb.org/t/p/w500/complete.jpg',
        fanartUrl: 'https://image.tmdb.org/t/p/original/complete-bg.jpg',
      },
      {
        id: 'missing-1',
        title: 'Incomplete Film',
        type: 'movie',
        year: 2021,
        overview: 'Too short',
        genres: [],
        rating: 0,
        posterUrl: '',
        fanartUrl: '',
      },
    ];

    const reqItems = buildBatchEnrichRequestItems(library);
    assert.equal(reqItems.length, 1);
    assert.equal(reqItems[0].id, 'missing-1');
    assert.equal(reqItems[0].hasPoster, false);
    assert.equal(reqItems[0].hasSynopsis, false);
    assert.equal(reqItems[0].forcePosterRepair, true);

    const applied = applyBatchEnrichResults(library, [
      {
        id: 'complete-1',
        overview: 'Should NOT overwrite existing good overview',
        posterUrl: 'https://image.tmdb.org/t/p/w500/override.jpg',
      },
      {
        id: 'missing-1',
        overview: 'Enriched synopsis that is sufficiently descriptive.',
        posterUrl: 'https://image.tmdb.org/t/p/w500/enriched.jpg',
        fanartUrl: 'https://image.tmdb.org/t/p/original/enriched-bg.jpg',
        genres: ['Mystery', 'Thriller'],
        rating: 7.7,
      },
    ]);

    assert.equal(applied.enrichedCount, 1);
    assert.equal(applied.updatedItems.length, 1);
    assert.equal(applied.updatedItems[0].id, 'missing-1');
    assert.equal(applied.updatedItems[0].posterUrl, 'https://image.tmdb.org/t/p/w500/enriched.jpg');
    assert.deepEqual(applied.updatedItems[0].genres, ['Mystery', 'Thriller']);
    assert.equal(applied.updatedItems[0].rating, 7.7);
  });

  await test('commandPaletteSearch matches collections and nested album tracks', () => {
    const album: MediaMetadata = {
      id: 'alb-cp',
      title: 'Discovery',
      type: 'album',
      year: 2001,
      overview: 'French house classic',
      genres: ['Electronic'],
      rating: 9.0,
      artists: ['Daft Punk'],
      posterUrl: 'https://cdn.example.com/discovery.jpg',
      fanartUrl: '',
      tracks: [
        { trackNumber: 1, title: 'One More Time', artist: 'Daft Punk' },
        { trackNumber: 2, title: 'Aerodynamic', artist: 'Daft Punk' },
      ],
    };
    const collections: MediaCollection[] = [
      {
        id: 'col-scifi',
        name: 'Cyberpunk Classics',
        description: 'Neon rain and dystopian futures',
        folderPath: '/Movies/Cyberpunk',
        itemIds: ['m-1', 'm-2'],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const extracted = extractCommandPaletteTracks([album]);
    assert.equal(extracted.length, 2);
    assert.equal(extracted[0].album.id, 'alb-cp');

    const trackMatch = filterCommandPaletteItems({
      query: 'Aerodynamic',
      mediaLibrary: [album],
      collections,
    });
    assert.equal(trackMatch.tracks.length, 1);
    assert.equal(trackMatch.tracks[0].track.title, 'Aerodynamic');
    assert.equal(trackMatch.tracks[0].album.id, 'alb-cp');

    const collectionMatch = filterCommandPaletteItems({
      query: 'Cyberpunk',
      mediaLibrary: [album],
      collections,
    });
    assert.equal(collectionMatch.collections.length, 1);
    assert.equal(collectionMatch.collections[0].id, 'col-scifi');
  });

  await test('playerAudioPreferences clamps EQ settings and persists custom presets cleanly', () => {
    const clamped = clampEqSettings({
      bassGain: 42,
      midGain: -99,
      trebleGain: 3.6,
      audioBoost: 9.5,
      enabled: true,
      activePreset: 'custom',
      activeCustomPresetId: '  custom-warm  ',
    });
    assert.equal(clamped.bassGain, 15);
    assert.equal(clamped.midGain, -15);
    assert.equal(clamped.trebleGain, 4);
    assert.equal(clamped.audioBoost, 3.0);
    assert.equal(clamped.activeCustomPresetId, 'custom-warm');

    assert.equal(hasActiveCustomEq(DEFAULT_EQ_SETTINGS), false);
    assert.equal(hasActiveCustomEq({ ...DEFAULT_EQ_SETTINGS, ...BUILTIN_EQ_PRESETS.cinematic, enabled: true, activePreset: 'cinematic' }), true);
    assert.equal(hasActiveCustomEq({ ...DEFAULT_EQ_SETTINGS, bassGain: 6, enabled: false }), false);

    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;

    try {
      saveEqSettings({
        bassGain: 5,
        midGain: 2,
        trebleGain: -1,
        audioBoost: 1.4,
        enabled: true,
        activePreset: 'custom',
        activeCustomPresetId: 'custom-late-night',
      });
      const loaded = loadSavedEqSettings();
      assert.equal(loaded.bassGain, 5);
      assert.equal(loaded.audioBoost, 1.4);
      assert.equal(loaded.activePreset, 'custom');
      assert.equal(loaded.activeCustomPresetId, 'custom-late-night');

      const afterSave = saveCustomEqPreset('Late Night Bass', loaded);
      assert.equal(afterSave.length, 1);
      assert.equal(afterSave[0].id, 'custom-late-night-bass');
      assert.equal(loadCustomEqPresets().length, 1);

      const afterDelete = deleteCustomEqPreset('custom-late-night-bass');
      assert.equal(afterDelete.length, 0);
      assert.equal(loadCustomEqPresets().length, 0);
    } finally {
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('musicQueueHelpers sorts multi-disc tracks, shuffles with anchor, cycles repeat, and persists prefs', () => {
    const sorted = sortAlbumTracks([
      { trackNumber: 2, discNumber: 2, title: 'D2T2' },
      { trackNumber: 10, discNumber: 1, title: 'D1T10' },
      { trackNumber: 2, discNumber: 1, title: 'D1T2' },
      { trackNumber: 1, discNumber: 2, title: 'D2T1' },
    ]);
    assert.deepEqual(
      sorted.map((t) => t.title),
      ['D1T2', 'D1T10', 'D2T1', 'D2T2']
    );

    assert.deepEqual(buildTrackQueueOrder(4, false, 2), [0, 1, 2, 3]);
    const shuffled = buildTrackQueueOrder(5, true, 2, () => 0);
    assert.equal(shuffled[0], 2);
    assert.equal(shuffled.length, 5);
    assert.deepEqual([...shuffled].sort((a, b) => a - b), [0, 1, 2, 3, 4]);

    assert.equal(pickRandomTrackIndex(5, () => 0.4), 2);
    assert.equal(cycleRepeatMode('off'), 'all');
    assert.equal(cycleRepeatMode('all'), 'one');
    assert.equal(cycleRepeatMode('one'), 'off');

    assert.equal(getNextQueuePosition(3, 4, 'off'), null);
    assert.equal(getNextQueuePosition(3, 4, 'all'), 0);
    assert.equal(getNextQueuePosition(1, 4, 'off'), 2);
    assert.equal(getPreviousQueuePosition(0, 4, 'off'), null);
    assert.equal(getPreviousQueuePosition(0, 4, 'all'), 3);
    assert.equal(getPreviousQueuePosition(2, 4, 'off'), 1);

    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;
    try {
      saveMusicQueuePrefs({ shuffle: true, repeatMode: 'all' });
      assert.deepEqual(loadMusicQueuePrefs(), { shuffle: true, repeatMode: 'all' });
    } finally {
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('subtitleSyncHelpers clamps offset, formats labels, and shifts cues including startTime=0', () => {
    assert.equal(clampSubtitleOffsetMs(25000), MAX_SUBTITLE_OFFSET_MS);
    assert.equal(clampSubtitleOffsetMs(-25000), MIN_SUBTITLE_OFFSET_MS);
    assert.equal(clampSubtitleOffsetMs(Number.NaN), 0);

    assert.equal(formatSubtitleOffsetSeconds(0), '0.00s');
    assert.equal(formatSubtitleOffsetSeconds(500), '+0.50s');
    assert.equal(formatSubtitleOffsetSeconds(-1250), '-1.25s');

    const cues: CueWithOriginals[] = [
      { startTime: 0, endTime: 2.5 },
      { startTime: 10.0, endTime: 13.0 },
    ];
    const mockTrack = { cues };

    applySubtitleOffsetToTrack(mockTrack, 1500);
    assert.equal(cues[0].originalStartTime, 0);
    assert.equal(cues[0].startTime, 1.5);
    assert.equal(cues[0].endTime, 4.0);
    assert.equal(cues[1].startTime, 11.5);

    applySubtitleOffsetToTrack(mockTrack, -2000);
    assert.equal(cues[0].originalStartTime, 0);
    assert.equal(cues[0].startTime, 0);
    assert.equal(cues[0].endTime, 0.5);
    assert.equal(cues[1].startTime, 8.0);
    assert.equal(cues[1].endTime, 11.0);

    applySubtitleOffsetToTrack(mockTrack, 0);
    assert.equal(cues[0].startTime, 0);
    assert.equal(cues[0].endTime, 2.5);
    assert.equal(cues[1].startTime, 10.0);
  });

  await test('playbackResumeHelpers formats timestamps, gates auto-resume, computes payloads, and resolves episodes', () => {
    assert.equal(formatResumeTimestamp(0), '0:00');
    assert.equal(formatResumeTimestamp(75), '1:15');
    assert.equal(formatResumeTimestamp(3723), '1:02:03');

    assert.equal(shouldAutoResume(5, 1000), false);
    assert.equal(shouldAutoResume(10, 1000), true);
    assert.equal(shouldAutoResume(950, 1000), false);
    assert.equal(shouldAutoResume(949, 1000), true);

    const series: MediaMetadata = {
      id: 'ser-1',
      title: 'Severance',
      type: 'series',
      year: 2022,
      overview: 'Macrodata refinement.',
      genres: ['Sci-Fi', 'Thriller'],
      rating: 8.7,
      posterUrl: 'https://example.com/sev.jpg',
      seasons: [
        {
          seasonNumber: 1,
          episodes: [
            { episodeNumber: 1, seasonNumber: 1, title: 'Good News About Hell' },
            { episodeNumber: 2, seasonNumber: 1, title: 'Half Loop' },
          ],
        },
      ],
    };

    const payload = computeWatchProgressPayload({
      media: series,
      episode: series.seasons![0].episodes![1],
      positionSeconds: 600,
      durationSeconds: 3000,
    });
    assert.equal(payload.id, 'hist-ser-1-s1e2');
    assert.equal(payload.progress_percentage, 20);
    assert.equal(payload.is_completed, 0);
    assert.equal(payload.season_number, 1);
    assert.equal(payload.episode_number, 2);

    const donePayload = computeWatchProgressPayload({
      media: series,
      episode: series.seasons![0].episodes![0],
      positionSeconds: 2900,
      durationSeconds: 3000,
    });
    assert.equal(donePayload.is_completed, 1);

    const histEntries: WatchHistoryItem[] = [
      {
        id: 'h1',
        media_id: 'ser-1',
        series_id: 'ser-1',
        media_type: 'series',
        title: 'Severance',
        season_number: 1,
        episode_number: 1,
        playback_position_seconds: 120,
        duration_seconds: 3000,
        watched_at: '2026-01-01T10:00:00Z',
      },
      {
        id: 'h2',
        media_id: 'ser-1',
        series_id: 'ser-1',
        media_type: 'series',
        title: 'Severance',
        season_number: 1,
        episode_number: 2,
        playback_position_seconds: 600,
        duration_seconds: 3000,
        watched_at: '2026-01-02T10:00:00Z',
      },
    ];
    assert.equal(findResumeHistoryEntry(histEntries, 'ser-1')?.id, 'h2');
    assert.equal(findResumeHistoryEntry(histEntries, 'ser-1', series.seasons![0].episodes![0])?.id, 'h1');
    assert.equal(resolveEpisodeFromHistory(series, histEntries[1])?.title, 'Half Loop');
  });

  await test('srtToVtt converts SRT timestamps, handles BOM/CRLF, detects language, and formats sleep timer', () => {
    const srt = '\uFEFF1\r\n00:00:01,500 --> 00:00:04,250\r\nHello world\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nLine two\r\n';
    assert.equal(isSrtContent(srt), true);
    assert.equal(isVttContent(srt), false);

    const vtt = convertSrtToVtt(srt);
    assert.equal(isVttContent(vtt), true);
    assert.ok(vtt.includes('00:00:01.500 --> 00:00:04.250'));
    assert.ok(vtt.includes('00:01:00.000 --> 00:01:02.000'));
    assert.ok(!vtt.includes(',500'));
    assert.ok(!/^1$/m.test(vtt));

    const parsed = parseSubtitleFileToVtt('Dune.Part.Two.es.srt', srt);
    assert.equal(parsed.language, 'es');
    assert.equal(parsed.label, 'Dune.Part.Two.es');

    const parsedVtt = parseSubtitleFileToVtt('Movie.fr.vtt', vtt);
    assert.equal(parsedVtt.language, 'fr');
    assert.ok(isVttContent(parsedVtt.vttContent));

    assert.equal(formatSleepTimerRemaining(0), '0:00');
    assert.equal(formatSleepTimerRemaining(90), '1:30');
    assert.equal(formatSleepTimerRemaining(3605), '60:05');
  });

  await test('smartCollectionRules evaluates compound rules, summarizes them, and persists to localStorage', () => {
    const library: MediaMetadata[] = [
      {
        id: 'm1',
        title: 'Interstellar',
        type: 'movie',
        year: 2014,
        overview: 'Space exploration epic.',
        genres: ['Sci-Fi', 'Drama'],
        rating: 8.7,
        resolution: '4K',
        posterUrl: '',
      },
      {
        id: 'm2',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: 'Desert planet saga.',
        genres: ['Sci-Fi', 'Adventure'],
        rating: 8.1,
        resolution: '4K HDR',
        posterUrl: '',
      },
      {
        id: 's1',
        title: 'Andor',
        type: 'series',
        year: 2022,
        overview: 'Rebellion begins.',
        genres: ['Sci-Fi', 'Action'],
        rating: 8.4,
        posterUrl: '',
      },
    ];

    const matches = evaluateSmartCollection(library, {
      mediaType: 'movie',
      genre: 'sci-fi',
      minRating: 8.0,
      yearMin: 2015,
      yearMax: 2025,
      keyword: '4k',
    });
    assert.deepEqual(matches.map((m) => m.id), ['m2']);

    assert.equal(
      formatSmartRuleSummary({ mediaType: 'movie', genre: 'Sci-Fi', minRating: 8, yearMin: 2015, keyword: '4K' }),
      'Movies • Genre: Sci-Fi • Rating ≥ 8.0 • 2015+ • "4K"'
    );

    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const g = globalThis as { window?: unknown; localStorage?: unknown };
    const prevWindow = g.window;
    const prevLocalStorage = g.localStorage;
    g.window = { localStorage: mockStorage };
    g.localStorage = mockStorage;
    try {
      saveSmartCollections([
        {
          id: 'sc-1',
          name: '4K Sci-Fi',
          rule: { genre: 'Sci-Fi', keyword: '4K' },
          createdAt: '2026-01-01T00:00:00Z',
        },
      ]);
      const loaded = loadSmartCollections();
      assert.equal(loaded.length, 1);
      assert.equal(loaded[0].name, '4K Sci-Fi');
    } finally {
      if (prevWindow === undefined) delete g.window;
      else g.window = prevWindow;
      if (prevLocalStorage === undefined) delete g.localStorage;
      else g.localStorage = prevLocalStorage;
    }
  });

  await test('watchlistExport generates valid JSON and formula-injection-safe CSV', () => {
    const items: WatchlistItem[] = [
      {
        id: 'w1',
        media_id: 'm1',
        title: '=HYPERLINK("http://evil")',
        media_type: 'movie',
        year: 2024,
        rating: 8.5,
        genres: '["Sci-Fi","Drama"]',
        synopsis: 'Quote "test", line\nbreak',
        added_at: '2026-01-01T00:00:00Z',
      },
    ];
    const csv = buildWatchlistCsv(items);
    const lines = csv.split('\n');
    assert.equal(lines[0], 'Title,Type,Year,Rating,Genres,Synopsis,Added At,Media ID');
    assert.ok(lines[1].includes(`"'=HYPERLINK(""http://evil"")"`));
    assert.ok(lines[1].includes('"Quote ""test"", line break"'));

    const parsedJson = JSON.parse(buildWatchlistJson(items));
    assert.equal(parsedJson.count, 1);
    assert.equal(parsedJson.items[0].media_id, 'm1');
  });

  await test('nfoBatchExport sanitizes archive paths, deduplicates collisions, and produces valid ZIP', async () => {
    assert.equal(sanitizeArchiveEntryName('Movie: Part 1? *2024*'), 'Movie_ Part 1_ _2024_');
    const items: MediaMetadata[] = [
      {
        id: 'dup-1',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: 'First entry',
        genres: ['Sci-Fi'],
        rating: 8.2,
        posterUrl: '',
      },
      {
        id: 'dup-2',
        title: 'Dune',
        type: 'movie',
        year: 2021,
        overview: 'Second entry',
        genres: ['Sci-Fi'],
        rating: 8.2,
        posterUrl: '',
      },
      {
        id: 'ser-1',
        title: 'Severance',
        type: 'series',
        year: 2022,
        overview: 'Show',
        genres: ['Drama'],
        rating: 8.7,
        posterUrl: '',
      },
    ];
    assert.equal(buildNfoEntryPath(items[0]), 'Movies/Dune (2021)/movie.nfo');
    assert.equal(buildNfoEntryPath(items[2]), 'TV Shows/Severance (2022)/tvshow.nfo');

    const { blob, fileCount } = await buildNfoBatchZipBlob(items, {
      'dup-1': '<movie><title>Custom Override</title></movie>',
    });
    assert.equal(fileCount, 3);
    const buffer = await blob.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir).sort();
    assert.deepEqual(names, [
      'Movies/Dune (2021)/movie-dup-2.nfo',
      'Movies/Dune (2021)/movie.nfo',
      'TV Shows/Severance (2022)/tvshow.nfo',
    ]);
    const overrideXml = await zip.file('Movies/Dune (2021)/movie.nfo')?.async('text');
    assert.equal(overrideXml, '<movie><title>Custom Override</title></movie>');
  });

  await test('playbackSpeedHelpers clamps, steps, and formats playback speeds', () => {
    assert.equal(clampPlaybackSpeed(NaN), 1);
    assert.equal(clampPlaybackSpeed(0.1), PLAYBACK_SPEED_MIN);
    assert.equal(clampPlaybackSpeed(9.9), PLAYBACK_SPEED_MAX);
    assert.equal(clampPlaybackSpeed(1.333), 1.33);
    assert.equal(formatPlaybackSpeed(1), '1.0×');
    assert.equal(formatPlaybackSpeed(1.25), '1.25×');
    assert.equal(formatPlaybackSpeed(2), '2.0×');
    assert.equal(stepPlaybackSpeed(1, 'faster'), 1.25);
    assert.equal(stepPlaybackSpeed(1, 'slower'), 0.75);
    assert.equal(stepPlaybackSpeed(2, 'faster'), PLAYBACK_SPEED_MAX);
    assert.equal(stepPlaybackSpeed(0.5, 'slower'), PLAYBACK_SPEED_MIN);
  });

  await test('musicPlaylists creates, dedupes, removes, reorders, and exports M3U', () => {
    const empty = createCustomAudioPlaylist('  Late Night  ', '  Chill cuts ');
    assert.equal(empty.name, 'Late Night');
    assert.equal(empty.description, 'Chill cuts');
    assert.equal(empty.tracks.length, 0);

    const added1 = addTrackToPlaylist(empty, {
      albumId: 'alb-1',
      albumTitle: 'Moon',
      artist: 'Air',
      trackNumber: 1,
      title: 'La Femme',
      duration: '03:54',
      playbackUrl: 'https://example.com/1.flac',
    });
    const deduped = addTrackToPlaylist(added1, {
      albumId: 'alb-1',
      albumTitle: 'Moon',
      artist: 'Air',
      trackNumber: 1,
      title: 'la femme',
      duration: '03:54',
    });
    assert.equal(deduped.tracks.length, 1);

    const added2 = addTrackToPlaylist(deduped, {
      albumId: 'alb-2',
      albumTitle: 'Mezzanine',
      artist: 'Massive Attack',
      trackNumber: 2,
      title: 'Teardrop',
      duration: '05:30',
    });
    assert.equal(added2.tracks.length, 2);

    const moved = moveTrackInPlaylist(added2, added2.tracks[1].id, 'up');
    assert.equal(moved.tracks[0].title, 'Teardrop');
    assert.equal(moved.tracks[1].title, 'La Femme');

    const m3u = buildCustomPlaylistM3u(moved);
    assert.ok(m3u.startsWith('#EXTM3U\n'));
    assert.ok(m3u.includes('Massive Attack - Teardrop'));
    assert.ok(m3u.includes('https://example.com/1.flac'));

    const removed = removeTrackFromPlaylist(moved, moved.tracks[0].id);
    assert.equal(removed.tracks.length, 1);
    assert.equal(removed.tracks[0].title, 'La Femme');
  });

  await test('continueWatching filters completed/dismissed items, dedupes, and sorts newest first', () => {
    const library: MediaMetadata[] = [
      {
        id: 'm1',
        title: 'Arrival',
        type: 'movie',
        year: 2016,
        overview: 'First contact',
        genres: ['Sci-Fi'],
        rating: 8.1,
        posterUrl: '',
      },
      {
        id: 's1',
        title: 'Andor',
        type: 'series',
        year: 2022,
        overview: 'Rebellion',
        genres: ['Sci-Fi'],
        rating: 8.4,
        posterUrl: '',
      },
    ];
    const history: WatchHistoryItem[] = [
      {
        id: 'h-older',
        media_id: 'm1',
        title: 'Arrival',
        media_type: 'movie',
        playback_position_seconds: 600,
        duration_seconds: 3600,
        watched_at: '2026-01-01T10:00:00.000Z',
        is_completed: 0,
      },
      {
        id: 'h-newer',
        media_id: 's1',
        series_id: 's1',
        title: 'Andor',
        media_type: 'series',
        playback_position_seconds: 1200,
        duration_seconds: 2400,
        watched_at: '2026-01-03T10:00:00.000Z',
        is_completed: 0,
      },
      {
        id: 'h-dup-old',
        media_id: 's1',
        series_id: 's1',
        title: 'Andor',
        media_type: 'series',
        playback_position_seconds: 300,
        duration_seconds: 2400,
        watched_at: '2026-01-02T10:00:00.000Z',
        is_completed: 0,
      },
      {
        id: 'h-done',
        media_id: 'm1',
        title: 'Arrival',
        media_type: 'movie',
        playback_position_seconds: 3550,
        duration_seconds: 3600,
        watched_at: '2026-01-04T10:00:00.000Z',
        is_completed: 1,
      },
      {
        id: 'h-album',
        media_id: 'a1',
        title: 'Album',
        media_type: 'album',
        playback_position_seconds: 100,
        duration_seconds: 300,
        watched_at: '2026-01-05T10:00:00.000Z',
        is_completed: 0,
      },
    ];
    const list = buildContinueWatchingList(history, library);
    assert.equal(list.length, 2);
    assert.equal(list[0].media.id, 's1');
    assert.equal(list[0].progressPercent, 50);
    assert.equal(list[1].media.id, 'm1');
    assert.equal(list[1].resumeSeconds, 600);

    const dismissed = buildContinueWatchingList(history, library, new Set(['h-newer']));
    assert.equal(dismissed.length, 2);
    assert.equal(dismissed[0].history.id, 'h-dup-old');
  });

  await test('libraryStatsExport builds CSV, enriched JSON report, and codec/HDR buckets', () => {
    const library: MediaMetadata[] = [
      {
        id: 'm-4k',
        title: 'Blade Runner 2049',
        type: 'movie',
        year: 2017,
        overview: '',
        genres: ['Sci-Fi'],
        rating: 8.5,
        posterUrl: '',
        resolution: '2160p HDR10',
        matchedFilename: 'Blade.Runner.2049.2160p.HEVC.mkv',
      },
      {
        id: 'm-1080',
        title: 'Heat',
        type: 'movie',
        year: 1995,
        overview: '',
        genres: ['Crime'],
        rating: 8.3,
        posterUrl: '',
        matchedFilename: 'Heat.1080p.x264.mkv',
      },
      {
        id: 'alb-flac',
        title: 'Discovery',
        type: 'album',
        year: 2001,
        overview: '',
        genres: ['Electronic'],
        rating: 9.0,
        posterUrl: '',
      },
    ];
    const stats: LibraryDistributionStatsResponse = {
      success: true,
      summary: {
        totalMediaItems: 3,
        totalSizeBytes: 1000,
        totalSizeGB: 42.5,
        movieCount: 2,
        movieSizeGB: 40,
        seriesCount: 0,
        seriesSizeGB: 0,
        albumCount: 1,
        albumSizeGB: 2.5,
        uniqueGenresCount: 3,
        avgRating: 8.6,
        dbFileSizeBytes: 12345,
        totalWatchProgressTracked: 2,
      },
      genreDistribution: [
        {
          genre: '=SUM(A1)',
          totalCount: 1,
          movieCount: 1,
          seriesCount: 0,
          albumCount: 0,
          totalGB: 30,
          avgRating: 8.5,
          percentOfStorage: 70.6,
        },
      ],
      mediaTypeDistribution: [],
      decadeDistribution: [
        {
          decade: '2010s',
          count: 1,
          movieCount: 1,
          seriesCount: 0,
          albumCount: 0,
          totalGB: 30,
        },
      ],
      largestItems: [
        {
          id: 'm-4k',
          title: 'Blade Runner 2049',
          mediaType: 'movie',
          year: 2017,
          rating: 8.5,
          totalGB: 30,
          genres: ['Sci-Fi'],
        },
      ],
    };

    const csv = buildLibraryStatsCsv(stats);
    assert.ok(csv.includes('"' + "'=SUM(A1)" + '"'), 'CSV formula neutralization expected');
    assert.ok(csv.includes('LargestItem'));

    const dist = extractCodecAndHdrDistribution(library);
    assert.equal(dist.resolutions.find((b) => b.name === '4K / UHD')?.count, 1);
    assert.equal(dist.resolutions.find((b) => b.name === 'HDR / Dolby Vision')?.count, 1);
    assert.equal(dist.resolutions.find((b) => b.name === '1080p HD')?.count, 1);
    assert.equal(dist.codecs.find((b) => b.name === 'HEVC / H.265')?.count, 1);
    assert.equal(dist.codecs.find((b) => b.name === 'H.264 / AVC')?.count, 1);
    assert.equal(dist.codecs.find((b) => b.name === 'FLAC / Lossless')?.count, 1);

    const report = buildLibraryStatsReportJson(stats, library);
    assert.ok(report.exportedAt);
    assert.equal(report.summary.totalMediaItems, 3);
    assert.equal(report.codecDistribution.length, 3);
    assert.equal(report.resolutionHdrDistribution.length, 3);
  });

  await test('abLoopAndCapture manages A/B segment points, loop seeks, timestamps, and PNG filenames', () => {
    const withA = setAbPointA(EMPTY_AB_LOOP, 12.345, 120);
    assert.equal(withA.pointA, 12.35);
    assert.equal(withA.enabled, false);

    const tooCloseB = setAbPointB(withA, 12.5, 120);
    assert.equal(tooCloseB.pointB, null);

    const withB = setAbPointB(withA, 25.67, 120);
    assert.equal(withB.pointB, 25.67);
    assert.equal(withB.enabled, true);
    assert.equal(shouldLoopSeek(withB, 20), false);
    assert.equal(shouldLoopSeek(withB, 25.67), true);

    const movedA = setAbPointA(withB, 30, 120);
    assert.equal(movedA.pointB, null);
    assert.equal(movedA.enabled, false);

    const autoA = setAbPointB(EMPTY_AB_LOOP, 10, 120);
    assert.equal(autoA.pointA, 0);
    assert.equal(autoA.pointB, 10);
    assert.equal(autoA.enabled, true);

    assert.equal(formatAbTimestamp(null), '--:--');
    assert.equal(formatAbTimestamp(65), '01:05');
    assert.equal(formatAbTimestamp(3661), '1:01:01');
    assert.equal(buildScreenshotFilename('Dune: Part Two!', 3723), 'Dune_Part_Two-01h02m03s.png');
  });

  await test('mediaCurationHelpers clamps ratings, normalizes tags, sanitizes notes, and builds presets', () => {
    assert.equal(clampUserRating('invalid'), 0);
    assert.equal(clampUserRating(0), 0);
    assert.equal(clampUserRating(0.4), 1);
    assert.equal(clampUserRating(8.6), 9);
    assert.equal(clampUserRating(15), 10);

    assert.deepEqual(
      normalizeCustomTags('Sci-Fi, sci-fi,  Classic ,  , Favorites'),
      ['Sci-Fi', 'Classic', 'Favorites']
    );
    assert.deepEqual(normalizeCustomTags('["4K","4k","Rewatch"]'), ['4K', 'Rewatch']);
    assert.equal(normalizeCustomTags(Array.from({ length: 25 }, (_, i) => `tag-${i}`)).length, 20);

    assert.equal(sanitizePersonalNotes(42), '');
    assert.equal(sanitizePersonalNotes('x'.repeat(2500)).length, 2000);

    assert.ok(BUILT_IN_FILTER_PRESETS.length >= 4);
    const preset = buildFilterPreset(
      '  Evening Sci-Fi  ',
      {
        selectedType: 'movie',
        originFilter: 'all',
        activeCategory: 'sci-fi',
        selectedGenres: ['Sci-Fi'],
        minRating: 7,
        sortBy: 'rating-desc',
      },
      'preset-test'
    );
    assert.equal(preset.id, 'preset-test');
    assert.equal(preset.name, 'Evening Sci-Fi');
    assert.deepEqual(preset.selectedGenres, ['Sci-Fi']);
    assert.equal(preset.searchQuery, '');
  });

  await test('rankSimilarMedia scores genre, director, cast, studio, and decade matches and excludes self', () => {
    const target: MediaMetadata = {
      id: 'm-target',
      type: 'movie',
      title: 'Dune',
      year: 2021,
      overview: 'Desert epic',
      genres: ['Sci-Fi', 'Adventure'],
      rating: 8.2,
      posterUrl: '',
      studio: 'Legendary',
      directors: ['Denis Villeneuve'],
      cast: [{ name: 'Rebecca Ferguson', role: 'Jessica' }],
      recommendedFolderStructure: 'Movies/Dune (2021)',
      recommendedFilenames: [],
    };
    const bestMatch: MediaMetadata = {
      ...target,
      id: 'm-best',
      title: 'Dune: Part Two',
      year: 2024,
      rating: 8.6,
    };
    const genreOnly: MediaMetadata = {
      id: 'm-genre',
      type: 'series',
      title: 'Old Sci-Fi Show',
      year: 1995,
      overview: '',
      genres: ['Sci-Fi'],
      rating: 7.4,
      posterUrl: '',
      recommendedFolderStructure: 'Series/Old Sci-Fi',
      recommendedFilenames: [],
    };
    const unrelated: MediaMetadata = {
      id: 'm-unrelated',
      type: 'album',
      title: 'Ambient Piano',
      year: 2022,
      overview: '',
      genres: ['Classical'],
      rating: 7.9,
      posterUrl: '',
      recommendedFolderStructure: 'Music/Ambient Piano',
      recommendedFilenames: [],
    };

    const ranked = rankSimilarMedia(target, [target, unrelated, genreOnly, bestMatch], 5);
    assert.equal(ranked.length, 2);
    assert.equal(ranked[0].item.id, 'm-best');
    assert.equal(ranked[1].item.id, 'm-genre');
    assert.ok(ranked[0].score > ranked[1].score);
    assert.ok(ranked[0].matchReasons.some((r) => r.includes('Dir: Denis Villeneuve')));
  });

  await test('buildWatchActivitySummary computes windowed totals, streaks, and peak weekday', () => {
    const now = new Date('2026-12-30T12:00:00Z');
    const history: WatchHistoryItem[] = [
      {
        id: 'h1',
        media_id: 'm1',
        media_type: 'movie',
        title: 'Film A',
        playback_position_seconds: 3600,
        is_completed: 1,
        watched_at: '2026-12-30T09:00:00Z',
      },
      {
        id: 'h2',
        media_id: 'm2',
        media_type: 'movie',
        title: 'Film B',
        playback_position_seconds: 1800,
        is_completed: 0,
        watched_at: '2026-12-29T10:00:00Z',
      },
      {
        id: 'h3',
        media_id: 'm3',
        media_type: 'series',
        title: 'Show C',
        playback_position_seconds: 2400,
        is_completed: 1,
        watched_at: '2026-12-28T10:00:00Z',
      },
      {
        id: 'h4',
        media_id: 'm4',
        media_type: 'movie',
        title: 'Older Film',
        playback_position_seconds: 600,
        is_completed: 1,
        watched_at: '2026-12-10T10:00:00Z',
      },
      {
        id: 'h5',
        media_id: 'm5',
        media_type: 'movie',
        title: 'Older Film 2',
        playback_position_seconds: 600,
        is_completed: 1,
        watched_at: '2026-12-11T10:00:00Z',
      },
      {
        id: 'h6',
        media_id: 'm6',
        media_type: 'movie',
        title: 'Older Film 3',
        playback_position_seconds: 600,
        is_completed: 1,
        watched_at: '2026-12-12T10:00:00Z',
      },
      {
        id: 'h7',
        media_id: 'm7',
        media_type: 'movie',
        title: 'Older Film 4',
        playback_position_seconds: 600,
        is_completed: 1,
        watched_at: '2026-12-13T10:00:00Z',
      },
    ];

    const summary = buildWatchActivitySummary(history, 14, now);
    assert.equal(summary.days.length, 14);
    assert.equal(summary.activeDaysInWindow, 3);
    assert.equal(summary.totalMinutesInWindow, 130);
    assert.equal(summary.currentStreakDays, 3);
    assert.equal(summary.longestStreakDays, 4);
    assert.notEqual(summary.peakWeekday, '—');
  });

  await test('subtitleAppearance normalizes config and builds scoped ::cue CSS safely', () => {
    const norm = normalizeSubtitleAppearance({
      fontSize: 'xl',
      color: 'amber',
      backdropOpacity: 0.85,
    });
    assert.deepEqual(norm, { fontSize: 'xl', color: 'amber', backdropOpacity: 0.85 });

    const fallback = normalizeSubtitleAppearance({
      fontSize: 'huge',
      color: 'purple',
      backdropOpacity: 0.2,
    });
    assert.deepEqual(fallback, { fontSize: 'md', color: 'white', backdropOpacity: 0.45 });

    const css = buildSubtitleCueCss('player scope!@#', norm);
    assert.ok(css.startsWith('.playerscope video::cue {'));
    assert.ok(css.includes('font-size: 1.7rem;'));
    assert.ok(css.includes('color: #fde047;'));
    assert.ok(css.includes('background-color: rgba(2, 6, 23, 0.85);'));
  });

  await test('playbackSkipHelpers validates intervals and clamps seek targets', () => {
    assert.equal(SKIP_INTRO_SECONDS, 85);
    assert.equal(normalizeSkipIntervalSeconds(15), 15);
    assert.equal(normalizeSkipIntervalSeconds('30'), 30);
    assert.equal(normalizeSkipIntervalSeconds(99), 10);

    assert.equal(computeSeekTarget(10, -30, 120), 0);
    assert.equal(computeSeekTarget(100, 85, 120), 120);
    assert.equal(computeSeekTarget(20, 85, 240), 105);
    assert.equal(computeSeekTarget(NaN, 15, 200), 15);
  });

  await test('lrcParser parses synced multi-timestamp LRC, skips metadata, and supports plain fallback', () => {
    const synced = parseLrcLyrics(
      [
        '[ti:Sample Track]',
        '[ar:Test Artist]',
        '[00:05.50]First line',
        '[00:10.00][00:25.25]Repeated chorus',
        '[00:18.00]',
      ].join('\n')
    );
    assert.equal(synced.isSynced, true);
    assert.equal(synced.lines.length, 4);
    assert.equal(synced.lines[0].text, 'First line');
    assert.equal(synced.lines[1].timeSeconds, 10);
    assert.equal(synced.lines[2].text, '♪');
    assert.equal(synced.lines[3].timeSeconds, 25.25);

    assert.equal(findActiveLyricIndex(synced.lines, 2), -1);
    assert.equal(findActiveLyricIndex(synced.lines, 6), 0);
    assert.equal(findActiveLyricIndex(synced.lines, 10.5), 1);
    assert.equal(findActiveLyricIndex(synced.lines, 30), 3);
    assert.equal(formatLyricTimestamp(125.4), '02:05');
    assert.equal(buildLyricsTrackKey('Album-1', 'Track One'), 'album-1::track one');

    const plain = parseLrcLyrics('Line one\n\nLine two');
    assert.equal(plain.isSynced, false);
    assert.equal(plain.lines.length, 2);
    assert.equal(plain.lines[0].timeSeconds, null);
  });

  await test('scanDiffReport computes baseline and incremental added/removed/unchanged counts', () => {
    const extracted = extractScanItemPaths([
      { rel_path: 'Movies/A.mkv', is_dir: false },
      { rel_path: '/Movies/A.mkv', is_dir: false },
      { rel_path: 'Movies', is_dir: true },
      { rel_path: 'Movies\\B.mp4', is_dir: false },
    ]);
    assert.deepEqual(extracted, ['Movies/A.mkv', 'Movies/B.mp4']);

    const baseline = computeScanDiffReport(null, extracted);
    assert.equal(baseline.isInitialBaseline, true);
    assert.equal(baseline.addedCount, 2);
    assert.equal(baseline.removedCount, 0);
    assert.equal(baseline.unchangedCount, 0);

    const diff = computeScanDiffReport(extracted, ['Movies/B.mp4', 'Movies/C.mkv', 'Movies/D.mkv'], 1);
    assert.equal(diff.isInitialBaseline, false);
    assert.equal(diff.addedCount, 2);
    assert.equal(diff.removedCount, 1);
    assert.equal(diff.unchangedCount, 1);
    assert.deepEqual(diff.addedPaths, ['Movies/C.mkv']);
    assert.deepEqual(diff.removedPaths, ['Movies/A.mkv']);
    assert.equal(diff.truncated, true);
  });

  await test('backupRestorePreview parses JSON/CSV snapshots and builds merge vs replace payloads', () => {
    const csvParsed = parseBackupFileContent(
      'library.csv',
      'ID,Title,Type,Year,Rating,Genres\nm-1,"Dune, Part Two",movie,2024,8.7,"Sci-Fi;Adventure"'
    );
    assert.equal(csvParsed.preview.sourceFormat, 'csv');
    assert.equal(csvParsed.preview.mediaCount, 1);
    assert.equal(csvParsed.payload.mediaLibrary?.[0].title, 'Dune, Part Two');
    assert.deepEqual(csvParsed.payload.mediaLibrary?.[0].genres, ['Sci-Fi', 'Adventure']);

    const jsonParsed = parseBackupFileContent(
      'backup.json',
      JSON.stringify({
        exportedAt: '2026-12-30T00:00:00Z',
        state: {
          mediaLibrary: [{ id: 'm-1', title: 'Updated A', type: 'movie', year: 2024, overview: '', genres: [], rating: 9, posterUrl: '', recommendedFolderStructure: 'A', recommendedFilenames: [] }],
          customCollections: [{ id: 'c-2', name: 'New Col', source: 'custom', itemIds: ['m-1'], createdAt: '2026-12-30T00:00:00Z' }],
        },
      })
    );
    assert.equal(jsonParsed.preview.sourceFormat, 'json');
    assert.equal(jsonParsed.preview.mediaCount, 1);
    assert.equal(jsonParsed.preview.collectionsCount, 1);

    const existingMedia: MediaMetadata[] = [
      { id: 'm-1', title: 'Old A', type: 'movie', year: 2020, overview: '', genres: [], rating: 7, posterUrl: '', recommendedFolderStructure: 'A', recommendedFilenames: [] },
      { id: 'm-2', title: 'Keep B', type: 'movie', year: 2021, overview: '', genres: [], rating: 8, posterUrl: '', recommendedFolderStructure: 'B', recommendedFilenames: [] },
    ];
    const merged = buildSelectiveRestorePayload(
      jsonParsed.payload,
      { mediaLibrary: true, customCollections: true, sambaTree: false, syncLogs: false, sambaConfig: false, settings: false },
      'merge',
      { mediaLibrary: existingMedia, customCollections: [], sambaTree: [], syncLogs: [] }
    );
    assert.equal(merged.mediaLibrary?.length, 2);
    assert.equal(merged.mediaLibrary?.find((m) => m.id === 'm-1')?.title, 'Updated A');
    assert.equal(merged.customCollections?.length, 1);

    const replaced = buildSelectiveRestorePayload(
      jsonParsed.payload,
      { mediaLibrary: true, customCollections: false, sambaTree: false, syncLogs: false, sambaConfig: false, settings: false },
      'replace',
      { mediaLibrary: existingMedia, customCollections: [], sambaTree: [], syncLogs: [] }
    );
    assert.equal(replaced.mediaLibrary?.length, 1);
    assert.equal(replaced.customCollections, undefined);
  });

  await test('filterCommandPaletteItems matches personal curation tags, notes, and rating tokens', () => {
    const library: MediaMetadata[] = [
      {
        id: 'cur-1',
        type: 'movie',
        title: 'Arrival',
        year: 2016,
        overview: 'First contact linguistics',
        genres: ['Sci-Fi'],
        rating: 7.9,
        posterUrl: '',
        recommendedFolderStructure: 'Movies/Arrival',
        recommendedFilenames: [],
      },
      {
        id: 'cur-2',
        type: 'movie',
        title: 'Heat',
        year: 1995,
        overview: 'LA heist classic',
        genres: ['Crime'],
        rating: 8.3,
        posterUrl: '',
        recommendedFolderStructure: 'Movies/Heat',
        recommendedFilenames: [],
      },
    ];
    const curationMap = {
      'cur-1': {
        userRating: 9,
        customTags: ['Mind-Bending', 'Rewatch'],
        personalNotes: 'Stunning sound design on OLED',
      },
    };

    const byTag = filterCommandPaletteItems({ query: 'Rewatch', mediaLibrary: library, curationMap });
    assert.equal(byTag.media[0]?.id, 'cur-1');

    const byNotes = filterCommandPaletteItems({ query: 'OLED', mediaLibrary: library, curationMap });
    assert.equal(byNotes.media[0]?.id, 'cur-1');

    const byMyRating = filterCommandPaletteItems({ query: 'my:9', mediaLibrary: library, curationMap });
    assert.equal(byMyRating.media[0]?.id, 'cur-1');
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
