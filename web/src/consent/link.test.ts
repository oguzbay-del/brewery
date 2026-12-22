import { describe, expect, it, vi } from 'vitest';
import { consentHashFromLocation, matchConsentHash, redirectConsentLink } from './link';

describe('consent link', () => {
  it('maps the consent path to the hash route', () => {
    expect(consentHashFromLocation('/oauth/consent', '?request=a%2Fb')).toBe(
      '#/oauth/consent/a%2Fb',
    );
    expect(consentHashFromLocation('/oauth/consent', '')).toBe('#/oauth/consent');
    expect(consentHashFromLocation('/invite', '?request=abc')).toBeNull();
  });

  it('rewrites the location only for the consent path', () => {
    const replaceState = vi.fn();
    expect(
      redirectConsentLink({ pathname: '/oauth/consent', search: '?request=abc' }, { replaceState }),
    ).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/#/oauth/consent/abc');
    expect(redirectConsentLink({ pathname: '/', search: '' }, { replaceState })).toBe(false);
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('reads the request id of the hash', () => {
    expect(matchConsentHash('#/oauth/consent/a%2Fb')).toBe('a/b');
    expect(matchConsentHash('#/oauth/consent')).toBe('');
    expect(matchConsentHash('#/oauth/consent/%E0%A4%A')).toBe('');
    expect(matchConsentHash('#/settings')).toBeNull();
  });
});
