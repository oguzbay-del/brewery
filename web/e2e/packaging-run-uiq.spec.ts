import { expect, test } from '@playwright/test';
import { prove, stubApi, workspaceId, ws } from './uiq-proof';

const scenarios = [
  {
    locale: 'en',
    batch: 'Batch',
    type: 'Package type',
    volume: 'Planned volume (L)',
    save: 'Save the packaging run',
    saved: 'The packaging run is saved.',
  },
  {
    locale: 'tr',
    batch: 'Parti',
    type: 'Ambalaj türü',
    volume: 'Planlanan hacim (L)',
    save: 'Ambalaj çalışmasını kaydet',
    saved: 'Ambalaj çalışması kaydedildi.',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E22 records a packaging run (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        'GET /v1/me/session': {
          session: { csrf_token: 'token' },
          user: { id: 'u1' },
          workspaces: [{ id: workspaceId, mode: 'business', permissions: ['container.status'] }],
        },
        [`GET ${ws}/cip-runs`]: { items: [], next_cursor: null },
        [`GET ${ws}/batches`]: {
          items: [{ id: 'b1', code: 'B-0001', name: 'House IPA' }],
          next_cursor: null,
        },
        [`GET ${ws}/package-types`]: { items: [{ id: 't1', name: 'Keg 30 L' }] },
        [`POST ${ws}/packaging-runs`]: {
          id: '0192f1c0-7a3b-7000-8000-00000000000b',
          batch_id: 'b1',
          package_type_id: 't1',
          planned_volume: 120,
          filled_count: 0,
          filled_volume: 0,
          loss_volume: 0,
          container_ids: [],
          operator_id: 'u1',
          created_at: '2026-12-03T09:00:00Z',
        },
      });
      await page.goto('/#/production/cip');
      const main = page.getByRole('main');
      await main.getByRole('button', { name: new RegExp(scenario.batch) }).click();
      await page.getByRole('option', { name: 'B-0001 · House IPA' }).click();
      await main.getByRole('button', { name: new RegExp(`${scenario.type}`) }).click();
      await page.getByRole('option', { name: 'Keg 30 L' }).click();
      await main.getByLabel(scenario.volume).fill('120');
      const request = page.waitForRequest((r) => r.url().endsWith('/packaging-runs'));
      await main.getByRole('button', { name: scenario.save }).click();
      const sent = await request;
      expect(sent.postDataJSON()).toEqual({
        batch_id: 'b1',
        package_type_id: 't1',
        planned_volume: 120,
      });
      expect(sent.headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
      await expect(main.getByText(scenario.saved)).toBeVisible();

      await prove(page, testInfo, `e22-packaging-${scenario.locale}-${width}`);
    });
  }
}
