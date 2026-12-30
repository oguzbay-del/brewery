import { describe, expect, it } from 'vitest';
import { translate } from './catalog';

describe('support catalog', () => {
  it('returns the Turkish and English text', () => {
    expect(translate('tr', 'search.submit')).toBe('Ara');
    expect(translate('en', 'search.submit')).toBe('Search');
  });

  it('replaces variables', () => {
    expect(
      translate('en', 'error.generic.description', {
        status: 400,
        code: 'validation_failed',
        requestId: 'req-1',
      }),
    ).toContain('400');
  });
});
