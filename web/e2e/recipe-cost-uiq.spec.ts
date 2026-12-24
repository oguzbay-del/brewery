import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';

const scenarios = [
  {
    locale: 'en',
    line: 'Cost · $1.84 / L',
    mark: 'estimated',
    note: '2 ingredients have no price',
  },
  { locale: 'tr', line: 'Maliyet · $1,84 / L', mark: 'tahmini', note: '2 malzemenin fiyatı yok' },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E02 shows the cost per litre (${scenario.locale}, ${width}px)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({
          json: { workspaces: [{ id: workspaceId, permissions: ['cost.view'] }] },
        }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      await page.route(`**/v1/workspaces/${workspaceId}/recipes/${recipeId}`, (route) =>
        route.fulfill({
          json: {
            id: recipeId,
            name: 'Pale Ale',
            draft_version_id: null,
            approved_version_id: versionId,
          },
        }),
      );
      await page.route(new RegExp(`/recipes/${recipeId}/versions(\\?.*)?$`), (route) =>
        route.fulfill({
          json: { items: [{ id: versionId, number: 3, status: 'approved' }], next_cursor: null },
        }),
      );
      await page.route(`**/v1/workspaces/${workspaceId}/recipe-versions/${versionId}`, (route) =>
        route.fulfill({
          json: {
            id: versionId,
            number: 3,
            status: 'approved',
            fermentables: [],
            hops: [],
            yeasts: [],
            miscs: [],
            water_additions: [],
            calc_summary: null,
          },
        }),
      );
      const skipped = { kind: 'misc', name: 'Irish moss', reason: 'no_price' };
      await page.route(`**/recipe-versions/${versionId}/cost`, (route) =>
        route.fulfill({
          json: {
            cost_per_l: '1.841',
            currency: 'USD',
            estimated: true,
            lines: [],
            unpriced: [
              { ...skipped, line_id: 'a' },
              { ...skipped, line_id: 'b' },
            ],
            volume_l: 23,
          },
        }),
      );
      await page.goto(`/#/recipes/${recipeId}`);
      const cost = page.locator('.e02__cost');
      await expect(cost.locator('.e02__cost-line')).toContainText(scenario.line);
      await expect(cost.getByText(scenario.mark)).toBeVisible();
      await expect(cost.getByText(scenario.note)).toBeVisible();

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.e02__cost')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
