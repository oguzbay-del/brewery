import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000001';
const record = {
  id: '0192f1c0-7a3b-7000-8000-000000000002',
  kind: 'ingredient_amount',
  line_ref: 'hop:h1',
  planned: 0.05,
  actual: 0.054,
  percent: 8,
  status: 'open',
  note: null,
  opened_at: '2026-12-01T10:00:00Z',
};

const scenarios = [
  {
    locale: 'en',
    title: 'Deviation record',
    resolve: 'Resolve',
    save: 'Close the deviation',
    resolved: 'Resolved',
    note: 'The recipe amount is updated',
  },
  {
    locale: 'tr',
    title: 'Sapma kaydı',
    resolve: 'Çöz',
    save: 'Sapmayı kapat',
    resolved: 'Çözüldü',
    note: 'Tarif miktarı güncellendi',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E43 closes a record (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/**', (route) => route.fulfill({ json: { items: [] } }));
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({ json: { workspaces: [{ id: workspaceId, mode: 'business' }] } }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      const base = `**/v1/workspaces/${workspaceId}/batches/${batchId}`;
      await page.route(`${base}/actuals?*`, (route) =>
        route.fulfill({
          json: { items: [{ id: 'a1', line_kind: 'hop', line_id: 'h1', line_name: 'Citra' }] },
        }),
      );
      await page.route(`${base}/deviations`, (route) =>
        route.fulfill({ json: { items: [record] } }),
      );
      const patches: unknown[] = [];
      await page.route(`${base}/deviations/${record.id}`, (route) => {
        patches.push(route.request().postDataJSON());
        // The server answers 415 to each other content type.
        expect(route.request().headers()['content-type']).toBe('application/merge-patch+json');
        return route.fulfill({ json: { ...record, status: 'resolved', note: scenario.note } });
      });
      await page.goto(`/#/batches/${batchId}/deviations`);
      await expect(page.getByRole('heading', { name: scenario.title, exact: true })).toBeVisible();

      const screenRoot = page.locator('.e43-screen');
      await screenRoot.getByRole('button', { name: scenario.resolve, exact: true }).click();
      await expect(screenRoot.getByRole('textbox')).toBeFocused();

      const check = async (state: string) => {
        const geometry = await collectGeometryFindings(page);
        const axe = await new AxeBuilder({ page })
          .include('.e43-screen')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const name = `e43-${state}-${scenario.locale}-${width}.png`;
        const path = testInfo.outputPath(name);
        await page.screenshot({ path, fullPage: true, animations: 'disabled' });
        await testInfo.attach(name, { path, contentType: 'image/png' });
        expect(geometry.findings).toEqual([]);
        expect(axe.violations).toEqual([]);
      };
      await check('form');

      await screenRoot.getByRole('textbox').fill(scenario.note);
      await screenRoot.getByRole('button', { name: scenario.save }).click();
      await expect(screenRoot.getByText(scenario.resolved, { exact: true })).toBeVisible();
      expect(patches).toEqual([{ status: 'resolved', note: scenario.note }]);
      await check('resolved');
    });
  }
}
