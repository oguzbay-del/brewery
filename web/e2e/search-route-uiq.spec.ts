import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const title = 'Citra Pale Ale';

const scenarios = [
  {
    locale: 'en',
    nav: 'Search',
    label: 'Search',
    query: 'Search this workspace',
    category: 'Category',
  },
  {
    locale: 'tr',
    nav: 'Ara',
    label: 'Arama',
    query: 'Bu çalışma alanında ara',
    category: 'Kategori',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E36 uses workspace search from the shell (${scenario.locale}, ${width}px)`, async ({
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
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      const requests: string[] = [];
      await page.route(`**/v1/workspaces/${workspaceId}/search?*`, (route) => {
        const params = new URL(route.request().url()).searchParams;
        requests.push(params.toString());
        return route.fulfill({
          json: {
            items: [{ type: 'recipe', id: recipeId, title, rank: 1 }],
          },
        });
      });
      await page.goto('/#/recipes');
      await page.getByRole('link', { name: scenario.nav, exact: true }).click();
      await expect(page).toHaveURL(/#\/search$/);

      const search = page.getByRole('region', { name: scenario.label, exact: true });
      await search.getByRole('combobox', { name: scenario.category }).selectOption('recipe');
      const input = search.getByRole('searchbox', { name: scenario.query });
      await input.fill('citra');
      const result = search.getByRole('button', { name: title });
      await expect(result).toBeVisible();
      expect(requests).toEqual(['q=citra&types=recipe']);

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.workspace-search')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      await testInfo.attach(`e36-${scenario.locale}-${width}.png`, {
        body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
        contentType: 'image/png',
      });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);

      await input.press('ArrowDown');
      await expect(result).toBeFocused();
      await result.press('Enter');
      await expect(page).toHaveURL(new RegExp(`#/recipes/${recipeId}$`));
    });
  }
}
