import { expect, test } from '@playwright/test';
import { prove, stubApi, workspaceId, ws } from './uiq-proof';

// E60: the "back to brew day" strip and the "Devam et" card of a half-finished recipe wizard.

const batch = {
  id: 'b1',
  code: 'B-0001',
  name: 'Citra Pale Ale #12',
  stage: 'brewing',
  version: 1,
  recipe_id: 'r1',
  recipe_version_id: 'v1',
};

const answers = {
  [`GET ${ws}/batches`]: { items: [batch], next_cursor: null },
  [`GET ${ws}/batches/b1`]: batch,
  [`GET ${ws}/batches/b1/steps`]: {
    items: [
      { id: 's1', position: 0, kind: 'mash', name: 'Mash', status: 'done', version: 1 },
      {
        id: 's2',
        position: 1,
        kind: 'boil',
        name: 'Boil',
        status: 'running',
        version: 1,
        actual_start_at: new Date(Date.now() - 10 * 60_000).toISOString(),
      },
    ],
    next_cursor: null,
  },
  [`GET ${ws}/batches/b1/brew-day-package`]: {
    content_version: 1,
    created_at: '2026-12-24T08:00:00Z',
    content: { steps: [{ step_id: 's2', duration_min: 60 }] },
  },
  [`GET ${ws}/recipes`]: { items: [], next_cursor: null },
  [`GET ${ws}/folders`]: { items: [], next_cursor: null },
  [`GET ${ws}/tags`]: { items: [], next_cursor: null },
};

const texts = {
  tr: {
    strip: /Demlemeye dön · 2\/2/,
    left: /kaldı/,
    resume: 'Devam et',
    card: /adım 3\/5/,
  },
  en: {
    strip: /Back to brew day · 2\/2/,
    left: /left/,
    resume: 'Continue',
    card: /step 3\/5/,
  },
} as const;

for (const locale of ['tr', 'en'] as const) {
  for (const width of [400, 1280]) {
    test(`E60 return strip and resume card (${locale}, ${width}px)`, async ({ page }, info) => {
      const text = texts[locale];
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, locale, answers);
      await page.addInitScript((key) => {
        localStorage.setItem(
          key,
          JSON.stringify({
            step: 'style',
            kind: 'all_grain',
            equipmentId: '',
            styleGuideId: '',
            styleId: '',
            name: '',
            targets: {
              batchVolume: '',
              efficiency: '',
              originalGravity: '',
              bitterness: '',
              color: '',
            },
          }),
        );
      }, `gristora.recipe_wizard.u1.${workspaceId}`);
      await page.goto('/#/recipes');

      const strip = page.getByRole('link', { name: text.strip });
      await expect(strip).toContainText(text.left);
      await expect(page.getByText(text.card)).toBeVisible();
      await expect(page.getByRole('link', { name: text.resume })).toHaveAttribute(
        'href',
        '#/recipes/new',
      );
      expect((await strip.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
      await prove(page, info, `e60-${locale}-${width}`);

      await strip.click();
      await expect(page).toHaveURL(/#\/batches\/b1\/brew-day$/);
      await expect(page.getByRole('heading', { level: 3, name: /./ })).toBeVisible();
      await expect(strip).toHaveCount(0);
    });
  }
}
