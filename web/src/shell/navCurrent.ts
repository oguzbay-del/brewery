import { NAV_GROUPS, ROUTES, parentRouteOf, type AppRoute, type ScreenRouteId } from './navigation';
import { matchScreenRoute } from './screenRoutes';

/** The sidebar entry that is current for a hash, or `null` for none. */
export type NavTarget = { kind: 'screen'; key: ScreenRouteId } | { kind: 'route'; route: AppRoute };

function hasOwnEntry(key: ScreenRouteId): boolean {
  return NAV_GROUPS.some((group) =>
    group.entries.some((entry) => entry.kind === 'screen' && entry.key === key),
  );
}

function asRoute(path: string): AppRoute | null {
  return ROUTES.includes(path as AppRoute) ? (path as AppRoute) : null;
}

/** The root route of the first path segment (`/recipes/r1/boil` gives `/recipes`). */
function segmentRoot(path: string): AppRoute | null {
  const first = path.split('/')[1];
  return first ? asRoute(`/${first}`) : null;
}

export function currentNavTarget(hash: string): NavTarget | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryAt = raw.indexOf('?');
  const path = (queryAt === -1 ? raw : raw.slice(0, queryAt)) || '/';
  const match = matchScreenRoute(hash);
  if (match) {
    const { key } = match.route;
    if (hasOwnEntry(key)) return { kind: 'screen', key };
    const parent = parentRouteOf(key) ?? segmentRoot(path);
    return parent ? { kind: 'route', route: parent } : null;
  }
  // An unknown hash shows Home, so Home is current.
  const root = asRoute(path) ?? segmentRoot(path) ?? '/';
  return { kind: 'route', route: root };
}
