import { describe, expect, it } from 'vitest';
import { sheetGravity, sheetNumber } from './sheetModel';

describe('sheetNumber', () => {
  it('gives null for a value that is not a finite number', () => {
    for (const value of [undefined, '2', Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sheetNumber(value, 'en')).toBeNull();
    }
  });

  it('formats with the locale and the maximum digits', () => {
    expect(sheetNumber(1.25, 'en', 2)).toBe('1.25');
    expect(sheetNumber(2.04, 'en')).toBe('2');
    expect(sheetNumber(1.5, 'tr')).toBe('1,5');
  });
});

describe('sheetGravity', () => {
  it('gives null for a value that is not a finite number', () => {
    expect(sheetGravity(null, 'en')).toBeNull();
    expect(sheetGravity(Number.NaN, 'en')).toBeNull();
  });

  it('always writes three decimals', () => {
    expect(sheetGravity(1.05, 'en')).toBe('1.050');
    expect(sheetGravity(1.05, 'tr')).toBe('1,050');
  });
});
