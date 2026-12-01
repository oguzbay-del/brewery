import { describe, expect, it } from 'vitest';
import { translate, type TextKey } from './catalog';
import { boilProgramLabels, mashScreenLabels, paperTransferLabels } from './productScreenLabels';

describe('product screen labels', () => {
  it.each([
    ['tr', 'Kaynatma programı', 'Kâğıttan aktarma'],
    ['en', 'Boil program', 'Paper transfer'],
  ] as const)('builds complete %s labels from the shared catalog', (locale, boil, paper) => {
    const text = (key: TextKey): string => translate(key, locale);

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
  });
});
