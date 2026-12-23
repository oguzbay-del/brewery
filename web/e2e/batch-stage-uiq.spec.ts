import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000011';

const scenarios = [
  {
    locale: 'en',
    next: 'Start brew day',
    cancel: 'Cancel batch',
    keep: 'Keep the batch',
    after: 'Current stage: Brewing',
    brewDay: 'Open brew day',
    sheet: 'Move to fermentation',
    og: 'Actual original gravity (SG)',
    volume: 'Volume into the fermenter (L)',
    save: 'Save',
    moved: 'The batch is now in fermentation.',
  },
  {
    locale: 'tr',
    next: 'Demleme gününü başlat',
    cancel: 'Partiyi iptal et',
    keep: 'Partiyi tut',
    after: 'Şimdiki aşama: Demleniyor',
    brewDay: 'Demleme gününü aç',
    sheet: 'Fermantasyona al',
    og: 'Gerçek başlangıç yoğunluğu (SG)',
    volume: 'Fermentöre giren hacim (L)',
    save: 'Kaydet',
    moved: 'Parti artık fermantasyonda.',
  },
] as const;

async function check(page: Page, testInfo: TestInfo, include: string, name: string) {
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const screenshot = testInfo.outputPath(name);
  await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });
  expect(geometry.findings).toEqual([]);
  expect(axe.violations).toEqual([]);
}

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E15 and E04 move a batch to fermentation (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({
          json: { workspaces: [{ id: workspaceId, permissions: ['batch.record'] }] },
        }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      const base = `**/v1/workspaces/${workspaceId}`;
      let batch = { id: batchId, name: 'House IPA', code: 'B-0001', stage: 'planned', version: 2 };
      await page.route(new RegExp('/batches(\\?.*)?$'), (route) =>
        route.fulfill({ json: { items: [batch], next_cursor: null } }),
      );
      await page.route(`${base}/batches/${batchId}`, (route) => route.fulfill({ json: batch }));
      await page.route(`${base}/batches/${batchId}/summary`, (route) =>
        route.fulfill({ json: { batch, steps: { done: 0, total: 0, items: [] } } }),
      );
      await page.route(`${base}/batches/${batchId}/actuals`, (route) =>
        route.fulfill({ json: { items: [] } }),
      );
      await page.route(`${base}/batches/${batchId}/steps`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                id: 'step-pitch',
                batch_id: batchId,
                name: 'Pitch yeast',
                kind: 'pitch',
                position: 1,
                status: 'pending',
                version: 1,
              },
            ],
            next_cursor: null,
          },
        }),
      );
      await page.route(`${base}/batches/${batchId}/brew-day-package`, (route) =>
        route.fulfill({ status: 404, json: { code: 'not_found' } }),
      );
      const writes: unknown[] = [];
      await page.route(`${base}/batches/${batchId}/transitions`, (route) => {
        const body = route.request().postDataJSON() as { to_stage: string };
        writes.push([route.request().headers()['if-match'], body.to_stage]);
        batch = { ...batch, stage: body.to_stage, version: batch.version + 1 };
        return route.fulfill({ json: batch });
      });
      await page.route(`${base}/batches/${batchId}/measurements`, (route) => {
        writes.push('measurements');
        return route.fulfill({ json: { created: 2, duplicates: 0, items: [] } });
      });

      await page.goto('/#/batches');
      await page.getByRole('button', { name: /House IPA/ }).click();
      await page.getByRole('button', { name: scenario.cancel, exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.getByRole('button', { name: scenario.keep }).click();
      await page.getByRole('button', { name: scenario.next }).click();
      await expect(page.getByText(scenario.after)).toBeVisible();
      await check(page, testInfo, '.batches', `e15-stage-${scenario.locale}-${width}.png`);

      await page.getByRole('button', { name: scenario.brewDay }).click();
      await page.getByRole('button', { name: scenario.sheet }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(scenario.og).fill('1.052');
      await dialog.getByLabel(scenario.volume).fill('19');
      await check(page, testInfo, '.kit-dialog', `e04-sheet-${scenario.locale}-${width}.png`);
      const save = dialog.getByRole('button', { name: scenario.save });
      expect((await save.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await save.click();
      await expect(page.getByText(scenario.moved)).toBeVisible();
      expect(writes).toEqual([['"2"', 'brewing'], 'measurements', ['"3"', 'fermenting']]);
    });
  }
}
