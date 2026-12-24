import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';

const scenarios = [
  {
    locale: 'en',
    actions: 'Recipe actions',
    manage: 'Manage recipe',
    name: 'Recipe name',
    save: 'Save name',
    remove: 'Delete recipe',
    cancel: 'Cancel',
    wizard: 'Type and method',
    next: 'Next',
    addEquipment: 'Add an equipment profile',
  },
  {
    locale: 'tr',
    actions: 'Tarif işlemleri',
    manage: 'Tarifi yönet',
    name: 'Tarif adı',
    save: 'Adı kaydet',
    remove: 'Tarifi sil',
    cancel: 'Vazgeç',
    wizard: 'Tür ve yöntem',
    next: 'İleri',
    addEquipment: 'Ekipman profili ekle',
  },
] as const;

async function mockApi(page: Page, locale: string) {
  await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
  await page.route('**/v1/**', (route) =>
    route.fulfill({ json: { items: [], next_cursor: null } }),
  );
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { workspaces: [{ id: workspaceId }] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
  );
}

async function expectClean(page: Page, include: string) {
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(geometry.findings).toEqual([]);
  expect(axe.violations).toEqual([]);
}

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E11 recipe actions (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockApi(page, scenario.locale);
      await page.route(`**/v1/workspaces/${workspaceId}/tags?*`, (route) =>
        route.fulfill({ json: { items: [{ id: 'tag', name: 'Hoppy' }], next_cursor: null } }),
      );
      await page.route(`**/v1/workspaces/${workspaceId}/recipes/${recipeId}`, (route) =>
        route.fulfill({
          json: { id: recipeId, name: 'House pale ale', tag_ids: [], version: 1 },
        }),
      );
      await page.goto(`/#/recipes/${recipeId}`);

      const actions = page.getByRole('region', { name: scenario.actions, exact: true });
      await actions.getByRole('button', { name: scenario.manage }).click();
      await expect(actions.getByRole('textbox', { name: scenario.name })).toHaveValue(
        'House pale ale',
      );
      await expect(actions.getByRole('button', { name: scenario.save })).toBeVisible();
      await page.screenshot({
        path: testInfo.outputPath(`e11-actions-${scenario.locale}-${width}.png`),
        fullPage: true,
        animations: 'disabled',
      });
      await expectClean(page, '.recipe-actions');

      await actions.getByRole('button', { name: scenario.remove }).click();
      await page.getByRole('button', { name: scenario.cancel }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test(`E01 wizard without equipment (${scenario.locale}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockApi(page, scenario.locale);
      await page.goto('/#/recipes/new');

      await page.getByRole('combobox', { name: scenario.wizard }).selectOption('all_grain');
      await page.getByRole('button', { name: scenario.next, exact: true }).click();
      const link = page.getByRole('link', { name: scenario.addEquipment });
      await expect(link).toHaveAttribute('href', '#/settings/equipment');
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expectClean(page, '.recipe-wizard');
    });
  }
}
