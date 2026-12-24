import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';

// Browser proof of E06, fermentation readings, and E07, inventory (#851).

const at = '2026-12-01T08:00:00Z';
const stamps = { version: 1, created_at: at, updated_at: at };

const ingredient = {
  id: 'i1',
  kind: 'fermentable',
  name: 'Floor-malted Maris Otter from the valley maltings',
  manufacturer: 'Crisp',
  origin: 'United Kingdom',
  notes: 'Lot sheet: https://example.com/certificates/maris-otter-2026-autumn-harvest',
  source: 'user',
  detail: { color_srm: 3, yield_pct: 81 },
  ...stamps,
};

const measurement = { id: 'm1', kind: 'sg', value: 1.048, source: 'manual', measured_at: at };

const answers = {
  [`GET ${ws}/batches/b1/measurements`]: {
    items: [measurement, { ...measurement, id: 'm2', measured_at: '2026-12-03T08:00:00Z' }],
    next_cursor: 'next',
  },
  [`GET ${ws}/batches/b1`]: {
    id: 'b1',
    recipe_version_id: 'v1',
    started_at: at,
    ...stamps,
  },
  [`GET ${ws}/batches/b1/steps`]: { items: [], next_cursor: null },
  [`GET ${ws}/recipe-versions/v1`]: {
    id: 'v1',
    fermentation_snapshot: { steps: [{ name: 'Primary', temp_c: 19, days: 7 }] },
  },
  [`GET ${ws}/stock/totals`]: {
    items: [
      { ingredient_id: 'i1', ingredient_name: ingredient.name, unit: 'kg', quantity: 42.5 },
      { ingredient_id: 'i2', ingredient_name: 'Citra', unit: 'kg', quantity: -0.2 },
    ],
    warnings: [
      { kind: 'negative_stock', ingredient_id: 'i2', ingredient_name: 'Citra', quantity: -0.2 },
    ],
  },
  [`GET ${ws}/stock/lots`]: {
    items: [
      {
        id: 'l1',
        ingredient_id: 'i1',
        ingredient_name: ingredient.name,
        lot_code: 'LOT-2026-000000000000000000000014',
        quantity: 42.5,
        unit: 'kg',
      },
    ],
    next_cursor: 'next',
  },
  [`GET ${ws}/ingredients`]: { items: [ingredient], next_cursor: null },
  [`GET ${ws}/ingredients/i1`]: ingredient,
};

const copy = {
  en: { value: '1.048', warning: 'Citra: -0.2 kg' },
  tr: { value: '1,048', warning: 'Citra: -0,2 kg' },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    const tag = `${locale}-${width}`;
    test.describe(`batch and stock screens (${locale}, ${width}px)`, () => {
      test.use({ viewport: { width, height: 900 } });
      test.beforeEach(async ({ page }) => {
        await stubApi(page, locale, answers);
      });

      test('E06 fermentation readings', async ({ page }, testInfo) => {
        await page.goto('/#/batches/b1/fermentation');
        const main = page.getByRole('main');
        await expect(main.getByRole('cell', { name: copy[locale].value }).first()).toBeVisible();
        await expect(main.getByRole('img')).toBeVisible();
        await prove(page, testInfo, `e06-${tag}`);
      });

      test('E07 inventory and ingredient detail', async ({ page }, testInfo) => {
        await page.goto('/#/stock/inventory');
        const main = page.getByRole('main');
        // The warning and the total row show the same amount with its unit.
        await expect(main.getByText(copy[locale].warning)).toHaveCount(2);
        const open = main.getByRole('button', { name: new RegExp(ingredient.name) });
        await open.click();
        await expect(main.getByRole('definition').first()).toBeVisible();
        await prove(page, testInfo, `e07-${tag}`);
      });
    });
  }
}
