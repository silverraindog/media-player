import assert from 'node:assert/strict';
import { runPathSanitizerTests } from '../src/utils/pathSanitizer.test';
import { isReadOnlySql } from '../src/server/db/sqlGuard';
import { calculateMediaSizeBytes } from '../src/server/db/mediaSize';
import { createRafBatcher, createRafLatest } from '../src/utils/rafBatcher';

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

  console.log(`\nUnit tests summary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unit test runner failed:', err);
  process.exit(1);
});
