import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

const scenarios = [
  { locale: 'en', title: 'Units', field: 'Gravity', option: 'Plato (°P)', saved: 'Saved.' },
  {
    locale: 'tr',
    title: 'Birimler',
    field: 'Yoğunluk',
    option: 'Plato (°P)',
    saved: 'Kaydedildi.',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E08 saves a unit preference (${scenario.locale}, ${width}px)`, async ({ page }) => {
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
      const patches: unknown[] = [];
      await page.route(`**/v1/workspaces/${workspaceId}/me/settings`, (route) => {
        const patching = route.request().method() === 'PATCH';
        if (patching) patches.push(route.request().postDataJSON());
        return route.fulfill({
          headers: { ETag: patching ? '"1"' : '"0"' },
          json: {
            settings: patching ? { gravity_unit: 'plato' } : {},
            version: patching ? 1 : 0,
            updated_at: null,
          },
        });
      });
      await page.goto('/#/settings');
      const section = page.locator('.unit-settings');
      await expect(section.getByRole('heading', { name: scenario.title })).toBeVisible();
      await section.getByRole('button', { name: new RegExp(scenario.field) }).click();
      await page.getByRole('option', { name: scenario.option }).click();
      await expect(section.getByText(scenario.saved)).toBeVisible();
      expect(patches).toEqual([{ gravity_unit: 'plato' }]);

      // The hidden native select of react-aria is not visible content (as in screen-routes-uiq).
      await page.addStyleTag({
        content: '[data-testid="hidden-select-container"] { display: none !important; }',
      });
      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.unit-settings')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
