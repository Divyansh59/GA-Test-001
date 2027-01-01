import { expect, test } from '@playwright/test';

test('E2E-01: Collector Shelf Home, Stats, and Sessions render cleanly with zero runtime errors', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.goto('/');

  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.getByTestId('custom-titlebar')).toBeVisible();
  await expect(page.getByTestId('titlebar-status-pill')).toBeVisible();
  await expect(page.getByTestId('spotlight-card')).toBeVisible();
  await expect(page.getByTestId('live-session-timer')).toBeVisible();
  await expect(page.getByTestId('recent-games-list')).toBeVisible();

  await page.getByTestId('nav-stats').click();
  await expect(page.getByTestId('stats-view')).toBeVisible();
  await expect(page.getByTestId('stats-cassette-timeline')).toBeVisible();

  await page.getByTestId('nav-sessions').click();
  await expect(page.getByTestId('sessions-view')).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('E2E-02/03/04: Developer Mode unlocks demo session start, idle pause, resume, and navigation', async ({
  page,
}) => {
  await page.goto('/');

  // Demo controls are tucked behind Developer Mode in Settings.
  await expect(page.getByTestId('demo-start-btn')).toHaveCount(0);
  await page.getByTestId('nav-settings').click();
  await page.getByTestId('setting-developer-mode').check();
  await page.getByTestId('nav-overview').click();

  await page.getByTestId('demo-start-btn').click();
  await expect(page.getByTestId('tracker-state-label')).toHaveText('Tracking active play');
  await expect(page.getByTestId('live-session-timer')).toBeVisible();

  await page.getByTestId('demo-toggle-idle-btn').click();
  await expect(page.getByTestId('tracker-state-label')).toHaveText('Paused — idle detected');

  await page.getByTestId('demo-toggle-idle-btn').click();
  await expect(page.getByTestId('tracker-state-label')).toHaveText('Tracking active play');

  await page.getByTestId('nav-library').click();
  await expect(page.getByTestId('library-view')).toBeVisible();
  await page.getByTestId('nav-overview').click();
  await expect(page.getByTestId('overview-view')).toBeVisible();
});
