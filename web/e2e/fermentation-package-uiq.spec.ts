import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './screen-geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const batchId = '0192f1c0-7a3b-7000-8000-000000000011';

const scenarios = [
  {
    locale: 'en',
    value: 'Reading',
    date: 'Measured at',
    add: 'Add reading',
    open: 'Bottle / keg',
    volume: 'Beer volume to package (L)',
    co2: 'Carbonation (CO2 volumes)',
    temp: 'Highest fermentation temperature (°C)',
    calculate: 'Calculate priming',
    priming: 'Priming sugar: 115.4 g',
    type: 'Package type',
    count: 'Number of containers',
    save: 'Mark as packaged',
    done: 'The batch is packaged.',
    shown: '1.012',
  },
  {
    locale: 'tr',
    value: 'Ölçüm değeri',
    date: 'Ölçüm zamanı',
    add: 'Ölçüm ekle',
    open: 'Şişele / fıçıla',
    volume: 'Paketlenecek bira hacmi (L)',
    co2: 'Karbonasyon (CO2 hacmi)',
    temp: 'En yüksek fermantasyon sıcaklığı (°C)',
    calculate: 'Priming hesapla',
    priming: 'Priming şekeri: 115,4 g',
    type: 'Paket tipi',
    count: 'Kap sayısı',
    save: 'Paketlendi olarak işaretle',
    done: 'Parti paketlendi.',
    shown: '1,012',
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
    test(`E06 adds a measurement and packages the batch (${scenario.locale}, ${width}px)`, async ({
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
            workspaces: [{ id: workspaceId, permissions: ['batch.record', 'container.status'] }],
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
      const base = `**/v1/workspaces/${workspaceId}`;
      let batch = { id: batchId, name: 'House IPA', stage: 'fermenting', version: 3 };
      await page.route(`${base}/batches/${batchId}`, (route) => route.fulfill({ json: batch }));
      const measurements = [
        {
          id: 'm-1',
          batch_id: batchId,
          kind: 'sg',
          value: 1.048,
          measured_at: '2026-12-01T10:00:00Z',
          source: 'manual',
        },
      ];
      await page.route(new RegExp(`/batches/${batchId}/measurements(\\?.*)?$`), (route) => {
        const request = route.request();
        if (request.method() === 'POST') {
          const body = request.postDataJSON() as { items: (typeof measurements)[number][] };
          measurements.push(...body.items.map((item) => ({ ...item, batch_id: batchId })));
          return route.fulfill({ json: { created: 1, duplicates: 0, items: [] } });
        }
        const kind = new URL(request.url()).searchParams.get('kind');
        return route.fulfill({
          json: { items: measurements.filter((item) => item.kind === kind), next_cursor: null },
        });
      });
      await page.route(`${base}/tools/carbonation`, (route) =>
        route.fulfill({ json: { priming_g: 115.4 } }),
      );
      await page.route(`${base}/package-types`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                id: 'type-1',
                kind: 'bottle',
                name: '0.33 L',
                volume_l: 0.33,
                single_use: false,
                system: true,
              },
            ],
          },
        }),
      );
      const writes: unknown[] = [];
      await page.route(`${base}/packaging-runs`, (route) => {
        writes.push(route.request().postDataJSON());
        return route.fulfill({ status: 201, json: { id: 'run-1' } });
      });
      await page.route(`${base}/packaging-runs/run-1/lines`, (route) => {
        writes.push(route.request().postDataJSON());
        return route.fulfill({ status: 201, json: { id: 'line-1' } });
      });
      await page.route(`${base}/batches/${batchId}/transitions`, (route) => {
        const body = route.request().postDataJSON() as { to_stage: string };
        writes.push([route.request().headers()['if-match'], body.to_stage]);
        batch = { ...batch, stage: body.to_stage, version: batch.version + 1 };
        return route.fulfill({ json: batch });
      });

      await page.goto(`/#/batches/${batchId}/fermentation`);
      const rows = page.locator('.fermentation__table tbody tr');
      const points = page.locator('.fermentation-chart circle[r="4"]');
      await expect(rows).toHaveCount(1);
      const before = await points.count();

      await page.getByLabel(scenario.value, { exact: true }).fill('1.012');
      await page.getByLabel(scenario.date, { exact: true }).fill('2026-12-08T10:00');
      await page.getByRole('button', { name: scenario.add }).click();
      await expect(rows).toHaveCount(2);
      await expect(page.getByRole('cell', { name: scenario.shown })).toBeVisible();
      await expect(points).toHaveCount(before + 1);

      await page.getByRole('button', { name: scenario.open }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel(scenario.volume).fill('19');
      await dialog.getByLabel(scenario.co2).fill(scenario.locale === 'tr' ? '2,4' : '2.4');
      await dialog.getByLabel(scenario.temp).fill('20');
      await dialog.getByRole('button', { name: scenario.calculate }).click();
      await expect(dialog.getByText(scenario.priming)).toBeVisible();
      await dialog.getByLabel(scenario.type).selectOption('type-1');
      await dialog.getByLabel(scenario.count).fill('57');
      await check(page, testInfo, '.kit-dialog', `e06-package-${scenario.locale}-${width}.png`);
      await dialog.getByRole('button', { name: scenario.save }).click();
      await expect(page.getByText(scenario.done)).toBeVisible();
      expect(writes).toEqual([
        { batch_id: batchId, package_type_id: 'type-1', planned_volume: 19 },
        { quantity: 57 },
        ['"3"', 'conditioning'],
        ['"4"', 'packaging'],
      ]);
    });
  }
}
