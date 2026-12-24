import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000001';
const base = `**/v1/workspaces/${workspaceId}`;

const scenarios = [
  {
    locale: 'en',
    open: 'Place in a tank',
    tank: 'Empty tank',
    volume: 'Volume (L)',
    time: 'Time the batch went into the tank',
    submit: 'Place batch',
    dirty: 'The tank is not clean at this time. Record its cleaning first.',
    placed: 'The batch is in tank FV-1.',
    movement: 'Movement',
    merge: 'Merge',
    source: 'Source tank',
    destination: 'Destination tank',
    record: 'Record movement',
    mismatch:
      'The destination tank holds a batch of a different recipe version. Only batches of the same recipe version can merge.',
  },
  {
    locale: 'tr',
    open: 'Tanka yerleştir',
    tank: 'Boş tank',
    volume: 'Hacim (L)',
    time: 'Partinin tanka girdiği zaman',
    submit: 'Partiyi yerleştir',
    dirty: 'Tank bu zamanda temiz değil. Önce temizliğini kaydedin.',
    placed: 'Parti FV-1 tankında.',
    movement: 'Hareket',
    merge: 'Birleştirme',
    source: 'Kaynak tank',
    destination: 'Hedef tank',
    record: 'Hareketi kaydet',
    mismatch:
      'Hedef tanktaki parti farklı bir tarif sürümünden. Yalnız aynı tarif sürümündeki partiler birleştirilebilir.',
  },
] as const;

async function stubApp(page: Page) {
  // The first route has the lowest priority: it answers each other read with an empty list.
  await page.route('**/v1/**', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({
      json: {
        user: { id: 'operator' },
        workspaces: [{ id: workspaceId, mode: 'business', permissions: ['batch.record'] }],
      },
    }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({
      json: {
        modules: [
          { id: 'core', enabled: true, read_only: false },
          { id: 'production', enabled: true, read_only: false },
        ],
      },
    }),
  );
}

async function check(page: Page, include: string) {
  // The native select of react-aria is off screen on purpose.
  await page.addStyleTag({
    content: '[data-testid="hidden-select-container"] { display: none !important; }',
  });
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .include(include)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    geometry.findings.map((f) => `${f.category} ${f.element?.selector} ${f.element?.text}`),
  ).toEqual([]);
  expect(axe.violations).toEqual([]);
}

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test.describe(`${scenario.locale}, ${width}px`, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript(
          (locale) => localStorage.setItem('demleme.locale', locale),
          scenario.locale,
        );
        await stubApp(page);
      });

      test('places a batch in an empty tank', async ({ page }, testInfo) => {
        const batch = {
          id: batchId,
          name: 'House IPA',
          code: 'B-0001',
          stage: 'fermenting',
          version: 1,
          recipe_version_id: 'rv',
        };
        await page.route(new RegExp('/batches(\\?.*)?$'), (route) =>
          route.fulfill({ json: { items: [batch], next_cursor: null } }),
        );
        await page.route(`${base}/batches/${batchId}/summary`, (route) =>
          route.fulfill({ json: { batch, steps: { done: 0, total: 0, items: [] } } }),
        );
        await page.route(`${base}/recipe-versions/rv`, (route) =>
          route.fulfill({
            json: { fermentables: [], hops: [], yeasts: [], miscs: [], water_additions: [] },
          }),
        );
        await page.route(`${base}/tank-tour?*`, (route) =>
          route.fulfill({
            json: {
              date: '2026-12-24',
              items: [{ vessel_id: 'v1', vessel_name: 'FV-1', status: 'empty', alerts: [] }],
            },
          }),
        );
        const requests: { body: Record<string, unknown>; key: string | undefined }[] = [];
        await page.route(`${base}/vessels/v1/placements`, (route) => {
          requests.push({
            body: route.request().postDataJSON() as Record<string, unknown>,
            key: route.request().headers()['idempotency-key'],
          });
          if (requests.length === 1) {
            return route.fulfill({
              status: 409,
              contentType: 'application/problem+json',
              json: {
                type: 'about:blank',
                title: 'Conflict',
                status: 409,
                code: 'conflict',
                errors: [{ field: '/id', code: 'vessel_not_clean' }],
              },
            });
          }
          return route.fulfill({ status: 201, json: { occupancy_id: 'o' } });
        });

        await page.goto('/#/batches');
        await page.getByRole('button', { name: /House IPA/ }).click();
        await page.getByRole('button', { name: scenario.open }).click();
        const dialog = page.getByRole('dialog', { name: scenario.open });
        await dialog.getByRole('button', { name: new RegExp(scenario.tank) }).click();
        await page.getByRole('option', { name: 'FV-1' }).click();
        await dialog.getByLabel(scenario.volume).fill('18,5');
        await dialog.getByLabel(scenario.time).fill('2026-12-01T08:30');
        await dialog.getByRole('button', { name: scenario.submit }).click();
        await expect(dialog.getByRole('alert')).toHaveText(scenario.dirty);
        await check(page, '[role="dialog"]');
        await page.screenshot({
          path: testInfo.outputPath(`placement-${scenario.locale}-${width}.png`),
          animations: 'disabled',
        });
        await dialog.getByRole('button', { name: scenario.submit }).click();
        await expect(page.getByText(scenario.placed)).toBeVisible();
        expect(requests[1]?.body).toMatchObject({ batch_id: batchId, volume_l: 18.5 });
        expect(requests[1]?.key).toMatch(/^[0-9a-f-]{36}$/);
      });

      test('shows the merge refusal on E39', async ({ page }, testInfo) => {
        const vessel = (id: string, name: string) => ({ id, name, version: 1 });
        await page.route(new RegExp('/vessels(\\?.*)?$'), (route) =>
          route.fulfill({
            json: { items: [vessel('a', 'FV-1'), vessel('b', 'FV-2')], next_cursor: null },
          }),
        );
        let body: unknown;
        await page.route(`${base}/vessels/a/transfers`, (route) => {
          body = route.request().postDataJSON();
          return route.fulfill({
            status: 409,
            contentType: 'application/problem+json',
            json: {
              type: 'about:blank',
              title: 'Conflict',
              status: 409,
              code: 'conflict',
              errors: [{ field: '/target_vessel_id', code: 'recipe_version_mismatch' }],
            },
          });
        });

        await page.goto('/#/vessels/moves');
        const form = page.locator('.e39');
        const choose = async (label: string, option: string) => {
          await form.getByRole('button', { name: new RegExp(`${label}$`) }).click();
          await page.getByRole('option', { name: option, exact: true }).click();
        };
        await choose(scenario.movement, scenario.merge);
        await choose(scenario.source, 'FV-1');
        await choose(scenario.destination, 'FV-2');
        await form.getByLabel(scenario.volume).fill('10');
        await form.getByRole('button', { name: scenario.record }).click();
        await expect(page.getByText(scenario.mismatch)).toBeVisible();
        expect(body).toMatchObject({ kind: 'merge', target_vessel_id: 'b', volume_l: 10 });
        await check(page, '.e39');
        await page.screenshot({
          path: testInfo.outputPath(`merge-${scenario.locale}-${width}.png`),
          fullPage: true,
          animations: 'disabled',
        });
      });
    });
  }
}
