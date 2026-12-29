import { describe, expect, it } from 'vitest';
import { formatGravity, formatNumber, isGravityCode, withUnit } from './numbers';
import { translate } from './catalog';

describe('number format', () => {
  it.each([
    ['tr', '1.234,568', '19,2'],
    ['en', '1,234.568', '19.2'],
  ])('uses the decimal separator of %s', (locale, long, short) => {
    expect(formatNumber(1234.5678, undefined, locale)).toBe(long);
    expect(formatNumber(19.2, undefined, locale)).toBe(short);
  });

  it.each([
    ['tr', '1,048', '1,050', '1,000'],
    ['en', '1.048', '1.050', '1.000'],
  ])('always shows three decimals for a gravity in %s', (locale, plain, padded, whole) => {
    expect(formatGravity(1.048, locale)).toBe(plain);
    expect(formatGravity(1.0484, locale)).toBe(plain);
    expect(formatGravity(1.05, locale)).toBe(padded);
    expect(formatGravity(1, locale)).toBe(whole);
  });

  it('joins a value and its unit with a no-break space', () => {
    expect(withUnit('19,2', '°C')).toBe('19,2\u00a0°C');
    expect(withUnit('4', undefined)).toBe('4');
    expect(withUnit('4', '')).toBe('4');
  });

  it('knows the gravity code of the server', () => {
    expect(isGravityCode('sg')).toBe(true);
    expect(isGravityCode('SG')).toBe(true);
    expect(isGravityCode('temp_c')).toBe(false);
  });
});

describe('numbers in catalog text', () => {
  it('writes number parameters with the decimal separator of the locale, without groups', () => {
    const params = { label: 'OG', min: 1.5, max: 1200.25, unit: 'L' };
    expect(translate('errors.out_of_range', 'tr', params)).toContain('1,5 ile 1200,25\u00a0L');
    expect(translate('errors.out_of_range', 'en', params)).toContain('1.5 and 1200.25\u00a0L');
  });

  it('keeps a value and its unit symbol together', () => {
    const params = { number: 2, temperature: '66,5' };
    expect(translate('ui.brew_sheet.kind_mash_step', 'tr', params)).toContain('66,5\u00a0°C');
    expect(translate('ui.brew_sheet.minutes', 'en', { value: 15 })).toBe('15\u00a0min');
  });

  it('does not change the space before a word that is not a unit', () => {
    expect(translate('ui.subscription.renews_days', 'en', { count: 30 })).toBe(
      'Renews every 30 days',
    );
  });
});
