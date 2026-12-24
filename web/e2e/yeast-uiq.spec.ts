import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000001';
const yeastId = '0192f1c0-7a3b-7000-8000-000000000002';

const harvest = (id: string, generation: number, parent: string | null) => ({
  id,
  batch_id: batchId,
  generation,
  parent_harvest_id: parent,
  strain_id: yeastId,
  amount_ml: 250,
  viability_pct: 92,
  harvested_at: '2026-12-01T08:00:00Z',
  notes: null,
});

const scenarios = [
  {
    locale: 'en',
    title: 'Yeast management',
    amount: 'Harvested amount',
    submit: 'Record harvest',
    saved: 'The harvest was recorded.',
  },
  {
    locale: 'tr',
    title: 'Maya yönetimi',
    amount: 'Hasat miktarı',
    submit: 'Hasat kaydet',
    saved: 'Hasat kaydedildi.',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E25 lists and records yeast harvests (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({
          json: {
            session: { csrf_token: 'token' },
            workspaces: [{ id: workspaceId, mode: 'business', permissions: ['recipe.edit'] }],
          },
        }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({
          json: { modules: [{ id: 'core', enabled: true, read_only: false }] },
        }),
      );
      const base = `/v1/workspaces/${workspaceId}`;
      await page.route(`**${base}/yeast-harvests?*`, (route) =>
        route.fulfill({
          json: { items: [harvest('h2', 2, 'h1'), harvest('h1', 1, null)], next_cursor: null },
        }),
      );
      await page.route(`**${base}/ingredients?*`, (route) =>
        route.fulfill({ json: { items: [{ id: yeastId, name: 'US-05' }], next_cursor: null } }),
      );
      await page.route(`**${base}/batches`, (route) =>
        route.fulfill({
          json: {
            items: [{ id: batchId, code: 'B-0001', name: 'House IPA', stage: 'fermenting' }],
            next_cursor: null,
          },
        }),
      );
      const bodies: unknown[] = [];
      await page.route(`**${base}/batches/${batchId}/yeast-harvests`, (route) => {
        bodies.push(route.request().postDataJSON() as unknown);
        return route.fulfill({ status: 201, json: harvest('h3', 1, null) });
      });
      await page.goto(`/#/yeast?batch=${batchId}`);
      const screen = page.locator('.e25-screen');
      await expect(screen.getByRole('heading', { name: scenario.title })).toBeVisible();
      await screen.getByRole('textbox', { name: scenario.amount }).fill('300');
      await screen.getByRole('button', { name: scenario.submit }).click();
      await expect(screen.getByText(scenario.saved)).toBeVisible();
      expect(bodies).toMatchObject([{ amount_ml: 300, source_generation: 0 }]);

      // The kit keeps a hidden native select for form autofill (as in screen-routes-uiq) and
      // a 1 px live region that announces the typed number to screen readers.
      await page.addStyleTag({
        content:
          '[data-testid="hidden-select-container"], [data-live-announcer] { display: none !important; }',
      });
      // The click scrolled to the form; the geometry check reads the page from its top.
      await page.evaluate(() => window.scrollTo(0, 0));
      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.e25-screen')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const screenshot = testInfo.outputPath(`e25-${scenario.locale}-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
