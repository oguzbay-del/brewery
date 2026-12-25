import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const preview = {
  id: '0192f1c0-7a3b-7000-8000-000000000001',
  format: 'beerxml',
  status: 'parsed',
  file_name: 'saison-with-a-long-file-name-from-another-program.xml',
  recipes: [
    {
      index: 0,
      name: 'Saison',
      kind: 'all_grain',
      style: 'Saison',
      equipment: 'Test kettle',
      source: {},
      lines: [2, 1, 1, 0],
      warnings: ['unknown fermentable: Mystery malt'],
      matches: [
        {
          section: 'fermentables',
          index: 0,
          name: 'Pilsner malt',
          ingredient_id: '0192f1c0-7a3b-7000-8000-000000000002',
          ingredient_name: 'Weyermann Pilsner',
          decision: 'matched',
        },
        {
          section: 'hops',
          index: 0,
          name: 'Mosaic Cryo with a very long name from another program',
          ingredient_id: null,
          ingredient_name: null,
          decision: 'kept_file_values',
        },
      ],
    },
  ],
  equipment: ['Test kettle'],
  warnings: [],
};

const scenarios = [
  {
    locale: 'en',
    file: 'Recipe file',
    upload: 'Upload and preview',
    apply: 'Apply import',
    done: 'Import complete.',
    failed: 'The import failed.',
    change: 'Change: Mosaic Cryo with a very long name from another program',
    chosen: 'Your choice: Mosaic',
    denied: 'You do not have permission to import recipes.',
  },
  {
    locale: 'tr',
    file: 'Tarif dosyası',
    upload: 'Yükle ve önizle',
    apply: 'İçe aktarmayı uygula',
    done: 'İçe aktarma tamamlandı.',
    failed: 'İçe aktarma başarısız oldu.',
    change: 'Değiştir: Mosaic Cryo with a very long name from another program',
    chosen: 'Seçimin: Mosaic',
    denied: 'Tarif içe aktarma iznin yok.',
  },
] as const;

async function mockShell(page: Page, locale: string, permissions?: string[]) {
  await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
  await page.route('**/v1/**', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { workspaces: [{ id: workspaceId, mode: 'home', permissions }] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
  );
}

async function check(page: Page, testInfo: TestInfo, name: string) {
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .include('.imports')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' });
  expect(geometry.findings).toEqual([]);
  expect(axe.violations).toEqual([]);
}

async function chooseAndUpload(page: Page, file: string, upload: string) {
  await page.getByLabel(file).setInputFiles({
    name: 'saison.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from('<RECIPES/>'),
  });
  await page.getByRole('button', { name: upload }).click();
}

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    const suffix = `${scenario.locale}-${width}`;

    test(`E14 previews and applies an import (${suffix})`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockShell(page, scenario.locale);
      const base = `**/v1/workspaces/${workspaceId}/imports`;
      await page.route(`${base}?*`, (route) => route.fulfill({ status: 201, json: preview }));
      let applied: unknown = null;
      await page.route(`${base}/${preview.id}/apply`, (route) => {
        applied = route.request().postDataJSON();
        return route.fulfill({
          json: { import_id: preview.id, recipes: [{}], equipment_ids: [], mapping_decisions: {} },
        });
      });
      await page.route(new RegExp('/ingredients\\?'), (route) =>
        route.fulfill({
          json: {
            items: [{ id: '0192f1c0-7a3b-7000-8000-000000000003', name: 'Mosaic' }],
            next_cursor: null,
          },
        }),
      );
      await page.goto('/#/import');
      await expect(page.locator('.imports')).toBeVisible();
      await check(page, testInfo, `e14-ready-${suffix}`);

      await chooseAndUpload(page, scenario.file, scenario.upload);
      await expect(page.getByTestId('import-preview')).toBeVisible();
      await check(page, testInfo, `e14-preview-${suffix}`);

      await page.getByRole('button', { name: scenario.change }).click();
      await expect(page.getByRole('button', { name: 'Mosaic', exact: true })).toBeVisible();
      await check(page, testInfo, `e14-picker-${suffix}`);
      await page.getByRole('button', { name: 'Mosaic', exact: true }).click();
      await expect(page.getByText(scenario.chosen)).toBeVisible();

      await page.getByRole('button', { name: scenario.apply }).click();
      await expect(page.getByText(scenario.done)).toBeVisible();
      expect(applied).toEqual({
        recipes: [
          {
            index: 0,
            ingredients: [
              // The record that the screen showed goes back with its line (#1519).
              {
                section: 'fermentables',
                index: 0,
                ingredient_id: '0192f1c0-7a3b-7000-8000-000000000002',
              },
              {
                section: 'hops',
                index: 0,
                ingredient_id: '0192f1c0-7a3b-7000-8000-000000000003',
              },
            ],
          },
        ],
      });
    });

    test(`E14 shows a failed upload (${suffix})`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockShell(page, scenario.locale);
      await page.route(`**/v1/workspaces/${workspaceId}/imports?*`, (route) =>
        route.fulfill({ status: 500, json: { code: 'internal' } }),
      );
      await page.goto('/#/import');
      await chooseAndUpload(page, scenario.file, scenario.upload);
      await expect(page.getByRole('alert')).toContainText(scenario.failed);
      await check(page, testInfo, `e14-error-${suffix}`);
    });

    test(`E14 blocks an import without the permission (${suffix})`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await mockShell(page, scenario.locale, ['recipe.view']);
      await page.goto('/#/import');
      await expect(page.getByText(scenario.denied)).toBeVisible();
      await expect(page.getByRole('button', { name: scenario.upload })).toBeDisabled();
      await check(page, testInfo, `e14-denied-${suffix}`);
    });
  }
}
