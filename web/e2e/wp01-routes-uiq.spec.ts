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
    if (
      pathname === '/v1/workspaces/workspace-1/recipe-versions/v-1' &&
      route.request().method() === 'GET'
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'v-1',
          recipe_id: 'recipe-1',
          number: 1,
          status: 'published',
          version: 1,
          boil_time_min: 60,
          boil_volume_l: 26,
          calc_summary: { ibu: 38 },
          hops: [
            {
              id: 'hop-1',
              name: 'Magnum',
              amount_kg: 0.019,
              alpha_pct: 12,
              usage: 'boil',
              time_min: 60,
            },
          ],
        }),
      });
      return;
    }
    if (
      pathname === '/v1/workspaces/workspace-1/batches/b-1/steps' &&
      route.request().method() === 'GET'
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'step-1',
              batch_id: 'b-1',
              position: 0,
              kind: 'boil',
              name: 'Boil',
              planned_start_at: null,
              planned_end_at: null,
              actual_start_at: null,
              actual_end_at: null,
              status: 'pending',
              input_source: null,
              version: 1,
            },
          ],
          next_cursor: null,
        }),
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
      if (routeHash === '#/recipes/v-1/boil') {
        await expect(page.getByRole('rowheader', { name: 'Magnum' })).toBeVisible();
        await expect(page.getByText('38 IBU')).toBeVisible();
      }
      if (routeHash === '#/batches/b-1/paper') {
        await expect(page.getByRole('rowheader', { name: '1. Boil' })).toBeVisible();
      }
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

test('geometry allows scroll content and reports an overflowing frame or document', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.setContent(
    '<main data-scroll-region style="width: 200px; overflow-x: auto"><div style="width: 400px; height: 40px"></div></main>',
  );

  const scrollContent = await collectGeometryFindings(page);
  expect(scrollContent.findings).toEqual([]);

  await page.setContent(
    '<main data-scroll-region style="width: 400px; overflow-x: auto"><div style="height: 40px"></div></main>',
  );
  const scrollFrame = await collectGeometryFindings(page);
  expect(
    scrollFrame.findings.some(
      (finding) =>
        finding.category === 'element-out-of-viewport' &&
        finding.element?.selector.endsWith('main'),
    ),
  ).toBe(true);

  await page.setContent('<div style="width: 400px; height: 40px"></div>');
  const documentOverflow = await collectGeometryFindings(page);
  expect(
    documentOverflow.findings.some(
      (finding) => finding.category === 'document-horizontal-overflow',
    ),
  ).toBe(true);
});
