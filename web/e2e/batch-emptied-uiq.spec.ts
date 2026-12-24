import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000011';
const vesselId = '0192f1c0-7a3b-7000-8000-000000000021';
const packagingAt = '2026-12-20T09:00:00Z';
const cleanedAt = '2026-12-20T14:00:00.000Z';

const scenarios = [
  {
    locale: 'en',
    complete: 'Complete batch',
    field: 'Time the tank was emptied',
    error: 'The time cannot be before the batch went into the tank.',
    clear: 'Clear the time',
    after: 'Current stage: Completed',
  },
  {
    locale: 'tr',
    complete: 'Partiyi tamamla',
    field: 'Tankın boşaltıldığı zaman',
    error: 'Zaman, partinin tanka girdiği zamandan önce olamaz.',
    clear: 'Zamanı sil',
    after: 'Şimdiki aşama: Tamamlandı',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E15 completes a batch with the tank time (${scenario.locale}, ${width}px)`, async ({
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
      let batch = {
        id: batchId,
        name: 'House IPA',
        code: 'B-0001',
        stage: 'packaging',
        version: 7,
      };
      await page.route(new RegExp('/batches(\\?.*)?$'), (route) =>
        route.fulfill({ json: { items: [batch], next_cursor: null } }),
      );
      await page.route(`${base}/batches/${batchId}`, (route) => route.fulfill({ json: batch }));
      await page.route(`${base}/batches/${batchId}/summary`, (route) =>
        route.fulfill({
          json: {
            batch,
            steps: { done: 0, total: 0, items: [] },
            stage_events: [{ to_stage: 'packaging', occurred_at: packagingAt }],
          },
        }),
      );
      await page.route(`${base}/batches/${batchId}/actuals`, (route) =>
        route.fulfill({ json: { items: [] } }),
      );
      await page.route(`${base}/tank-tour?*`, (route) =>
        route.fulfill({
          json: { items: [{ vessel_id: vesselId, vessel_name: 'FV-1', batch_id: batchId }] },
        }),
      );
      await page.route(`${base}/cip-runs?*`, (route) =>
        route.fulfill({
          json: { items: [{ started_at: cleanedAt, result: 'pass' }], next_cursor: null },
        }),
      );
      const bodies: unknown[] = [];
      await page.route(`${base}/batches/${batchId}/transitions`, (route) => {
        bodies.push(route.request().postDataJSON());
        if (bodies.length === 1) {
          return route.fulfill({
            status: 422,
            json: {
              code: 'validation_failed',
              errors: [{ field: '/emptied_at', code: 'before_occupancy_start' }],
            },
          });
        }
        batch = { ...batch, stage: 'completed', version: 8 };
        return route.fulfill({ json: batch });
      });

      await page.goto('/#/batches');
      await page.getByRole('button', { name: /House IPA/ }).click();
      await page.getByRole('button', { name: scenario.complete }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByLabel(scenario.field)).toHaveValue(/^2026-12-20T/);
      const submit = dialog.getByRole('button', { name: scenario.complete });
      expect((await submit.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      const clear = dialog.getByRole('button', { name: scenario.clear });
      expect((await clear.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await submit.click();
      await expect(dialog.getByRole('alert')).toHaveText(scenario.error);

      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.kit-dialog')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const name = `e15-emptied-${scenario.locale}-${width}.png`;
      const screenshot = testInfo.outputPath(name);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);

      await clear.click();
      await submit.click();
      await expect(page.getByText(scenario.after)).toBeVisible();
      expect(bodies).toEqual([
        { to_stage: 'completed', emptied_at: cleanedAt },
        { to_stage: 'completed' },
      ]);
    });
  }
}
