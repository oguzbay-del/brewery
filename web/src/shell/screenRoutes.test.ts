import { describe, expect, it } from 'vitest';
import { ROUTES, ROUTE_MODULES, SCREEN_ROUTES } from './navigation';
import { matchScreenRoute } from './screenRoutes';

describe('matchScreenRoute', () => {
  it.each(SCREEN_ROUTES.filter((r) => !r.pattern.includes(':') && !r.query))(
    'matches the fixed path $pattern',
    (route) => {
      expect(matchScreenRoute(`#${route.pattern}`)?.route.key).toBe(route.key);
    },
  );

  it('matches E33 only with the query type=alternative', () => {
    expect(matchScreenRoute('#/recipes/new?type=alternative')?.route.key).toBe('E33');
    expect(matchScreenRoute('#/recipes/new')?.route.key).not.toBe('E33');
    expect(matchScreenRoute('#/recipes/new?type=other')?.route.key).not.toBe('E33');
    expect(matchScreenRoute('#/recipes/new')).toBeNull();
  });

  it('reads a path parameter', () => {
    const match = matchScreenRoute('#/recipes/v%201/scale');
    expect(match?.route.key).toBe('E47');
    expect(match?.params.versionId).toBe('v 1');
  });

  it('reads query parameters and lets a fixed path win over a parameter', () => {
    const match = matchScreenRoute('#/recipes/compare?versionId=a&otherVersionId=b');
    expect(match?.route.key).toBe('E18');
    expect(match?.params).toEqual({ versionId: 'a', otherVersionId: 'b' });
  });

  it('does not capture unknown, partial or malformed paths', () => {
    expect(matchScreenRoute('#/')).toBeNull();
    expect(matchScreenRoute('#/recipes/v-1')).toBeNull();
    expect(matchScreenRoute('#/recipes//scale')).toBeNull();
    expect(matchScreenRoute('#/recipes/%E0%A4%A/scale')).toBeNull();
    expect(matchScreenRoute('#/import/extra')).toBeNull();
  });

  it('returns the module of the route', () => {
    expect(matchScreenRoute('#/operator')?.route.moduleId).toBe('production');
    expect(matchScreenRoute('#/tools')?.route.moduleId).toBeNull();
  });
});

describe('SCREEN_ROUTES consistency', () => {
  it('has unique keys and unique patterns among routes without a query', () => {
    expect(new Set(SCREEN_ROUTES.map((r) => r.key)).size).toBe(SCREEN_ROUTES.length);
    const plain = SCREEN_ROUTES.filter((r) => !r.query);
    expect(new Set(plain.map((r) => r.pattern)).size).toBe(plain.length);
  });

  it('does not repeat a navigation route', () => {
    for (const route of SCREEN_ROUTES)
      expect(ROUTES as readonly string[]).not.toContain(route.pattern);
  });

  it('uses only known module ids', () => {
    const known = new Set<string | null>([...Object.values(ROUTE_MODULES), 'team']);
    for (const route of SCREEN_ROUTES) expect(known.has(route.moduleId)).toBe(true);
  });
});
