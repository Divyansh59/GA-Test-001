import { expect, test } from '@playwright/test';

test('E2E-01: app shell renders cleanly with zero runtime errors', async ({ page }) => {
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

  await expect(page.getByRole('heading', { level: 1, name: 'Playlog' })).toBeVisible();
  await expect(page.getByTestId('runtime-status')).toBeVisible();
  await expect(page.getByTestId('app-shell')).toBeVisible();

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
