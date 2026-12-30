import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './screen-geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';
const lineId = '0192f1c0-7a3b-7000-8000-000000000003';

const scenarios = [
  { locale: 'en', label: 'Share', value: '85.7%' },
  { locale: 'tr', label: 'Pay', value: '%85,7' },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E02 shows the grain bill share (${scenario.locale}, ${width}px)`, async ({ page }) => {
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
            fermentables: [{ id: lineId, name: 'Pale Ale malt', amount_kg: 4.5 }],
            hops: [],
            yeasts: [],
            miscs: [],
            water_additions: [],
            calc_summary: { fermentable_shares: [{ line_id: lineId, share_pct: 85.7 }] },
          },
        }),
      );
      await page.goto(`/#/recipes/${recipeId}`);
      const reader = page.locator('.recipe-version-reader__content');
      await expect(reader.getByText(scenario.label, { exact: true })).toBeVisible();
      await expect(reader.getByText(scenario.value)).toBeVisible();
      await expect(reader.locator('.recipe-version-reader__share span')).toBeVisible();

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.recipe-version-reader__content')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
