// The authorization server sends the browser to `{web_base_url}/oauth/consent?request=<id>`
// (sunucu oauth). The app routes by hash, so this maps that path to the consent hash route.

export const CONSENT_HASH = '#/oauth/consent';

export function consentHashFromLocation(pathname: string, search: string): string | null {
  if (pathname !== '/oauth/consent') return null;
  const request = new URLSearchParams(search).get('request');
  return request ? `${CONSENT_HASH}/${encodeURIComponent(request)}` : CONSENT_HASH;
}

// Rewrites the consent path to the hash route before the first render.
// Return true when the location was rewritten.
export function redirectConsentLink(
  location: Pick<Location, 'pathname' | 'search'> = window.location,
  history: Pick<History, 'replaceState'> = window.history,
): boolean {
  const hash = consentHashFromLocation(location.pathname, location.search);
  if (hash === null) return false;
  history.replaceState(null, '', `/${hash}`);
  return true;
}

/** The request id of `#/oauth/consent/<id>`; empty when the address has no usable id. */
export function matchConsentHash(hash: string): string | null {
  if (hash === CONSENT_HASH) return '';
  const request = /^#\/oauth\/consent\/([^/?#]*)$/.exec(hash)?.[1];
  if (request === undefined) return null;
  try {
    return decodeURIComponent(request);
  } catch {
    return '';
  }
}
