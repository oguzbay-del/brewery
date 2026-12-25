import { expect, test } from '@playwright/test';
import { prove, stubApi, workspaceId, ws } from './uiq-proof';

const version = '0192f1c0-7a3b-7000-8000-000000000002';
const ions = {
  calcium_mg_l: 50,
  magnesium_mg_l: 10,
  sodium_mg_l: 15,
  sulfate_mg_l: 40,
  chloride_mg_l: 30,
  bicarbonate_mg_l: 150,
};
const scenarios = [
  {
    locale: 'en',
    mash: 'Mash water (L)',
    action: 'Best match',
    fit: 'Best fit water',
    gypsum: /^Gypsum/,
  },
  {
    locale: 'tr',
    mash: 'Mash suyu (L)',
    action: 'En yakın eşleşme',
    fit: 'En yakın su',
    gypsum: /^Alçı taşı/,
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E12 finds the best fit (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        'GET /v1/me/session': {
          session: { csrf_token: 'token' },
          user: { id: 'u1' },
          workspaces: [{ id: workspaceId, mode: 'home', permissions: ['recipe.edit'] }],
        },
        [`GET ${ws}/recipe-versions/${version}`]: {
          id: version,
          recipe_id: 'r1',
          number: 1,
          status: 'draft',
          version: 1,
          fermentables: [],
          hops: [],
          yeasts: [],
          miscs: [],
          water_additions: [],
          water_snapshot: null,
        },
        [`GET ${ws}/water-profiles`]: {
          items: [
            { id: 'p1', name: 'Tap', kind: 'source', ph: 7.5, ...ions },
            { id: 'p2', name: 'Pale ale', kind: 'target', ...ions, calcium_mg_l: 100 },
          ],
        },
        [`POST ${ws}/tools/profile-match`]: {
          mash: [{ salt: 'gypsum', amount_g: 3.5 }],
          sparge: [{ salt: 'calcium_chloride', amount_g: 2 }],
          best_fit: {
            calcium_ppm: 101,
            magnesium_ppm: 10,
            sodium_ppm: 15,
            sulfate_ppm: 140,
            chloride_ppm: 60,
            bicarbonate_ppm: 150,
          },
        },
      });
      await page.goto(`/#/recipes/${version}/water`);
      const main = page.getByRole('main');
      // No source water is stored yet: the user picks one.
      await main.locator('.kit-select-trigger').first().click();
      await page.getByRole('option', { name: 'Tap' }).click();
      await main.getByLabel(scenario.mash).fill('15');
      await main.getByRole('button', { name: scenario.action }).click();
      await expect(main.getByText(scenario.fit)).toBeVisible();
      await expect(main.getByRole('textbox', { name: scenario.gypsum })).toHaveValue(/^3[.,]5$/);

      await prove(page, testInfo, `e12-match-${scenario.locale}-${width}`);
    });
  }
}
