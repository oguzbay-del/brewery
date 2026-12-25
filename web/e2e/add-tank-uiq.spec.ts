import { expect, test } from '@playwright/test';
import { prove, stubApi, workspaceId, ws } from './uiq-proof';

const scenarios = [
  {
    locale: 'en',
    add: 'Add a tank',
    code: 'Tank code',
    capacity: 'Capacity (L)',
    save: 'Save the tank',
    saved: 'Tank saved: FV-9',
  },
  {
    locale: 'tr',
    add: 'Tank ekle',
    code: 'Tank kodu',
    capacity: 'Kapasite (L)',
    save: 'Tankı kaydet',
    saved: 'Tank kaydedildi: FV-9',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E08 adds a tank (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        'GET /v1/me/session': {
          session: { csrf_token: 'token' },
          user: { id: 'u1' },
          workspaces: [{ id: workspaceId, mode: 'business', permissions: ['settings.equipment'] }],
        },
        [`GET ${ws}/production/board`]: {
          columns: [],
          unassigned_vessels: [{ id: 'v1', name: 'FV-1' }],
        },
        [`POST ${ws}/vessels`]: { id: 'v2', code: 'FV-9', version: 1 },
      });
      await page.goto('/#/production');
      const main = page.getByRole('main');
      await main.getByRole('button', { name: scenario.add }).click();
      await main.getByLabel(scenario.code).fill('FV-9');
      await main.getByLabel(scenario.capacity).fill('1000');
      await prove(page, testInfo, `e08-tank-form-${scenario.locale}-${width}`);

      const request = page.waitForRequest((r) => r.method() === 'POST');
      await main.getByRole('button', { name: scenario.save }).click();
      const sent = await request;
      expect(sent.postDataJSON()).toEqual({ code: 'FV-9', kind: 'fermenter', capacity_l: 1000 });
      expect(sent.headers()['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
      await expect(main.getByText(scenario.saved)).toBeVisible();
    });
  }
}
