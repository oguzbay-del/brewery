import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const copy = {
  en: {
    yeast: 'Yeast',
    cells: 'Cells per pack (billion)',
    hint: 'Read the number from the package.',
  },
  tr: {
    yeast: 'Maya',
    cells: 'Paketteki hücre (milyar)',
    hint: 'Sayıyı paketin üzerinden oku.',
  },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    test(`E13 asks for the cells of a pack (${locale}, ${width}px)`, async ({ page }, testInfo) => {
      const text = copy[locale];
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
      await page.route('**/v1/**', (route) => route.fulfill({ json: { items: [] } }));
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({ json: { workspaces: [{ id: workspaceId, mode: 'home' }] } }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      await page.route(new RegExp('/ingredients\\?kind=yeast'), (route) =>
        route.fulfill({
          json: {
            items: [{ id: 'y1', name: 'Seed yeast', kind: 'yeast', detail: { form: 'liquid' } }],
            next_cursor: null,
          },
        }),
      );
      await page.goto('/#/recipes/mash');
      const starter = page.locator('.mash-starter');
      await starter.getByRole('combobox', { name: text.yeast }).selectOption('y1');
      await expect(starter.getByRole('spinbutton', { name: text.cells })).toBeVisible();
      await expect(starter.getByText(text.hint)).toBeVisible();
      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.mash-starter')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const path = testInfo.outputPath(`e13-cells-${locale}-${width}.png`);
      await page.screenshot({ path, fullPage: true, animations: 'disabled' });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
