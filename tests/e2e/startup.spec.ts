import { expect, test } from '@playwright/test';

test('the app renders after startup and navigation remains interactive', async ({ page }, testInfo) => {
  const browserErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (error) => browserErrors.push(error.stack || error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
      console.log(`[browser console:error] ${message.text()}`);
    }
  });

  await page.route('**/api/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    let response: Record<string, unknown> = { success: true };

    if (pathname === '/api/vault/state') {
      response = { success: true, hasSavedState: false, state: {} };
    } else if (pathname === '/api/db/watchlist') {
      response = { success: true, watchlist: [], count: 0 };
    } else if (pathname === '/api/media/curation/all') {
      response = {
        success: true,
        curation: {
          'e2e-movie-1': {
            userRating: 9,
            customTags: ['Rewatch', 'Reference'],
            personalNotes: 'Great cinematography',
          },
        },
      };
    } else if (pathname === '/api/db/history') {
      response = {
        success: true,
        history: [
          {
            id: 'hist-e2e-1',
            media_id: 'e2e-movie-1',
            media_type: 'movie',
            title: 'Blade Runner 2049',
            duration_seconds: 9800,
            playback_position_seconds: 4900,
            progress_percentage: 50,
            is_completed: 0,
            watched_at: new Date().toISOString(),
          },
        ],
        stats: {
          totalWatched: 1,
          moviesWatched: 1,
          seriesEpisodesWatched: 0,
          albumsPlayed: 0,
          completedCount: 0,
          totalSecondsWatched: 4900,
          totalHoursWatched: 1.4,
        },
      };
    } else if (pathname === '/api/db/media' || pathname === '/api/media') {
      response = {
        success: true,
        items: [
          {
            id: 'e2e-movie-1',
            media_type: 'movie',
            title: 'Blade Runner 2049',
            synopsis: 'A blade runner unearths a long-buried secret.',
            year: 2017,
            rating: 8.1,
            genres: JSON.stringify(['Sci-Fi', 'Thriller']),
            recommended_folder: 'Movies/Blade Runner 2049 (2017)',
          },
        ],
        count: 1,
      };
    } else if (pathname === '/api/playlists') {
      response = { success: true, playlists: [] };
    } else if (pathname === '/api/samba/network-diagnostics') {
      response = {
        success: true,
        server: '127.0.0.1',
        share: 'media',
        mountPath: '/Volumes/media',
        target: '127.0.0.1/media',
        smbVersion: 'SMB 3.1.1',
        smbDialect: 'SMB 3.1.1',
        smbCapabilities: [],
        isMounted: false,
        smbSource: 'test',
        ping: {
          samples: [],
          packetsSent: 0,
          packetsReceived: 0,
          packetLossPercent: 0,
          minLatencyMs: 0,
          avgLatencyMs: 0,
          maxLatencyMs: 0,
          jitterMs: 0,
        },
        smbPort445: { open: false, latencyMs: 0 },
        netbiosPort139: { open: false, latencyMs: 0 },
        qualityRating: 'good',
        healthScore: 100,
        timestamp: new Date().toISOString(),
        logs: [],
      };
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(response),
    });
  });

  try {
    await page.goto('/');
    await expect(page.getByText('Initializing SambaVault Application view...')).toBeHidden();

    const searchTab = page.locator('#tab-search');
    await expect(searchTab).toBeVisible();
    await expect(page.getByRole('main').first()).toBeVisible();
    await expect(searchTab).toHaveClass(/bg-indigo-600/);

    // Verify keyboard shortcuts modal opens from header button and closes with Escape
    const shortcutsBtn = page.locator('#header-shortcuts-btn');
    await expect(shortcutsBtn).toBeVisible();
    await shortcutsBtn.click();
    await expect(page.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeHidden();

    // Navigate to Watch History and confirm Watch Activity & Viewing Streaks timeline renders
    await page.locator('#tab-history').click();
    await expect(page.getByText(/Watch Activity & Viewing Streaks/i)).toBeVisible();

    // Navigate to Settings and verify interactive state and no error boundary recovery
    await page.locator('#tab-settings').click();
    await expect(page.getByRole('heading', { name: 'SambaVault Settings & Schedule' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'SambaVault Application View Recovered' })).toHaveCount(0);
    await expect(page.locator('#tab-settings')).toHaveClass(/bg-indigo-600/);
    await expect.poll(() =>
      page.locator('#root').evaluate((root) => getComputedStyle(root).pointerEvents)
    ).not.toBe('none');

    expect(browserErrors, 'Uncaught browser errors during startup').toEqual([]);
  } finally {
    await testInfo.attach('browser-diagnostics', {
      body: JSON.stringify({ browserErrors, consoleErrors }, null, 2),
      contentType: 'application/json',
    });
  }
});
