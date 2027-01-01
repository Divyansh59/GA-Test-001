import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('E2E-05 (AC-11): Library search, source filter, sort, Grid/List toggle, rescan, and add custom game', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('nav-library').click();
  await expect(page.getByTestId('library-view')).toBeVisible();

  // Source filter -> Steam shows 3 seeded Steam games
  await page.getByTestId('filter-source-steam').click();
  await expect(page.getByTestId('library-items').locator('> button')).toHaveCount(3);

  // Search narrows results
  await page.getByTestId('library-search').fill('Balatro');
  await expect(page.getByTestId('library-items').locator('> button')).toHaveCount(1);
  await expect(page.getByTestId('library-game-steam:2379780')).toBeVisible();

  // Clear search & filter, sort A-Z, toggle List/Grid
  await page.getByTestId('library-search').fill('');
  await page.getByTestId('filter-source-all').click();
  await page.getByTestId('library-sort').selectOption('title');
  await expect(page.getByTestId('library-items').locator('> button').first()).toContainText('Balatro');

  await page.getByTestId('library-view-list').click();
  await expect(page.getByTestId('library-items')).toHaveAttribute('data-view-mode', 'list');
  await page.getByTestId('library-view-grid').click();
  await expect(page.getByTestId('library-items')).toHaveAttribute('data-view-mode', 'grid');

  // Rescan works cleanly
  await page.getByTestId('rescan-library-btn').click();
  await expect(page.getByTestId('rescan-status')).toContainText('Scan complete');

  // Add custom game & verify persistence across reload
  await page.getByTestId('add-custom-game-btn').click();
  await expect(page.getByTestId('add-game-modal')).toBeVisible();
  await page.getByTestId('custom-game-title').fill('Factorio');
  await page.getByTestId('custom-game-exe').fill('C:\\Games\\Factorio\\bin\\x64\\factorio.exe');
  await page.getByTestId('add-game-submit').click();
  await expect(page.getByTestId('library-view')).toContainText('Factorio');

  await page.reload();
  await page.getByTestId('nav-library').click();
  await expect(page.getByTestId('library-view')).toContainText('Factorio');
});

test('E2E-06 (AC-12): Game Detail shows stats, 14-day chart, persists notes and idle override', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('nav-library').click();
  await page.getByTestId('library-game-steam:1145350').click();

  await expect(page.getByTestId('game-detail-view')).toBeVisible();
  await expect(page.getByTestId('detail-total-active')).toBeVisible();
  await expect(page.getByTestId('detail-idle-excluded')).toBeVisible();
  await expect(page.getByTestId('detail-session-count')).toHaveText('3');
  await expect(page.getByTestId('detail-14day-chart')).toBeVisible();
  await expect(page.getByTestId('session-log-table')).toBeVisible();

  await page.getByTestId('game-idle-override').selectOption('10');
  await page.getByTestId('game-notes-input').fill('Cleared Tartarus with Axe aspect');
  await page.getByTestId('save-game-notes-btn').click();
  await expect(page.getByTestId('notes-saved-hint')).toBeVisible();

  await page.reload();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('library-game-steam:1145350').click();
  await expect(page.getByTestId('game-idle-override')).toHaveValue('10');
  await expect(page.getByTestId('game-notes-input')).toHaveValue('Cleared Tartarus with Axe aspect');
});

test('E2E-07 (AC-13): Destructive actions require confirmation (Cancel preserves, Confirm persists)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('nav-library').click();
  await page.getByTestId('library-game-steam:1145350').click();

  // Delete session: Cancel keeps row
  await page.getByTestId('delete-session-demo_sess_1').click();
  await expect(page.getByTestId('confirm-danger-dialog')).toBeVisible();
  await page.getByTestId('confirm-danger-cancel').click();
  await expect(page.getByTestId('session-row-demo_sess_1')).toBeVisible();

  // Delete session: Confirm removes row and persists
  await page.getByTestId('delete-session-demo_sess_1').click();
  await page.getByTestId('confirm-danger-confirm').click();
  await expect(page.getByTestId('session-row-demo_sess_1')).toHaveCount(0);

  await page.reload();
  await page.getByTestId('nav-library').click();
  await page.getByTestId('library-game-steam:1145350').click();
  await expect(page.getByTestId('session-row-demo_sess_1')).toHaveCount(0);

  // Remove game: Cancel keeps game, Confirm removes
  await page.getByTestId('remove-game-btn').click();
  await page.getByTestId('confirm-danger-cancel').click();
  await expect(page.getByTestId('game-detail-view')).toBeVisible();

  await page.getByTestId('remove-game-btn').click();
  await page.getByTestId('confirm-danger-confirm').click();
  await expect(page.getByTestId('library-view')).toBeVisible();
  await expect(page.getByTestId('library-game-steam:1145350')).toHaveCount(0);

  // Settings Clear All Data clears games/sessions while preserving settings
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('setting-idle-minutes').fill('12');
  await page.getByTestId('clear-all-data-btn').click();
  await page.getByTestId('confirm-danger-confirm').click();

  await expect(page.getByTestId('setting-idle-minutes')).toHaveValue('12');
  await page.getByTestId('nav-overview').click();
  await expect(page.getByTestId('metric-games-tracked')).toHaveText('0');
});

test('E2E-08 (AC-14): JSON/CSV exports produce valid files and settings persist across reload', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('settings-view')).toBeVisible();

  await page.getByTestId('setting-idle-minutes').fill('15');
  await page.getByTestId('setting-launch-startup').check();

  const jsonDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-json-btn').click();
  const jsonDownload = await jsonDownloadPromise;
  const jsonPath = await jsonDownload.path();
  expect(jsonPath).toBeTruthy();
  const jsonParsed = JSON.parse(await readFile(jsonPath, 'utf8')) as {
    schemaVersion: number;
    settings: { idleThresholdMs: number };
    games: unknown[];
  };
  expect(jsonParsed.schemaVersion).toBe(1);
  expect(jsonParsed.settings.idleThresholdMs).toBe(15 * 60_000);
  expect(jsonParsed.games.length).toBeGreaterThan(0);

  const csvDownloadPromise = page.waitForEvent('download');
  await page.getByTestId('export-csv-btn').click();
  const csvDownload = await csvDownloadPromise;
  const csvPath = await csvDownload.path();
  expect(csvPath).toBeTruthy();
  const csvText = await readFile(csvPath, 'utf8');
  expect(csvText.split('\n')[0]).toBe(
    'session_id,game_id,game_title,source,started_at_iso,ended_at_iso,active_ms,idle_excluded_ms,status',
  );
  await expect(page.getByTestId('export-status')).toContainText('Exported CSV');

  await page.reload();
  await page.getByTestId('nav-settings').click();
  await expect(page.getByTestId('setting-idle-minutes')).toHaveValue('15');
  await expect(page.getByTestId('setting-launch-startup')).toBeChecked();
});
