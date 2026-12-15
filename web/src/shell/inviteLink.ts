// The server e-mails `{web_base_url}/invite?token=...` (sunucu access.rs). The app routes
// by hash, so this maps that path to the hash route that the invitation screen reads.
export function inviteHashFromLocation(pathname: string, search: string): string | null {
  if (pathname !== '/invite') return null;
  const token = new URLSearchParams(search).get('token');
  if (!token) return null;
  return `#/invite/${encodeURIComponent(token)}`;
}

// Rewrites an e-mailed invitation link to the hash route before the first render.
// Return true when the link was rewritten.
export function redirectInviteLink(
  location: Pick<Location, 'pathname' | 'search'> = window.location,
  history: Pick<History, 'replaceState'> = window.history,
): boolean {
  const hash = inviteHashFromLocation(location.pathname, location.search);
  if (hash === null) return false;
  history.replaceState(null, '', `/${hash}`);
  return true;
}
