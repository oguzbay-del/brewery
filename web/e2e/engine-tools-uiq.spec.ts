import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';

const scenarios = [
  {
    locale: 'en',
    groups: [
      'Strike and infusion',
      'Priming sugar',
      'Dilution',
      'Fermentation',
      'Yeast',
      'Water profile',
      'Malt',
      'Mead and wine',
      'Sensor calibration',
      'Label and cost',
    ],
    malt: 'Malt',
    title: 'Diastatic power',
    amount: /^Amount/,
    power: /^Diastatic power/,
    calculate: 'Calculate',
    result: 'Average diastatic power (°Lintner)',
  },
  {
    locale: 'tr',
    groups: [
      'Strike ve infüzyon',
      'Priming şekeri',
      'Seyreltme',
      'Fermantasyon',
      'Maya',
      'Su profili',
      'Malt',
      'Bal şarabı ve şarap',
      'Sensör kalibrasyonu',
      'Etiket ve maliyet',
    ],
    malt: 'Malt',
    title: 'Diyastatik güç',
    amount: /^Miktar/,
    power: /^Diyastatik güç/,
    calculate: 'Hesapla',
    result: 'Ortalama diyastatik güç (°Lintner)',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E16 engine tools (${scenario.locale}, ${width}px)`, async ({ page }, testInfo) => {
      // Ten tab panels and their checks take longer than the default.
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, scenario.locale, {
        [`POST ${ws}/tools/diastatic-check`]: {
          average_lintner: 96,
          low_diastatic_power: false,
          engine_version: '0.1.0',
          source: 'engine',
        },
      });
      await page.goto('/#/tools');
      const main = page.getByRole('main');

      for (const [index, group] of scenario.groups.entries()) {
        await main.getByRole('tab', { name: group, exact: true }).click();
        await expect(main.getByRole('tabpanel')).toBeVisible();
        await prove(page, testInfo, `e16-${scenario.locale}-${width}-${index}`);
      }

      await main.getByRole('tab', { name: scenario.malt, exact: true }).click();
      const card = main.getByRole('region', { name: scenario.title, exact: true });
      for (const index of [0, 1]) {
        await card.getByLabel(scenario.amount).nth(index).fill('2');
        await card.getByLabel(scenario.power).nth(index).fill('100');
      }
      await card.getByRole('button', { name: scenario.calculate }).click();
      await expect(card.getByText(scenario.result)).toBeVisible();
      await prove(page, testInfo, `e16-${scenario.locale}-${width}-result`);
    });
  }
}
