import { describe, expect, it } from 'vitest';
import { TRADE_SETTINGS_NAV_LABEL, tradeSettingsNavLabel } from './tradeSettingsNav';

describe('trade settings navigation label', () => {
  it('tradeSettingsNavLabel gives the label of each locale', () => {
    expect(tradeSettingsNavLabel('tr')).toBe('Ticaret ayarları');
    expect(tradeSettingsNavLabel('en')).toBe('Trade settings');
  });

  it('the navigation label table covers both locales', () => {
    expect(Object.keys(TRADE_SETTINGS_NAV_LABEL).sort()).toEqual(['en', 'tr']);
  });

  it('no navigation label is empty', () => {
    for (const locale of ['tr', 'en'] as const) {
      expect(tradeSettingsNavLabel(locale).length).toBeGreaterThan(0);
    }
  });
});
