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
  | 'E01'
  | 'E02'
  | 'E06'
  | 'E07'
  | 'E08'
  | 'E09'
  | 'E14'
  | 'E16'
  | 'E18'
  | 'E19'
  | 'E20'
  | 'E21'
  | 'E26'
  | 'E39'
  | 'E45'
  | 'E51'
  | 'E27'
  | 'E28'
  | 'E29'
  | 'E30'
  | 'E31'
  | 'E32'
  | 'E33'
  | 'E36'
  | 'E38'
  | 'E41'
  | 'E42'
  | 'E44'
  | 'E46'
  | 'E47'
  | 'E50'
  | 'E52'
  | 'E53'
  | 'E54'
  | 'E55'
  | 'E57'
  | 'E61'
  | 'E62'
  | 'E63';

export interface ScreenRoute {
  key: ScreenRouteId;
  /** Path with optional `:param` segments. Matched by `matchScreenRoute`. */
  pattern: string;
  /** The module that the screen needs, or `null` for none. */
  moduleId: string | null;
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
  { key: 'E19', pattern: '/today', moduleId: 'core' },
  { key: 'E20', pattern: '/approvals', moduleId: 'core' },
  // Fixed `/recipes/new...` paths before `/recipes/:recipeId...`, so that the fixed segment wins.
  { key: 'E01', pattern: '/recipes/new', moduleId: 'core' },
  { key: 'E33', pattern: '/recipes/new/alternative', moduleId: 'core' },
  { key: 'E06', pattern: '/batches/:batchId/fermentation', moduleId: 'core' },
  { key: 'E21', pattern: '/batches/:batchId/quality', moduleId: 'core' },
  { key: 'E07', pattern: '/stock/inventory', moduleId: 'stock' },
  { key: 'E31', pattern: '/stock/receiving', moduleId: 'stock' },
  { key: 'E50', pattern: '/stock/trace', moduleId: 'stock' },
  { key: 'E08', pattern: '/settings/connected-apps', moduleId: null },
  { key: 'E09', pattern: '/production', moduleId: 'production' },
  { key: 'E36', pattern: '/search', moduleId: 'core' },
  { key: 'E38', pattern: '/style-guides/compare', moduleId: 'core' },
  { key: 'E27', pattern: '/fermentation-profiles', moduleId: 'core' },
  { key: 'E28', pattern: '/settings/alert-rules', moduleId: null },
  { key: 'E29', pattern: '/settings/equipment', moduleId: 'core' },
  { key: 'E30', pattern: '/settings/devices', moduleId: null },
  { key: 'E32', pattern: '/calendar', moduleId: 'core' },
  { key: 'E41', pattern: '/settings/invite', moduleId: 'team' },
  { key: 'E42', pattern: '/settings/audit', moduleId: 'core' },
  { key: 'E44', pattern: '/containers/:containerId/label', moduleId: 'production' },
  { key: 'E47', pattern: '/recipes/:versionId/scale', moduleId: 'core' },
  { key: 'E51', pattern: '/recipes/:versionId/explanation', moduleId: 'core' },
  { key: 'E46', pattern: '/recipes/:recipeId/start-batch', moduleId: 'core' },
  // After `/recipes/compare`, so that the fixed segment wins.
  { key: 'E02', pattern: '/recipes/:recipeId', moduleId: 'core' },
  { key: 'E52', pattern: '/ingredients/new', moduleId: 'core' },
  { key: 'E53', pattern: '/water-reports', moduleId: 'core' },
  { key: 'E54', pattern: '/calibration', moduleId: 'core' },
  { key: 'E55', pattern: '/operator', moduleId: 'production' },
  { key: 'E26', pattern: '/reports', moduleId: 'core' },
  { key: 'E39', pattern: '/vessels/moves', moduleId: 'production' },
  { key: 'E45', pattern: '/production/tank-tour', moduleId: 'production' },
  { key: 'E57', pattern: '/settings/notifications', moduleId: 'core' },
  { key: 'E61', pattern: '/notifications', moduleId: null },
  { key: 'E62', pattern: '/settings/security', moduleId: null },
  { key: 'E63', pattern: '/help', moduleId: 'core' },
];
