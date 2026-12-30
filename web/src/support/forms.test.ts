import { describe, expect, it } from 'vitest';
import { parseRequestNumber, validateQuery, validateReason } from './forms';

describe('support forms', () => {
  it('requires a reason and caps its length', () => {
    expect(validateReason('   ', 'en')).toBe('A reason is required.');
    expect(validateReason('x'.repeat(501), 'en')).toBe('The reason can be at most 500 characters.');
    expect(validateReason('lookup', 'en')).toBeNull();
  });

  it('caps the search text', () => {
    expect(validateQuery('', 'tr')).toBe('Arama metni gerekli.');
    expect(validateQuery('y'.repeat(101), 'tr')).toBe(
      'Arama metni en fazla 100 karakter olabilir.',
    );
    expect(validateQuery('abc', 'tr')).toBeNull();
  });

  it('parses a positive request number', () => {
    expect(parseRequestNumber('', 'en')).toBe('Request number is required.');
    expect(parseRequestNumber('0', 'en')).toBe('Request number must be a positive number.');
    expect(parseRequestNumber('-5', 'en')).toBe('Request number must be a positive number.');
    expect(parseRequestNumber(' 12 ', 'en')).toBe(12);
  });
});
