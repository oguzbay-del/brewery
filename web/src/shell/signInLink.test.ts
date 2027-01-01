import { describe, expect, it, vi } from 'vitest';
import {
  continueAfterSignIn,
  matchSignInHash,
  redirectSignInLink,
  rememberReturnHash,
  signInHashFromLocation,
  takeReturnHash,
} from './signInLink';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('signInHashFromLocation', () => {
  it('maps the e-mailed sign-in link to the hash route with the token', () => {
    expect(signInHashFromLocation('/auth/email', '?token=a%2Fb')).toBe('#/signin/a%2Fb');
  });

  it('maps a failed Apple or Google sign-in to the hash route with the error code', () => {
    expect(signInHashFromLocation('/sign-in', '?error=access_denied')).toBe(
      '#/signin?error=access_denied',
    );
  });

  it('maps the paths without a value to the plain sign-in route', () => {
    expect(signInHashFromLocation('/auth/email', '')).toBe('#/signin');
    expect(signInHashFromLocation('/sign-in', '')).toBe('#/signin');
  });

  it('returns null for other paths', () => {
    expect(signInHashFromLocation('/', '?token=a')).toBeNull();
    expect(signInHashFromLocation('/invite', '?token=a')).toBeNull();
  });
});

describe('redirectSignInLink', () => {
  it('replaces the e-mailed path with the hash route', () => {
    const replaceState = vi.fn();
    expect(
      redirectSignInLink({ pathname: '/auth/email', search: '?token=t1' }, { replaceState }),
    ).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/#/signin/t1');
  });

  it('does nothing for other locations', () => {
    const replaceState = vi.fn();
    expect(redirectSignInLink({ pathname: '/', search: '' }, { replaceState })).toBe(false);
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('matchSignInHash', () => {
  it('reads the three sign-in hashes', () => {
    expect(matchSignInHash('#/signin')).toEqual({ token: null, error: null });
    expect(matchSignInHash('#/signin/abc%20d')).toEqual({ token: 'abc d', error: null });
    expect(matchSignInHash('#/signin?error=state_invalid')).toEqual({
      token: null,
      error: 'state_invalid',
    });
  });

  it('returns null for other or malformed hashes', () => {
    expect(matchSignInHash('#/')).toBeNull();
    expect(matchSignInHash('#/signin/a/b')).toBeNull();
    expect(matchSignInHash('#/signin/%E0%A4%A')).toBeNull();
  });
});

describe('return page', () => {
  it('returns the remembered page once', () => {
    const storage = memoryStorage();
    rememberReturnHash('#/batches', storage);
    expect(takeReturnHash(storage)).toBe('#/batches');
    expect(takeReturnHash(storage)).toBe('#/');
  });

  it('does not remember sign-in or invitation pages', () => {
    const storage = memoryStorage();
    rememberReturnHash('#/signin', storage);
    rememberReturnHash('#/invite/t', storage);
    rememberReturnHash('https://example.com/#/x', storage);
    expect(takeReturnHash(storage)).toBe('#/');
  });

  it('opens the remembered page and reloads after sign-in', () => {
    const storage = memoryStorage();
    rememberReturnHash('#/recipes', storage);
    const location = { pathname: '/', replace: vi.fn(), reload: vi.fn() };
    continueAfterSignIn(location, storage);
    expect(location.replace).toHaveBeenCalledWith('/#/recipes');
    expect(location.reload).toHaveBeenCalledTimes(1);
  });

  it('opens an address without a route when no page is remembered', () => {
    const location = { pathname: '/', replace: vi.fn(), reload: vi.fn() };
    continueAfterSignIn(location, memoryStorage());
    expect(location.replace).toHaveBeenCalledWith('/#');
  });
});

describe('return to a consent request in another tab', () => {
  it('returns to it from a tab with an empty session storage, once', () => {
    localStorage.clear();
    rememberReturnHash('#/oauth/consent/req-1', memoryStorage());
    const otherTab = memoryStorage();
    expect(takeReturnHash(otherTab)).toBe('#/oauth/consent/req-1');
    expect(takeReturnHash(otherTab)).toBe('#/');
  });

  it('forgets it after the request has expired, and keeps other pages in one tab', () => {
    localStorage.clear();
    vi.useFakeTimers();
    try {
      rememberReturnHash('#/oauth/consent/req-1', memoryStorage());
      vi.advanceTimersByTime(10 * 60 * 1000 + 1);
      expect(takeReturnHash(memoryStorage())).toBe('#/');
      rememberReturnHash('#/recipes', memoryStorage());
      expect(takeReturnHash(memoryStorage())).toBe('#/');
    } finally {
      vi.useRealTimers();
    }
  });
});
