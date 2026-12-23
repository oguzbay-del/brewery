import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';

const scenarios = [
  {
    locale: 'en',
    title: 'Start batch',
    volume: 'Volume',
    add: 'Add missing items to the shopping list',
    added: 'Items added or updated: 1',
    openList: 'Open the shopping list',
  },
  {
    locale: 'tr',
    title: 'Parti başlat',
    volume: 'Hacim',
    add: 'Eksikleri alışveriş listesine ekle',
    added: 'Eklenen veya güncellenen kalem: 1',
    openList: 'Alışveriş listesini aç',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E46 starts from a recipe and fills the shopping list (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({ json: { workspaces: [{ id: workspaceId }] } }),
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
      await page.route(`**/v1/workspaces/${workspaceId}/recipes/${recipeId}`, (route) =>
        route.fulfill({
          json: { id: recipeId, draft_version_id: null, approved_version_id: versionId },
        }),
      );
      // The recipe reader and the form both read the versions; the reader can add a query.
      await page.route(new RegExp(`/recipes/${recipeId}/versions(\\?.*)?$`), (route) =>
        route.fulfill({
          json: { items: [{ id: versionId, number: 3, status: 'approved' }], next_cursor: null },
        }),
      );
      const requests: { body: unknown; key: string | undefined }[] = [];
      await page.route(`**/v1/workspaces/${workspaceId}/shopping-list/from-recipe`, (route) => {
        requests.push({
          body: route.request().postDataJSON() as unknown,
          key: route.request().headers()['idempotency-key'],
        });
        return route.fulfill({
          status: 201,
          json: {
            items: [{ id: 'item', ingredient_name: 'Pale malt', quantity: 4.5, unit: 'kg' }],
            covered: [
              {
                ingredient_id: 'hop',
                ingredient_name: 'Citra',
                required: 0.05,
                on_hand: 0.2,
                unit: 'kg',
              },
            ],
            unlinked: ['Orange peel'],
          },
        });
      });
      // E46 opens from the recipe reader in the app shell.
      await page.goto(`/#/recipes/${recipeId}`);
      await page.getByRole('link', { name: scenario.title, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`#/recipes/${recipeId}/start-batch$`));

      const form = page.getByRole('region', { name: scenario.title, exact: true });
      await form.getByRole('spinbutton', { name: scenario.volume }).fill('25');
      const add = form.getByRole('button', { name: scenario.add });
      await add.focus();
      await add.press('Enter');
      await expect(form.getByText(scenario.added)).toBeVisible();
      await expect(add).toBeFocused();
      await expect(form.getByRole('link', { name: scenario.openList })).toHaveAttribute(
        'href',
        '#/',
      );
      expect(requests).toEqual([
        {
          body: { recipe_version_id: versionId, batch_volume_l: 25 },
          key: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        },
      ]);

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.start-batch')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const screenshot = testInfo.outputPath(`e46-${scenario.locale}-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      await testInfo.attach(`e46-${scenario.locale}-${width}.png`, {
        path: screenshot,
        contentType: 'image/png',
      });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
