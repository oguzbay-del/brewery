import { describe, expect, it } from 'vitest';
import { catalogs, translate } from './catalog';

describe('support catalog', () => {
  it('has the same keys and non-empty text in both locales', () => {
    const enKeys = Object.keys(catalogs.en).sort();
    const trKeys = Object.keys(catalogs.tr).sort();
    expect(trKeys).toEqual(enKeys);
    for (const key of enKeys) {
      expect(catalogs.en[key as keyof typeof catalogs.en].length).toBeGreaterThan(0);
      expect(catalogs.tr[key as keyof typeof catalogs.tr].length).toBeGreaterThan(0);
    }
  });

  it('translates the confirmation title in both locales', () => {
    expect(translate('tr', 'dialog.confirmTitle')).not.toBe(translate('en', 'dialog.confirmTitle'));
  });
});
