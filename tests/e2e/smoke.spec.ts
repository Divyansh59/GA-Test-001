import { expect, test } from '@playwright/test';

test('E2E-01: Overview renders cleanly with zero runtime errors', async ({ page }) => {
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

  await expect(page.getByRole('heading', { level: 1, name: 'Overview' })).toBeVisible();
  await expect(page.getByTestId('app-shell')).toBeVisible();
  await expect(page.getByTestId('custom-titlebar')).toBeVisible();
  await expect(page.getByTestId('titlebar-status-pill')).toBeVisible();
  await expect(page.getByTestId('runtime-status')).toBeVisible();
  await expect(page.getByTestId('spotlight-card')).toBeVisible();
  await expect(page.getByTestId('overview-7day-chart')).toBeVisible();
  await expect(page.getByTestId('overview-7day-chart')).toContainText('Today');
  await expect(page.getByTestId('recent-games-list')).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('E2E-02/03/04: Demo session starts, pauses on idle, resumes, and navigates via rail', async ({
  page,
}) => {
  await page.goto('/');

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
