import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const ingredient = {
  id: '0192f1c0-7a3b-7000-8000-000000000001',
  kind: 'hop',
  source: 'library',
  name: 'Citra',
  manufacturer: 'Yakima Chief Hops',
  origin: 'US',
  notes: 'Grapefruit, mango, lychee and other tropical fruit; use it late in the boil.',
  detail: {
    alpha_pct: 13.4,
    alpha_min_pct: 11,
    alpha_max_pct: 15,
    beta_pct: 3.8,
    form: 'pellet',
    total_oil_min_ml_per_100g: 2.2,
    total_oil_max_ml_per_100g: 2.8,
    myrcene_pct: 47.3,
    humulene_pct: 10.6,
    aroma: ['grapefruit', 'mango', 'lychee', 'tropical_fruit', 'lily_of_the_valley'],
  },
};

const scenarios = [
  {
    locale: 'en',
    select: 'Select ingredient: Citra',
    detail: 'Ingredient detail',
    error: 'Error',
    retry: 'Retry',
    aroma: /^grapefruit, mango/,
  },
  {
    locale: 'tr',
    select: 'Malzeme seç: Citra',
    detail: 'Malzeme detayı',
    error: 'Stok yüklenemedi',
    retry: 'Yeniden dene',
    aroma: /^greyfurt, mango/,
  },
] as const;

async function check(page: Page, testInfo: TestInfo, name: string) {
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .include('.inventory-read-view')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' });
  expect(geometry.findings).toEqual([]);
  expect(axe.violations).toEqual([]);
}

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E17 opens an ingredient from the inventory (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/**', (route) => route.fulfill({ json: { items: [] } }));
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({ json: { workspaces: [{ id: workspaceId, mode: 'home' }] } }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({
          json: {
            modules: [
              { id: 'core', enabled: true, read_only: false },
              { id: 'stock', enabled: true, read_only: false },
            ],
          },
        }),
      );
      const base = `**/v1/workspaces/${workspaceId}`;
      await page.route(`${base}/stock/totals`, (route) =>
        route.fulfill({ json: { items: [], warnings: [] } }),
      );
      await page.route(new RegExp(`/ingredients(\\?.*)?$`), (route) =>
        route.fulfill({ json: { items: [ingredient], next_cursor: null } }),
      );
      let reads = 0;
      await page.route(`${base}/ingredients/${ingredient.id}`, (route) => {
        reads += 1;
        return reads === 1
          ? route.fulfill({ status: 500, json: { code: 'internal' } })
          : route.fulfill({ json: ingredient });
      });
      await page.route(`${base}/ingredients/${ingredient.id}/recipes`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                recipe_id: '0192f1c0-7a3b-7000-8000-000000000002',
                name: 'Citra Pale Ale with a long recipe name for the narrow screen',
                version_id: '0192f1c0-7a3b-7000-8000-000000000003',
                version_number: 3,
                status: 'approved',
                lines: [
                  { usage: 'whirlpool', amount: 0.05, unit: 'kg', time_min: 20 },
                  { usage: 'dry_hop', amount: 0.06, unit: 'kg', time_min: 4320 },
                ],
              },
            ],
            next_cursor: null,
          },
        }),
      );
      await page.route(`${base}/ingredients/${ingredient.id}/substitutes`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                ingredient_id: '0192f1c0-7a3b-7000-8000-000000000004',
                name: 'Mosaic',
                origin: 'US',
              },
              {
                ingredient_id: '0192f1c0-7a3b-7000-8000-000000000005',
                name: 'Galaxy',
                origin: 'AU',
              },
            ],
          },
        }),
      );
      await page.goto('/#/stock/inventory');
      await page.getByRole('button', { name: scenario.select }).click();

      const detail = page.getByRole('region', { name: scenario.detail, exact: true });
      await expect(detail.getByText(scenario.error)).toBeVisible();
      await check(page, testInfo, `e17-error-${scenario.locale}-${width}`);

      await detail.getByRole('button', { name: scenario.retry }).click();
      await expect(detail.getByText(ingredient.manufacturer)).toBeVisible();
      await expect(detail.getByRole('link', { name: /^Citra Pale Ale/ })).toBeVisible();
      await expect(detail.getByText(scenario.aroma)).toBeVisible();
      await expect(detail.getByText('Mosaic')).toBeVisible();
      await check(page, testInfo, `e17-detail-${scenario.locale}-${width}`);
    });
  }
}
