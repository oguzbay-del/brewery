import { describe, expect, it } from 'vitest';
import { translate, type TextKey } from './catalog';
import {
  alternativeRecipeLabels,
  batchDeviationsLabels,
  boilProgramLabels,
  inventoryLabels,
  recipeVersionReaderLabels,
  recipeWizardLabels,
  searchLabels,
  stockReceivingLabels,
  howCalculatedLabels,
  invitationLabels,
  lotTraceabilityLabels,
  mashScreenLabels,
  paperTransferLabels,
  productionBoardLabels,
  sharedDeviceSwitchLabels,
  styleComparisonLabels,
} from './productScreenLabels';

describe('product screen labels', () => {
  it.each([
    ['tr', 'Kaynatma programı', 'Kâğıttan aktarma'],
    ['en', 'Boil program', 'Paper transfer'],
  ] as const)('builds complete %s labels from the shared catalog', (locale, boil, paper) => {
    const text = (key: TextKey, params: Record<string, string | number> = {}): string =>
      translate(key, locale, params);

    expect(boilProgramLabels(text)).toMatchObject({
      title: boil,
      usages: { boil: locale === 'tr' ? 'Kaynatma' : 'Boil' },
    });
    expect(paperTransferLabels(text)).toMatchObject({
      title: paper,
      statuses: { pending: locale === 'tr' ? 'Bekliyor' : 'Pending' },
    });
    expect(mashScreenLabels(text)).toMatchObject({
      title: 'Mash',
      kinds: {
        infusion: locale === 'tr' ? 'İnfüzyon' : 'Infusion',
        decoction: locale === 'tr' ? 'Dekoksiyon' : 'Decoction',
      },
    });
    expect(batchDeviationsLabels(text)).toMatchObject({
      title: locale === 'tr' ? 'Parti sapmaları' : 'Batch deviations',
    });
    expect(lotTraceabilityLabels(text)).toMatchObject({
      title: locale === 'tr' ? 'Lot izlenebilirliği' : 'Lot traceability',
    });
    expect(howCalculatedLabels(text).version(4)).toBe(locale === 'tr' ? 'Sürüm 4' : 'Version 4');
    expect(alternativeRecipeLabels(text).kinds).toEqual({
      mead: 'Mead',
      cider: 'Cider',
      seltzer: 'Seltzer',
    });
    expect(sharedDeviceSwitchLabels(text).pin).toBe(
      locale === 'tr' ? 'Altı haneli PIN' : 'Six-digit PIN',
    );
    expect(invitationLabels(text).invitation('Operator', '2026-12-08')).toBe(
      locale === 'tr' ? 'Operator, 2026-12-08 tarihine kadar' : 'Operator until 2026-12-08',
    );
  });

  it.each(['tr', 'en'] as const)('formats %s calculation values with their precision', (locale) => {
    const { formatNumber } = recipeVersionReaderLabels((key, params) =>
      translate(key, locale, params),
    );
    const mark = locale === 'tr' ? ',' : '.';

    expect(formatNumber(1.05, 'gravity')).toBe(`1${mark}050`);
    expect(formatNumber(38.127456, 'tenth')).toBe(`38${mark}1`);
    expect(formatNumber(4.125)).toBe(`4${mark}125`);
  });

  it.each([
    ['tr', '1,050', '1,045–1,060', '4,5–6,25'],
    ['en', '1.050', '1.045–1.060', '4.5–6.25'],
  ] as const)('formats the %s style comparison values', (locale, og, ogRange, abvRange) => {
    const labels = styleComparisonLabels((key: TextKey, params = {}) =>
      translate(key, locale, params),
    );
    expect(labels.recipeValue('og', { og_sg: 1.05 } as never)).toBe(og);
    expect(labels.range('og', { og_min_sg: 1.045, og_max_sg: 1.06 } as never)).toBe(ogRange);
    expect(labels.range('abv', { abv_min_pct: 4.5, abv_max_pct: 6.25 } as never)).toBe(abvRange);
  });

  it.each([
    ['tr', 'SG 1,050', '19,5\u00a0°C', '-1\u00a0°C'],
    ['en', 'SG 1.050', '19.5\u00a0°C', '-1\u00a0°C'],
  ] as const)('formats the %s readings of the production board', (locale, sg, celsius, frost) => {
    const labels = productionBoardLabels((key: TextKey, params = {}) =>
      translate(key, locale, params),
    );
    expect(labels.gravity(1.05)).toBe(sg);
    expect(labels.temperature(19.54)).toBe(celsius);
    expect(labels.temperature(-1)).toBe(frost);
  });

  it.each(['tr', 'en'] as const)('builds the %s labels of the catalog screens', (locale) => {
    const text = (key: TextKey, params: Record<string, string | number> = {}): string =>
      translate(key, locale, params);
    const tr = locale === 'tr';

    expect(recipeWizardLabels(text).steps.review).toBe(tr ? 'Gözden geçir' : 'Review');
    expect(searchLabels(text).categories.stock).toBe(tr ? 'Stok' : 'Stock');
    expect(inventoryLabels(text).kinds.hop).toBe(tr ? 'Şerbetçiotu' : 'Hops');
    expect(recipeVersionReaderLabels(text).versionTitle(3)).toBe(tr ? 'Sürüm 3' : 'Version 3');
    expect(
      stockReceivingLabels(text).lotOption({ ingredient_name: 'Pale', lot_code: 'L1' } as never),
    ).toBe('Pale / L1');
  });
});
