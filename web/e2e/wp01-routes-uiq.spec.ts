import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const routes = [
  '#/recipes/v-1/boil',
  '#/recipes/v-1/calculation',
  '#/recipes/mash',
  '#/batches/b-1/paper',
  '#/batches/b-1/deviations',
  '#/lots/lot-1/traceability?name=LOT-1',
  '#/access/invitations',
  '#/ingredients/custom',
  '#/equipment/calibration',
  '#/settings/notifications',
  '#/settings/package-types',
] as const;

const viewports = [
  { name: 'phone', width: 320, height: 800 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1366, height: 1024 },
] as const;

test.beforeEach(async ({ page }) => {
  await page.route('**/v1/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/v1/me/session') {
      await route.fulfill({ json: { workspaces: [{ id: 'workspace-1' }] } });
      return;
    }
    if (pathname === '/v1/meta') {
      await route.fulfill({
        json: {
          modules: [
            { id: 'core', enabled: true, read_only: false },
            { id: 'production', enabled: true, read_only: false },
            { id: 'team', enabled: true, read_only: false },
          ],
        },
      });
      return;
    }
    await route.fulfill({
      status: 403,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        code: 'forbidden',
        status: 403,
        title: 'Forbidden',
        type: '/errors/forbidden',
      }),
    });
  });
});

for (const viewport of viewports) {
  for (const routeHash of routes) {
    test(`${viewport.name} ${routeHash} is responsive and accessible`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto(`/${routeHash}`, { waitUntil: 'load' });
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => window.location.hash))
        .toBe(routeHash.slice(routeHash.indexOf('#')));

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      const screenshot = await page.screenshot({ fullPage: true, animations: 'disabled' });
      await testInfo.attach(
        `wp01-${viewport.name}-${routeHash.replaceAll(/[^a-z0-9]+/gi, '-')}.png`,
        {
          body: screenshot,
          contentType: 'image/png',
        },
      );

      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}

test('WP-01 deep links update without a page reload', async ({ page }) => {
  await page.goto('/#/recipes/mash', { waitUntil: 'load' });
  await expect(page.getByRole('region', { name: 'The mash request failed' })).toBeVisible();

  await page.evaluate(() => {
    window.location.hash = '#/batches/b-1/deviations';
  });

  await expect(page.getByRole('region', { name: 'Batch deviations' })).toBeVisible();
});
