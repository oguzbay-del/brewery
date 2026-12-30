import { describe, expect, it } from 'vitest';
import { formatDecimal } from './format';

describe('formatDecimal', () => {
  it('formatDecimal writes a number in the English locale', () => {
    expect(formatDecimal('en', '12.5', 'none')).toBe('12.5');
    expect(formatDecimal('en', '1234567.25', 'none')).toBe('1,234,567.25');
  });

  it('formatDecimal writes a number in the Turkish locale', () => {
    expect(formatDecimal('tr', '12.5', 'none')).toBe('12,5');
  });

  it('formatDecimal keeps a null value as the fallback', () => {
    expect(formatDecimal('en', null, 'none')).toBe('none');
    expect(formatDecimal('tr', null, '—')).toBe('—');
  });

  it('formatDecimal keeps a value that is not a number as the fallback', () => {
    expect(formatDecimal('en', 'on request', 'none')).toBe('none');
  });

  it('formatDecimal keeps an empty value as the fallback', () => {
    expect(formatDecimal('tr', '', '—')).toBe('—');
    expect(formatDecimal('en', '   ', '—')).toBe('—');
  });

  it('formatDecimal keeps zero as a number', () => {
    expect(formatDecimal('en', '0', 'none')).toBe('0');
    expect(formatDecimal('tr', '0.00', 'none')).toBe('0');
  });
});
