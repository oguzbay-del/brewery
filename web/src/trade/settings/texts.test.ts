import { describe, expect, it } from 'vitest';
import { TRADE_SETTINGS_TEXT, tradeSettingsText } from './texts';

type TextRecord = typeof TRADE_SETTINGS_TEXT.en;

/** Paths of the text values of one language. */
function leafKeys(value: TextRecord): string[] {
  const found: string[] = [];
  const walk = (node: unknown, prefix: string): void => {
    if (typeof node === 'string') {
      found.push(prefix);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    for (const [key, entry] of Object.entries(node as Record<string, unknown>)) {
      walk(entry, prefix === '' ? key : `${prefix}.${key}`);
    }
  };
  walk(value, '');
  return found;
}

/** Reads one text value by its path. */
function readKey(value: TextRecord, path: string): unknown {
  return path.split('.').reduce<unknown>((node, part) => {
    if (typeof node !== 'object' || node === null) return undefined;
    return (node as Record<string, unknown>)[part];
  }, value);
}

describe('trade settings text', () => {
  it('tradeSettingsText gives the Turkish text for the Turkish locale', () => {
    expect(tradeSettingsText('tr').title).toBe('Ticaret ayarları');
    expect(tradeSettingsText('en').title).toBe('Trade settings');
  });

  it('the two languages fill the same text keys', () => {
    const turkish = leafKeys(TRADE_SETTINGS_TEXT.tr).sort();
    const english = leafKeys(TRADE_SETTINGS_TEXT.en).sort();
    expect(english).toEqual(turkish);
    expect(english.length).toBeGreaterThan(0);
  });

  it('no text key stays empty in either language', () => {
    for (const locale of ['tr', 'en'] as const) {
      const text = tradeSettingsText(locale);
      for (const key of leafKeys(text)) {
        const value = readKey(text, key);
        expect(typeof value).toBe('string');
        expect((value as string).length).toBeGreaterThan(0);
      }
    }
  });

  it('the warehouse kinds of both languages cover the same codes', () => {
    expect(Object.keys(TRADE_SETTINGS_TEXT.tr.warehouses.kinds).sort()).toEqual(
      Object.keys(TRADE_SETTINGS_TEXT.en.warehouses.kinds).sort(),
    );
  });

  it('the search placeholder is one text per list in both languages', () => {
    for (const locale of ['tr', 'en'] as const) {
      const search = tradeSettingsText(locale).search;
      expect(search.purchaseItems.length).toBeGreaterThan(0);
      expect(search.warehouses.length).toBeGreaterThan(0);
      expect(search.finishedProducts.length).toBeGreaterThan(0);
    }
  });
});
