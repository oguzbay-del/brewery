// The server sends the user to two web paths during sign-in (sunucu auth handlers):
// - the e-mailed link `{web_base_url}/auth/email?token=...`;
// - a failed Apple or Google sign-in `{web_base_url}/sign-in?error=<code>`.
// The app routes by hash, so this maps both paths to the sign-in hash route.

export const SIGNIN_HASH = '#/signin';
const RETURN_KEY = 'gristora.signin_return';

export interface SignInRoute {
  token: string | null;
  error: string | null;
}

export function signInHashFromLocation(pathname: string, search: string): string | null {
  const params = new URLSearchParams(search);
  if (pathname === '/auth/email') {
    const token = params.get('token');
    return token ? `${SIGNIN_HASH}/${encodeURIComponent(token)}` : SIGNIN_HASH;
  }
  if (pathname === '/sign-in') {
    const error = params.get('error');
    return error ? `${SIGNIN_HASH}?error=${encodeURIComponent(error)}` : SIGNIN_HASH;
  }
  return null;
}

// Rewrites a sign-in path to the hash route before the first render.
// Return true when the location was rewritten.
export function redirectSignInLink(
  location: Pick<Location, 'pathname' | 'search'> = window.location,
  history: Pick<History, 'replaceState'> = window.history,
): boolean {
  const hash = signInHashFromLocation(location.pathname, location.search);
  if (hash === null) return false;
  history.replaceState(null, '', `/${hash}`);
  return true;
}

/** Reads `#/signin`, `#/signin/<token>` and `#/signin?error=<code>`. */
export function matchSignInHash(hash: string): SignInRoute | null {
  if (hash === SIGNIN_HASH) return { token: null, error: null };
  const error = /^#\/signin\?error=([^&#]+)$/.exec(hash)?.[1];
  if (error) return { token: null, error: safeDecode(error) };
  const token = /^#\/signin\/([^/?#]+)$/.exec(hash)?.[1];
  if (token) {
    const value = safeDecode(token);
    return value === null ? null : { token: value, error: null };
  }
  return null;
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function isReturnHash(hash: string): boolean {
  return hash.startsWith('#/') && !hash.startsWith(SIGNIN_HASH) && !hash.startsWith('#/invite/');
}

/** Keeps the page the user tried to open, so sign-in can bring them back to it. */
export function rememberReturnHash(
  hash: string,
  storage: Pick<Storage, 'setItem'> = sessionStorage,
) {
  if (!isReturnHash(hash)) return;
  try {
    storage.setItem(RETURN_KEY, hash);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

/** Returns the remembered page once, or the home route. */
export function takeReturnHash(
  storage: Pick<Storage, 'getItem' | 'removeItem'> = sessionStorage,
): string {
  try {
    const hash = storage.getItem(RETURN_KEY);
    storage.removeItem(RETURN_KEY);
    if (hash && isReturnHash(hash)) return hash;
  } catch {
    // Storage can be unavailable in private browsing.
  }
  return '#/';
}

/**
 * Opens the remembered page after a sign-in. A full reload makes every provider
 * read the new session.
 */
export function continueAfterSignIn(
  location: Pick<Location, 'replace' | 'reload' | 'pathname'> = window.location,
  storage?: Pick<Storage, 'getItem' | 'removeItem'>,
): void {
  const target = takeReturnHash(storage);
  // `replace` changes only the hash, which does not load the page; `reload` does.
  location.replace(`${location.pathname}${target}`);
  location.reload();
}
