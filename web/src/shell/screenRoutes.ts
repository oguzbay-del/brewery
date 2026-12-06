import { SCREEN_ROUTES, type ScreenRoute } from './navigation';

export interface ScreenRouteMatch {
  route: ScreenRoute;
  /** Path parameters first, then query parameters. A path parameter wins over a query key. */
  params: Record<string, string>;
}

function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split('/').slice(1);
  const pathParts = path.split('/').slice(1);
  if (patternParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const expected = patternParts[index];
    const actual = pathParts[index];
    if (!expected || !actual) return null;
    if (expected.startsWith(':')) {
      try {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

export function matchScreenRoute(hash: string): ScreenRouteMatch | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryAt = raw.indexOf('?');
  const path = (queryAt === -1 ? raw : raw.slice(0, queryAt)) || '/';
  const search = queryAt === -1 ? '' : raw.slice(queryAt + 1);

  for (const route of SCREEN_ROUTES) {
    const params = matchPath(route.pattern, path);
    if (!params) continue;
    const query = new URLSearchParams(search);
    if (
      route.query &&
      !Object.entries(route.query).every(([key, value]) => query.get(key) === value)
    )
      continue;
    for (const [key, value] of query) {
      if (!params[key]) params[key] = value;
    }
    return { route, params };
  }
  return null;
}
