import { describe, expect, it } from 'vitest';
import { ROUTES, ROUTE_MODULES, SCREEN_ROUTES } from './navigation';
import { matchScreenRoute } from './screenRoutes';

describe('matchScreenRoute', () => {
  it.each(SCREEN_ROUTES.filter((r) => !r.pattern.includes(':')))(
    'matches the fixed path $pattern',
    (route) => {
      expect(matchScreenRoute(`#${route.pattern}`)?.route.key).toBe(route.key);
    },
  );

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
    expect(matchScreenRoute('#/recipes/v-1/extra')).toBeNull();
    expect(matchScreenRoute('#/recipes//scale')).toBeNull();
    expect(matchScreenRoute('#/recipes/%E0%A4%A/scale')).toBeNull();
    expect(matchScreenRoute('#/import/extra')).toBeNull();
  });

  it('matches one recipe (E02) and keeps the fixed compare route first', () => {
    const recipe = matchScreenRoute('#/recipes/r%201');
    expect(recipe?.route.key).toBe('E02');
    expect(recipe?.params).toEqual({ recipeId: 'r 1' });
    expect(matchScreenRoute('#/recipes/compare')?.route.key).toBe('E18');
  });

  it('matches the wired product screens with their parameters', () => {
    expect(matchScreenRoute('#/recipes/new')?.route.key).toBe('E01');
    expect(matchScreenRoute('#/recipes/new/alternative')?.route.key).toBe('E33');
    expect(matchScreenRoute('#/recipes/r%201/start-batch')).toEqual({
      route: expect.objectContaining({ key: 'E46', moduleId: 'core' }),
      params: { recipeId: 'r 1' },
    });
    expect(matchScreenRoute('#/batches/b-1')).toEqual({
      route: expect.objectContaining({ key: 'E15', moduleId: 'core' }),
      params: { batchId: 'b-1' },
    });
    expect(matchScreenRoute('#/batches/b-1/fermentation')).toEqual({
      route: expect.objectContaining({ key: 'E06', moduleId: 'core' }),
      params: { batchId: 'b-1' },
    });
    expect(matchScreenRoute('#/style-guides/compare?bjcpGuideId=a&baGuideId=b')?.params).toEqual({
      bjcpGuideId: 'a',
      baGuideId: 'b',
    });
    expect(matchScreenRoute('#/stock/inventory')?.route.moduleId).toBe('stock');
    expect(matchScreenRoute('#/stock/receiving')?.route.moduleId).toBe('stock');
    expect(matchScreenRoute('#/stock/trace')?.route).toEqual(
      expect.objectContaining({ key: 'E50', moduleId: 'stock' }),
    );
    expect(matchScreenRoute('#/production')?.route.moduleId).toBe('production');
    expect(matchScreenRoute('#/search')?.route.moduleId).toBe('core');
    expect(matchScreenRoute('#/help')?.route).toEqual(
      expect.objectContaining({ key: 'E63', moduleId: 'core' }),
    );
    expect(matchScreenRoute('#/containers/c%201/label')).toEqual({
      route: expect.objectContaining({ key: 'E44', moduleId: 'production' }),
      params: { containerId: 'c 1' },
    });
    expect(matchScreenRoute('#/today')?.route).toEqual(
      expect.objectContaining({ key: 'E19', moduleId: 'core' }),
    );
    expect(matchScreenRoute('#/reports')?.route).toEqual(
      expect.objectContaining({ key: 'E26', moduleId: 'core' }),
    );
    expect(matchScreenRoute('#/vessels/moves')?.route).toEqual(
      expect.objectContaining({ key: 'E39', moduleId: 'production' }),
    );
    expect(matchScreenRoute('#/production/tank-tour')?.route).toEqual(
      expect.objectContaining({ key: 'E45', moduleId: 'production' }),
    );
    expect(matchScreenRoute('#/recipes/v%201/explanation')).toEqual({
      route: expect.objectContaining({ key: 'E51', moduleId: 'core' }),
      params: { versionId: 'v 1' },
    });
    expect(matchScreenRoute('#/approvals')?.route).toEqual(
      expect.objectContaining({ key: 'E20', moduleId: 'core' }),
    );
    expect(matchScreenRoute('#/batches/b%201/quality')).toEqual({
      route: expect.objectContaining({ key: 'E21', moduleId: 'core' }),
      params: { batchId: 'b 1' },
    });
    expect(matchScreenRoute('#/settings/connected-apps')?.route.moduleId).toBeNull();
  });

  it('keeps the fixed new recipe paths before the recipe parameter', () => {
    const keys = SCREEN_ROUTES.map((route) => route.key);
    expect(keys.indexOf('E01')).toBeLessThan(keys.indexOf('E02'));
    expect(keys.indexOf('E33')).toBeLessThan(keys.indexOf('E46'));
    expect(matchScreenRoute('#/recipes/new')?.params).toEqual({});
  });

  it('does not capture a batch path that has no screen', () => {
    expect(matchScreenRoute('#/batches/b-1/unknown')).toBeNull();
    expect(matchScreenRoute('#/batches/b-1/fermentation/extra')).toBeNull();
  });

  it('returns the module of the route', () => {
    expect(matchScreenRoute('#/operator')?.route.moduleId).toBe('production');
    expect(matchScreenRoute('#/tools')?.route.moduleId).toBeNull();
  });

  it('matches the equipment path with the core module', () => {
    const match = matchScreenRoute('#/settings/equipment');
    expect(match?.route.key).toBe('E29');
    expect(match?.route.moduleId).toBe('core');
  });

  it('matches the security path with no module', () => {
    const match = matchScreenRoute('#/settings/security');
    expect(match?.route.key).toBe('E62');
    expect(match?.route.moduleId).toBeNull();
  });

  it('matches the audit path with the core module', () => {
    const match = matchScreenRoute('#/settings/audit');
    expect(match?.route.key).toBe('E42');
    expect(match?.route.moduleId).toBe('core');
  });
});

describe('SCREEN_ROUTES consistency', () => {
  it('has unique keys and patterns', () => {
    expect(new Set(SCREEN_ROUTES.map((r) => r.key)).size).toBe(SCREEN_ROUTES.length);
    expect(new Set(SCREEN_ROUTES.map((r) => r.pattern)).size).toBe(SCREEN_ROUTES.length);
  });

  it('does not repeat a navigation route', () => {
    for (const route of SCREEN_ROUTES)
      expect(ROUTES as readonly string[]).not.toContain(route.pattern);
  });

  it('uses only known module ids', () => {
    const known = new Set<string | null>([...Object.values(ROUTE_MODULES), 'team', 'cost_reports']);
    for (const route of SCREEN_ROUTES) expect(known.has(route.moduleId)).toBe(true);
  });
});
