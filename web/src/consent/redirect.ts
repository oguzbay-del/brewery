// The redirect addresses that the server accepts (sunucu oauth/client.rs,
// `valid_redirect_uri`): HTTPS, HTTP on this computer, and the private-use scheme of a native
// app. The same schemes are refused here before the browser leaves the page.
const REFUSED_SCHEMES = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'blob:',
  'file:',
  'about:',
  'ftp:',
  'ws:',
  'wss:',
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isSafeRedirect(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password || REFUSED_SCHEMES.has(url.protocol)) return false;
  if (url.protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname);
  return true;
}
