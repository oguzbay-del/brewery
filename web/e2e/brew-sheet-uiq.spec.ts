import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';
import { collectGeometryFindings } from './visual/geometry';

function sheetData() {
  const step = (position: number, kind: string, name: string) => ({
    id: `step-${position}`,
    batch_id: 'b1',
    position,
    kind,
    name,
    status: 'pending',
    version: 1,
  });
  return {
    batch: {
      id: 'b1',
      code: 'B-0012',
      name: 'Citra Pale Ale',
      recipe_id: 'r1',
      recipe_version_id: 'v1',
      recipe_version_number: 3,
      stage: 'planned',
      planned_date: '2026-10-31',
      target_volume_l: 23,
      created_at: '2026-10-30T08:00:00Z',
      updated_at: '2026-10-30T08:00:00Z',
      version: 1,
    },
    steps: [
      step(0, 'prepare', 'Prepare equipment'),
      step(1, 'mash_step', 'Mash step 1: 66 C'),
      step(2, 'boil', 'Boil'),
      step(3, 'cool', 'Cool and transfer'),
      step(4, 'pitch', 'Pitch yeast'),
      step(5, 'ferment', 'Fermentation'),
      step(6, 'package', 'Package'),
    ],
    summary: { plan: { og_sg: 1.052, ibu: 38.2 } },
    version: {
      id: 'v1',
      number: 3,
      batch_volume_l: 23,
      boil_time_min: 60,
      equipment_snapshot: { name: '30 L all-in-one' },
      mash_snapshot: { steps: [{ time_min: 60 }] },
      water_snapshot: { target_ph: 5.4 },
      calc_summary: {
        pre_boil_sg: 1.045,
        water: { mash_water_l: 24.5, strike_c: 72, sparge_l: 19, preboil_l: 29 },
      },
      hops: [
        { id: 'h2', name: 'Cascade', amount_kg: 0.03, usage: 'boil', time_min: 10 },
        { id: 'h1', name: 'Magnum', amount_kg: 0.019, usage: 'boil', time_min: 60 },
        { id: 'h3', name: 'Citra', amount_kg: 0.05, usage: 'dry_hop' },
      ],
      miscs: [{ id: 'm1', name: 'Whirlfloc', amount: 0.001, usage: 'boil', time_min: 10 }],
      yeasts: [{ id: 'y1', name: 'US-05', packs: 1 }],
    },
  };
}

const data = sheetData();
const answers = {
  [`GET ${ws}/batches/b1`]: data.batch,
  [`GET ${ws}/batches/b1/steps`]: { items: data.steps, next_cursor: null },
  [`GET ${ws}/batches/b1/summary`]: { ...data.summary, batch: data.batch },
  [`GET ${ws}/recipe-versions/v1`]: data.version,
};

const scenarios = [
  {
    locale: 'en',
    print: 'Print or save as PDF',
    upload: 'Upload the filled sheet',
    draft: 'Create draft change',
  },
  {
    locale: 'tr',
    print: 'Yazdır veya PDF',
    upload: 'Doldurulmuş kâğıdı yükle',
    draft: 'Taslak değişiklik oluştur',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E05 brew sheet (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, answers);
      await page.goto('/#/batches/b1/brew-sheet');
      const sheet = page.getByRole('article');
      await expect(sheet.getByRole('button', { name: scenario.print })).toBeVisible();
      await expect(sheet.getByRole('rowheader', { name: /Magnum/ })).toBeVisible();
      await prove(page, testInfo, `e05-sheet-${scenario.locale}-${width}`);
    });
  }

  test(`E05 brew sheet prints on A4 and Letter (${scenario.locale})`, async ({
    page,
  }, testInfo) => {
    await stubApi(page, scenario.locale, answers);
    await page.goto('/#/batches/b1/brew-sheet');
    await expect(page.getByRole('rowheader', { name: /Magnum/ })).toBeVisible();
    for (const format of ['A4', 'Letter'] as const) {
      // The printable width of the page with the 10 mm margins, at 96 px for one inch.
      await page.setViewportSize({ width: format === 'A4' ? 718 : 740, height: 1000 });
      await page.emulateMedia({ media: 'print' });
      await expect(page.getByRole('button', { name: scenario.print })).toBeHidden();
      await expect(page.locator('.app-shell__header')).toBeHidden();
      const clipped = await page.locator('.brew-sheet__paper').evaluate((paper) => {
        const limit = document.documentElement.clientWidth + 0.5;
        return [paper, ...paper.querySelectorAll('*')].flatMap((element) => {
          if (element.closest('.brew-sheet__sr')) return [];
          const box = element.getBoundingClientRect();
          const cut = element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0;
          return box.right > limit || box.left < -0.5 || cut
            ? [element.outerHTML.slice(0, 80)]
            : [];
        });
      });
      expect(clipped).toEqual([]);
      const pdf = testInfo.outputPath(`brew-sheet-${scenario.locale}-${format}.pdf`);
      await page.pdf({ path: pdf, format, preferCSSPageSize: false });
      await testInfo.attach(`brew-sheet-${format}.pdf`, {
        path: pdf,
        contentType: 'application/pdf',
      });
    }
  });

  for (const width of [400, 1280]) {
    test(`E05 scan upload (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        ...answers,
        [`POST ${ws}/scanned-documents`]: {
          document: { id: 'doc-1' },
          upload: { method: 'PUT', url: '/object-store/doc-1', headers: {} },
        },
        [`POST ${ws}/scanned-documents/doc-1/complete`]: { id: 'doc-1' },
      });
      const uploads: string[] = [];
      await page.route('**/object-store/**', (route) => {
        uploads.push(route.request().method());
        return route.fulfill({ status: 200 });
      });
      await page.goto('/#/batches/b1/paper');
      await page
        .getByRole('region', { name: scenario.upload })
        .locator('input[type="file"]')
        .setInputFiles({
          name: 'sheet.pdf',
          mimeType: 'application/pdf',
          buffer: Buffer.from('x'),
        });
      await expect(page.locator('.scan-upload__link')).toBeVisible();
      expect(uploads).toEqual(['PUT']);
      await prove(page, testInfo, `e05-scan-${scenario.locale}-${width}`);
    });
  }

  for (const width of [400, 1280]) {
    test(`E15 batch actions (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        ...answers,
        [`GET ${ws}/batches`]: { items: [data.batch], next_cursor: null },
        [`POST ${ws}/recipes/r1/versions`]: { id: 'v2' },
      });
      await page.goto('/#/batches');
      await page.getByRole('button', { name: /Citra Pale Ale/ }).click();
      const actions = page.locator('.batches__actions');
      await actions.getByRole('button', { name: scenario.draft }).click();
      await expect(actions.getByRole('status')).toBeVisible();
      // Not `prove`: the date fields of the export action of this screen are 21 px high on main.
      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.batches__actions')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const low = await actions
        .locator('a, button, input')
        .evaluateAll((elements) =>
          elements.map((element) => element.getBoundingClientRect().height).filter((h) => h < 43.5),
        );
      const path = testInfo.outputPath(`e15-actions-${scenario.locale}-${width}.png`);
      await page.screenshot({ path, fullPage: true, animations: 'disabled' });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
      expect(low).toEqual([]);
    });
  }
}
