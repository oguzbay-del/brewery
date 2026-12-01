import { describe, expect, it } from 'vitest';
import { translate, type TextKey } from './catalog';
import {
  alternativeRecipeLabels,
  batchDeviationsLabels,
  boilProgramLabels,
  howCalculatedLabels,
  invitationLabels,
  lotTraceabilityLabels,
  mashScreenLabels,
  paperTransferLabels,
  sharedDeviceSwitchLabels,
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
});
