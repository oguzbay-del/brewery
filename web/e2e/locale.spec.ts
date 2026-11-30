import { expect, test, type Page } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

async function stubApi(page: Page): Promise<void> {
  await page.route('**/v1/me/session', async (route) => {
    await route.fulfill({ json: { workspaces: [{ id: workspaceId }] } });
  });
  await page.route('**/v1/meta?*', async (route) => {
    await route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } });
  });
}

test.describe('stored locale tr', () => {
  test('navigation links show the Turkish texts', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('demleme.locale', 'tr'));
    await stubApi(page);
    await page.goto('/');
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link', { name: 'Ana sayfa' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tarifler' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Partiler' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ayarlar' })).toBeVisible();
  });
});

test.describe('browser locale tr-TR', () => {
  test.use({ locale: 'tr-TR' });

  test('navigation links show the Turkish texts', async ({ page }) => {
    await stubApi(page);
    await page.goto('/');
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link', { name: 'Ana sayfa' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tarifler' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Partiler' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Ayarlar' })).toBeVisible();
  });
});

test.describe('browser locale en-US', () => {
  test.use({ locale: 'en-US' });

  test('navigation links show the English texts', async ({ page }) => {
    await stubApi(page);
    await page.goto('/');
    const nav = page.getByRole('navigation');
    await expect(nav.getByRole('link', { name: 'Home' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Recipes' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Batches' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Settings' })).toBeVisible();
  });
});
