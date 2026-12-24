import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const at = '2026-11-29T08:20:00Z';

const scenarios = [
  { locale: 'en', title: 'Production board', stale: 'Data is old · ' },
  { locale: 'tr', title: 'Üretim panosu', stale: 'Veri eski · ' },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E09 marks an old reading (${scenario.locale}, ${width}px)`, async ({ page }) => {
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
          json: { modules: [{ id: 'production', enabled: true, read_only: false }] },
        }),
      );
      const batch = { recipe_name: 'Pale Ale', day: 3, last_reading_at: at };
      await page.route(`**/v1/workspaces/${workspaceId}/production/board`, (route) =>
        route.fulfill({
          json: {
            columns: [
              {
                stage: 'fermenting',
                batches: [
                  { ...batch, batch_id: 'b1', reading_stale: true },
                  { ...batch, batch_id: 'b2', recipe_name: 'Stout', reading_stale: false },
                ],
              },
            ],
            unassigned_vessels: [],
          },
        }),
      );
      await page.goto('/#/production');
      await expect(page.getByRole('heading', { name: scenario.title })).toBeVisible();
      await expect(page.getByText(scenario.stale)).toHaveCount(1);

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.production-board')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
