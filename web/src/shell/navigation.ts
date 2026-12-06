export const ROUTES = ['/', '/recipes', '/batches', '/stock', '/containers', '/settings'] as const;
export type AppRoute = (typeof ROUTES)[number];

/**
 * The module that each screen needs. The ids match `x-module` in the OpenAPI file.
 * `null` means the screen needs no module (Home, and Settings where modules are managed).
 */
export const ROUTE_MODULES: Record<AppRoute, string | null> = {
  '/': null,
  '/recipes': 'core',
  '/batches': 'core',
  '/stock': 'stock',
  '/containers': 'production',
  '/settings': null,
};

export type ScreenRouteId =
  | 'E14'
  | 'E16'
  | 'E18'
  | 'E27'
  | 'E28'
  | 'E30'
  | 'E32'
  | 'E33'
  | 'E41'
  | 'E47'
  | 'E52'
  | 'E53'
  | 'E54'
  | 'E55'
  | 'E57'
  | 'E61';

export interface ScreenRoute {
  key: ScreenRouteId;
  /** Path with optional `:param` segments. Matched by `matchScreenRoute`. */
  pattern: string;
  /** The module that the screen needs, or `null` for none. */
  moduleId: string | null;
  /** Optional query filter. The route matches only when every listed key has the listed value. */
  query?: Record<string, string>;
}

/**
 * Screens that the route map (K1) binds beyond the six navigation entries above.
 * These routes are reachable by link and hash only. They are not navigation entries.
 * Put a fixed segment before a `:param` segment that could match it.
 */
export const SCREEN_ROUTES: readonly ScreenRoute[] = [
  { key: 'E14', pattern: '/import', moduleId: 'core' },
  { key: 'E16', pattern: '/tools', moduleId: null },
  { key: 'E18', pattern: '/recipes/compare', moduleId: 'core' },
  { key: 'E27', pattern: '/fermentation-profiles', moduleId: 'core' },
  { key: 'E28', pattern: '/settings/alert-rules', moduleId: null },
  { key: 'E30', pattern: '/settings/devices', moduleId: null },
  { key: 'E32', pattern: '/calendar', moduleId: 'core' },
  { key: 'E33', pattern: '/recipes/new', moduleId: 'core', query: { type: 'alternative' } },
  { key: 'E41', pattern: '/settings/invite', moduleId: 'team' },
  { key: 'E47', pattern: '/recipes/:versionId/scale', moduleId: 'core' },
  { key: 'E52', pattern: '/ingredients/new', moduleId: 'core' },
  { key: 'E53', pattern: '/water-reports', moduleId: 'core' },
  { key: 'E54', pattern: '/calibration', moduleId: 'core' },
  { key: 'E55', pattern: '/operator', moduleId: 'production' },
  { key: 'E57', pattern: '/settings/notifications', moduleId: 'core' },
  { key: 'E61', pattern: '/notifications', moduleId: null },
];
