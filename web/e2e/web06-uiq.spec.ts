import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';

// Browser proof of the WEB-06 screens E52-E55, E57, E59 and E61 (#856).

const at = '2026-12-01T08:00:00Z';
const stamps = { version: 1, created_at: at, updated_at: at };

const ingredient = {
  id: 'i1',
  kind: 'fermentable',
  name: 'Floor-malted Maris Otter from the valley maltings',
  manufacturer: 'Crisp',
  source: 'user',
  detail: {},
  ...stamps,
};

const batch = {
  id: 'b1',
  code: 'B-2026-014',
  name: 'Winter porter with roasted barley and dark sugar',
  stage: 'fermenting',
  planned_date: '2026-12-10',
  target_volume_l: 1200,
  ...stamps,
};

const answers = {
  [`GET ${ws}/ingredients`]: { items: [ingredient], next_cursor: null },
  [`POST ${ws}/water-profiles`]: { id: 'w1', kind: 'source', name: 'Well water', ...stamps },
  [`GET ${ws}/equipment`]: {
    items: [{ id: 'e1', name: 'Three vessel system', efficiency_pct: 72, ...stamps }],
    next_cursor: 'next',
  },
  [`POST ${ws}/equipment/e1/calibration-proposal`]: {
    current_efficiency_pct: 72,
    proposal: { efficiency_pct: 74.5, spread_pct: 1.2, based_on: 2 },
  },
  [`GET ${ws}/equipment/e1/calibration-suggestion`]: {
    equipment_id: 'e1',
    equipment_version: 1,
    current_efficiency_pct: 72,
    suggested_efficiency_pct: 68.4,
    batches_used: 3,
    can_suggest: true,
    reason: null,
  },
  [`GET ${ws}/batches`]: {
    items: [batch, { ...batch, id: 'b2', code: 'B-2026-015', stage: 'planned' }],
    next_cursor: 'next',
  },
  [`GET ${ws}/me/notification-preferences`]: {
    timezone: 'Europe/Istanbul',
    push_enabled: true,
    email_enabled: false,
    daily_summary: true,
    summary_time: '08:00',
    quiet_start: '22:00',
    quiet_end: '07:00',
  },
  [`GET ${ws}/package-types`]: {
    items: [
      {
        id: 'p1',
        kind: 'keg',
        name: 'Keg 30 L',
        volume_l: 30,
        material: 'Stainless steel',
        system: true,
        ...stamps,
      },
    ],
  },
  [`GET ${ws}/notifications`]: {
    items: [
      {
        id: 'n1',
        status: 'open',
        priority: 1,
        text_key: 'ui.notifications.preferences_error_title',
        params: {},
        batch_id: 'b1',
        created_at: at,
      },
    ],
    next_cursor: null,
  },
};

const copy = {
  en: {
    create: 'Create',
    formError: 'Check the form values.',
    water: 'Well water',
    saved: 'Saved.',
    volume: 'Wort volume (L)',
    extract: 'Wort extract (°P)',
    malt: 'Malt weight (kg)',
    propose: 'Calculate brewhouse yield',
    apply: 'Apply suggestion',
    yieldResult: '74.5%',
    loadMore: 'Load more',
    save: 'Save',
    ignore: 'Ignore',
    critical: 'Critical',
  },
  tr: {
    create: 'Oluştur',
    formError: 'Form değerlerini kontrol et.',
    water: 'Kuyu suyu',
    saved: 'Kaydedildi.',
    volume: 'Şerbet hacmi (L)',
    extract: 'Şerbet ekstraktı (°P)',
    malt: 'Malt ağırlığı (kg)',
    propose: 'Kazan verimini hesaplat',
    apply: 'Öneriyi uygula',
    yieldResult: '%74,5',
    loadMore: 'Daha fazla yükle',
    save: 'Kaydet',
    ignore: 'Yok say',
    critical: 'Kritik',
  },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    const text = copy[locale];
    const tag = `${locale}-${width}`;
    test.describe(`WEB-06 screens (${locale}, ${width}px)`, () => {
      test.use({ viewport: { width, height: 900 } });
      test.beforeEach(async ({ page }) => {
        await stubApi(page, locale, answers);
      });

      test('E52 custom ingredient', async ({ page }, testInfo) => {
        await page.goto('/#/ingredients/new');
        const main = page.getByRole('main');
        await expect(main.getByText(ingredient.name)).toBeVisible();
        await main.getByRole('button', { name: text.create, exact: true }).click();
        await expect(main.getByText(text.formError)).toBeVisible();
        await prove(page, testInfo, `e52-${tag}`);
      });

      test('E53 water report', async ({ page }, testInfo) => {
        await page.goto('/#/water-reports');
        const main = page.getByRole('main');
        const submit = main.locator('button[type="submit"]');
        await submit.click();
        await prove(page, testInfo, `e53-required-${tag}`);
        await main.getByRole('textbox').first().fill(text.water);
        await submit.click();
        await expect(main.getByText(text.saved)).toBeVisible();
        await prove(page, testInfo, `e53-saved-${tag}`);
      });

      test('E54 calibration proposal', async ({ page }, testInfo) => {
        await page.goto('/#/calibration');
        const main = page.getByRole('main');
        await expect(main.getByRole('combobox')).toBeVisible();
        for (const [label, value] of [
          [text.volume, '25'],
          [text.extract, '12'],
          [text.malt, '5'],
        ] as const) {
          for (const field of await main.getByRole('spinbutton', { name: label }).all()) {
            await field.fill(value);
          }
        }
        await main.getByRole('button', { name: text.propose }).click();
        await expect(main.getByText(text.yieldResult)).toBeVisible();
        await expect(main.getByRole('button', { name: text.apply })).toBeVisible();
        await prove(page, testInfo, `e54-${tag}`);
      });

      test('E55 operator view', async ({ page }, testInfo) => {
        await page.goto('/#/operator');
        const main = page.getByRole('main');
        await expect(main.getByText(batch.name).first()).toBeVisible();
        await expect(main.getByRole('button', { name: text.loadMore })).toBeVisible();
        await prove(page, testInfo, `e55-${tag}`);
      });

      test('E57 notification routing', async ({ page }, testInfo) => {
        await page.goto('/#/settings/notifications');
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: text.save, exact: true })).toBeVisible();
        await prove(page, testInfo, `e57-${tag}`);
      });

      test('E59 package types', async ({ page }, testInfo) => {
        await page.goto('/#/settings/package-types');
        const main = page.getByRole('main');
        await expect(main.getByText('Keg 30 L')).toBeVisible();
        await prove(page, testInfo, `e59-${tag}`);
      });

      test('E61 notification inbox', async ({ page }, testInfo) => {
        await page.goto('/#/notifications');
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: text.ignore })).toBeVisible();
        await expect(main.getByRole('definition').nth(1)).toHaveText(text.critical);
        await prove(page, testInfo, `e61-${tag}`);
      });
    });
  }
}
