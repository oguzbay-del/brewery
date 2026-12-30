import { describe, expect, it } from 'vitest';
import { catalogKeys, translate } from './catalog';

describe('support catalog', () => {
  it('has the same keys in tr and en', () => {
    const tr = catalogKeys('tr').sort();
    const en = catalogKeys('en').sort();
    expect(tr).toEqual(en);
  });

  it('interpolates parameters', () => {
    expect(translate('en', 'request.githubLink', { issue: '7' })).toBe('GitHub #7');
    expect(translate('tr', 'request.subtitle', { number: '42' })).toBe('Talep numarası 42');
  });

  it('falls back to the key when missing', () => {
    expect(translate('en', 'missing.key')).toBe('missing.key');
  });
});
