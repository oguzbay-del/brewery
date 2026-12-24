import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000011';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';

const scenarios = [
  {
    locale: 'en',
    title: 'Actual amounts',
    input: 'Actual amount of Cascade (kg)',
    typed: '0.055',
    save: 'Save Cascade',
    notice: 'A deviation record was opened for this line.',
    deduct: 'Deduct from stock',
    movements: 'Stock movements',
    skipped: 'Skipped lines',
  },
  {
    locale: 'tr',
    title: 'Gerçek miktarlar',
    input: 'Cascade gerçek miktarı (kg)',
    typed: '0,055',
    save: 'Cascade miktarını kaydet',
    notice: 'Bu satır için sapma kaydı açıldı.',
    deduct: 'Stoktan düş',
    movements: 'Stok hareketleri',
    skipped: 'Atlanan satırlar',
  },
] as const;

const actual = {
  id: 'actual-1',
  line_kind: 'fermentable',
  line_id: 'malt-line',
  planned_amount_kg: 4.5,
  actual_amount_kg: 4.6,
  deviation_kg: 0.1,
  deviation_pct: 2.2,
  notes: null,
  updated_at: '2026-12-01T00:00:00Z',
  version: 1,
};

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E15 records an actual amount and deducts stock (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({
          json: { workspaces: [{ id: workspaceId, permissions: ['batch.record', 'stock.move'] }] },
        }),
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
      const batch = {
        id: batchId,
        name: 'House IPA',
        code: 'B-0001',
        stage: 'brewing',
        recipe_version_id: versionId,
        version: 2,
      };
      await page.route(new RegExp('/batches(\\?.*)?$'), (route) =>
        route.fulfill({ json: { items: [batch], next_cursor: null } }),
      );
      await page.route(`${base}/batches/${batchId}`, (route) => route.fulfill({ json: batch }));
      await page.route(`${base}/batches/${batchId}/summary`, (route) =>
        route.fulfill({
          json: {
            batch,
            plan: { volume_l: 20 },
            actual: {},
            steps: { done: 0, total: 0, items: [] },
          },
        }),
      );
      await page.route(`${base}/recipe-versions/${versionId}`, (route) =>
        route.fulfill({
          json: {
            fermentables: [
              { id: 'malt-line', ingredient_id: 'malt', name: 'Pale ale malt', amount_kg: 4.5 },
            ],
            hops: [{ id: 'hop-line', ingredient_id: 'hop', name: 'Cascade', amount_kg: 0.05 }],
            yeasts: [{ id: 'yeast-line', name: 'SafAle US-05', amount_kg: 0, use_packages: true }],
            miscs: [{ id: 'misc-line', name: 'Lactic acid', amount: 0.01, is_liquid: true }],
            water_additions: [],
          },
        }),
      );
      await page.route(`${base}/batches/${batchId}/actuals`, (route) =>
        route.fulfill({ json: { items: [actual] } }),
      );
      const writes: { url: string; body: unknown; key: string | undefined }[] = [];
      await page.route(`${base}/batches/${batchId}/actuals/hop/hop-line`, (route) => {
        writes.push({ url: 'actual', body: route.request().postDataJSON(), key: undefined });
        return route.fulfill({
          json: {
            ...actual,
            id: 'actual-2',
            line_kind: 'hop',
            line_id: 'hop-line',
            planned_amount_kg: 0.05,
            actual_amount_kg: 0.055,
            deviation_kg: 0.005,
            deviation_pct: 10,
          },
        });
      });
      await page.route(`${base}/batches/${batchId}/stock-deduction`, (route) => {
        writes.push({
          url: 'deduct',
          body: null,
          key: route.request().headers()['idempotency-key'],
        });
        return route.fulfill({
          json: {
            batch_id: batchId,
            movements: [{ id: 'm-1', lot_id: 'lot-1', quantity: -4.6 }],
            skipped: [{ ingredient_id: 'hop', amount: 0.055, reason: 'no_lot' }],
            warnings: [
              {
                kind: 'negative_stock',
                ingredient_id: 'malt',
                ingredient_name: 'Pale ale malt',
                quantity: -0.6,
              },
            ],
          },
        });
      });
      await page.route(new RegExp('/stock/lots(\\?.*)?$'), (route) =>
        route.fulfill({
          json: {
            items: [{ id: 'lot-1', ingredient_name: 'Pale ale malt', lot_code: 'L-7', unit: 'kg' }],
            next_cursor: null,
          },
        }),
      );

      await page.goto('/#/batches');
      await page.getByRole('button', { name: /House IPA/ }).click();
      const actuals = page.getByRole('region', { name: scenario.title, exact: true });
      await expect(actuals.getByRole('table')).toBeVisible();
      await actuals.getByRole('textbox', { name: scenario.input }).fill(scenario.typed);
      const save = actuals.getByRole('button', { name: scenario.save });
      await save.focus();
      await save.press('Enter');
      await expect(actuals.getByText(scenario.notice)).toBeVisible();
      await actuals.getByRole('button', { name: scenario.deduct }).click();
      await expect(actuals.getByRole('list', { name: scenario.movements })).toBeVisible();
      await expect(actuals.getByRole('list', { name: scenario.skipped })).toBeVisible();
      expect(writes).toEqual([
        { url: 'actual', body: { actual_amount_kg: 0.055 }, key: undefined },
        { url: 'deduct', body: null, key: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown },
      ]);

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.actuals')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const screenshot = testInfo.outputPath(`e15-actuals-${scenario.locale}-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      await testInfo.attach(`e15-actuals-${scenario.locale}-${width}.png`, {
        path: screenshot,
        contentType: 'image/png',
      });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
