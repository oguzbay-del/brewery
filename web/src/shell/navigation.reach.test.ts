import { describe, expect, it } from 'vitest';
import { getTextKeys, translate } from '../i18n/catalog';
import { NAV_MODULE_IDS, entryModuleId } from './navAccess';
import { currentNavTarget } from './navCurrent';
import {
  NAV_GROUPS,
  PAGE_LINKS,
  SCREEN_ROUTES,
  SETTINGS_ENTRIES,
  TRADE_GATES,
  hasPathParam,
  navGateAllows,
  parentRouteOf,
  screenHash,
  type NavEntry,
  type ScreenRouteId,
} from './navigation';
import { matchScreenRoute } from './screenRoutes';

/**
 * Routes without a path parameter that are opened only from another screen, not from the
 * sidebar, the settings list or the page links. Each entry gives the reason and the screen
 * that links to it.
 */
const OPENED_FROM_ANOTHER_SCREEN: Partial<Record<ScreenRouteId, string>> = {
  E01: 'A create action: the Recipes list has the "New recipe" button.',
  E33: 'A create action: the Recipes list has the "New alternative drink" button.',
  E38: 'A recipe tool: the Recipes list has the style guide comparison link.',
  E75N: 'A create action: the purchase order list has the "New order" link.',
  E74N: 'A create action: the purchase request list has the "New request" link.',
  E70N: 'A create action: the shipment list has the "New trip" link.',
  E79S: 'The plan board has the link to the standing orders (PlanBoardScreen).',
  E81: 'The plan board has the link to the affected orders (PlanBoardScreen).',
  E82: 'The service calendar has the link to the equipment (ServiceCalendarScreen).',
  E83P: 'The service calendar has the link to the cleaning plans (ServiceCalendarScreen).',
  E83T: 'The service calendar has the link to the tickets (ServiceCalendarScreen).',
  E65I: 'The customer list has the import link (CustomersScreen).',
  E88N: 'A create action: the checklist template list has the "New template" link.',
  E88I: 'The links of the checklist screens (ChecklistLinks).',
  E90: 'The links of the checklist screens (ChecklistLinks).',
  E90T: 'The links of the checklist screens (ChecklistLinks), and the Today screen.',
  E67N: 'A create action: the sales order list has the "New order" link.',
  E85R: 'The complaint list has the report link (ComplaintsScreen).',
  E87: 'The complaint list has the link to the returns (ComplaintsScreen).',
  E18: 'Needs two version ids in the query: the recipe reader (E02) links to it.',
};

/** Routes with a path parameter and the parent screen that links to them. */
const PARENT_LINKS: Partial<Record<ScreenRouteId, string>> = {
  E02: 'Recipes list row (RecipesRoute).',
  E04: 'Back to brew day strip (BrewReturnStrip).',
  E06: 'Batch summary (BatchListScreen).',
  E15: 'Accepted share of a batch (InviteAcceptanceScreen).',
  E21: 'Batch summary (BatchListScreen), Business mode.',
  E44: 'Keg row (ContainersScreen).',
  E46: 'Recipe reader (RecipeDetailLinks).',
  E12: 'Recipe reader (RecipeDetailLinks).',
  E47: 'Recipe reader (RecipeDetailLinks).',
  E51: 'Recipe reader (RecipeDetailLinks).',
  E49: 'Vessel name on the production board (E09Route).',
  E65D: 'Customer name in the customer list (CustomersScreen).',
  E67D: 'Order number in the sales order list (SalesOrdersScreen).',
  E85D: 'Complaint number in the complaint list (ComplaintsScreen).',
  E87D: 'Return number in the return list (ReturnsScreen).',
  E77D: 'Order code in the packaging order list (PackagingOrdersScreen).',
  E78: 'Lot code in the finished stock (FinishedStockScreen).',
  E73D: 'Supplier name in the supplier list (SuppliersScreen).',
  E74D: 'Request number in the purchase request list (RequestsScreen).',
  E70D: 'Trip number in the shipment list (ShipmentsScreen).',
  E80: 'Product name on the plan board (PlanBoardScreen).',
  E82D: 'Equipment code in the equipment list (EquipmentListScreen).',
  E83D: 'Ticket number in the ticket list (TicketsScreen).',
  E88D: 'Template name in the template list (ChecklistTemplatesScreen).',
  E88V: 'Instruction title in the instruction list (InstructionsScreen).',
  E90D: 'List name in the checklist history (ChecklistHistoryScreen).',
  E75D: 'Order number in the order list (OrdersScreen).',
};

const allEntries: readonly NavEntry[] = [
  ...NAV_GROUPS.flatMap((group) => group.entries),
  ...SETTINGS_ENTRIES,
  ...Object.values(PAGE_LINKS).flat(),
];

function screenKeys(entries: readonly NavEntry[]): ScreenRouteId[] {
  return entries.flatMap((entry) => (entry.kind === 'screen' ? [entry.key] : []));
}

const linkedKeys = new Set(screenKeys(allEntries));

describe('screen route reach', () => {
  it('links every route without a path parameter from the navigation or an allowed screen', () => {
    const missing = SCREEN_ROUTES.filter(
      (route) =>
        !hasPathParam(route.pattern) &&
        !linkedKeys.has(route.key) &&
        OPENED_FROM_ANOTHER_SCREEN[route.key] === undefined,
    ).map((route) => `${route.key} ${route.pattern}`);
    expect(missing).toEqual([]);
  });

  it('keeps the allow list current', () => {
    const stale = Object.keys(OPENED_FROM_ANOTHER_SCREEN).filter((key) => {
      const route = SCREEN_ROUTES.find((candidate) => candidate.key === key);
      return !route || hasPathParam(route.pattern) || linkedKeys.has(route.key);
    });
    expect(stale).toEqual([]);
    for (const reason of Object.values(OPENED_FROM_ANOTHER_SCREEN)) {
      expect(reason?.trim()).not.toBe('');
    }
  });

  it('names the parent screen of every route with a path parameter', () => {
    const withParam = SCREEN_ROUTES.filter((route) => hasPathParam(route.pattern)).map(
      (route) => route.key,
    );
    expect(Object.keys(PARENT_LINKS).sort()).toEqual([...withParam].sort());
  });

  it('puts no route with a path parameter in the navigation', () => {
    const withParam = screenKeys(allEntries).filter((key) =>
      hasPathParam(SCREEN_ROUTES.find((route) => route.key === key)?.pattern ?? ''),
    );
    expect(withParam).toEqual([]);
  });

  it('shows each screen once in the sidebar and once in the settings list', () => {
    const sidebar = screenKeys(NAV_GROUPS.flatMap((group) => group.entries));
    expect(new Set(sidebar).size).toBe(sidebar.length);
    const settings = screenKeys(SETTINGS_ENTRIES);
    expect(new Set(settings).size).toBe(settings.length);
    expect(settings.filter((key) => sidebar.includes(key))).toEqual([]);
  });

  it('keeps the six root routes in the sidebar', () => {
    const routes = NAV_GROUPS.flatMap((group) => group.entries).flatMap((entry) =>
      entry.kind === 'route' ? [entry.route] : [],
    );
    expect([...routes].sort()).toEqual(
      ['/', '/batches', '/containers', '/recipes', '/settings', '/stock'].sort(),
    );
  });

  it('gives each entry a hash that opens its own screen', () => {
    for (const key of linkedKeys) {
      expect(matchScreenRoute(screenHash(key))?.route.key).toBe(key);
    }
  });

  it('uses only the module ids that the navigation gate reads', () => {
    const known: readonly (string | null)[] = [null, ...NAV_MODULE_IDS];
    const unknown = allEntries
      .map((entry) => entryModuleId(entry))
      .filter((moduleId) => !known.includes(moduleId));
    expect(unknown).toEqual([]);
    const routeModules = SCREEN_ROUTES.map((route) => route.moduleId).filter(
      (moduleId) => !known.includes(moduleId),
    );
    expect(routeModules).toEqual([]);
  });
});

describe('navigation labels', () => {
  const labels = [
    ...NAV_GROUPS.flatMap((group) => (group.label ? [group.label] : [])),
    ...allEntries.flatMap((entry) => (entry.kind === 'screen' ? [entry.label] : [])),
  ];

  it.each(['tr', 'en'] as const)('has a non-empty %s text for every label', (locale) => {
    const keys = new Set(getTextKeys(locale));
    const problems = labels.filter((key) => !keys.has(key) || translate(key, locale).trim() === '');
    expect(problems).toEqual([]);
  });
});

describe('navGateAllows', () => {
  const business = { mode: 'business' as const, permissions: ['recipe.approve'] };
  const home = { mode: 'home' as const, permissions: [] };
  const unknown = { mode: null, permissions: null };

  it('hides a Business entry in Home mode only', () => {
    expect(navGateAllows({ mode: 'business' }, home)).toBe(false);
    expect(navGateAllows({ mode: 'business' }, business)).toBe(true);
    expect(navGateAllows({ mode: 'business' }, unknown)).toBe(true);
  });

  it('hides an entry when the permission is missing', () => {
    expect(navGateAllows({ permission: 'recipe.approve' }, business)).toBe(true);
    expect(navGateAllows({ permission: 'reports.export' }, business)).toBe(false);
    expect(navGateAllows({ permission: 'reports.export' }, unknown)).toBe(true);
  });

  it('needs all permissions of `allOf` and one permission of `anyOf`', () => {
    const buyer = { mode: 'business' as const, permissions: ['purchasing.view'] };
    const costs = { mode: 'business' as const, permissions: ['purchasing.view', 'cost.view'] };
    expect(navGateAllows(TRADE_GATES.E73, buyer)).toBe(true);
    expect(navGateAllows(TRADE_GATES.E75, buyer)).toBe(false);
    expect(navGateAllows(TRADE_GATES.E75, costs)).toBe(true);
    expect(navGateAllows(TRADE_GATES.E08W, buyer)).toBe(true);
    expect(navGateAllows(TRADE_GATES.E08F, buyer)).toBe(false);
    expect(navGateAllows(TRADE_GATES.E75, unknown)).toBe(true);
    expect(navGateAllows(TRADE_GATES.E73, home)).toBe(false);
  });

  it('allows an entry without limits', () => {
    expect(navGateAllows({}, home)).toBe(true);
  });
});

describe('current navigation entry', () => {
  it.each([
    ['#/', { kind: 'route', route: '/' }],
    ['#/nope', { kind: 'route', route: '/' }],
    ['#/recipes', { kind: 'route', route: '/recipes' }],
    ['#/calendar', { kind: 'screen', key: 'E32' }],
    ['#/settings/equipment', { kind: 'route', route: '/settings' }],
    ['#/stock/inventory', { kind: 'route', route: '/stock' }],
    ['#/production', { kind: 'screen', key: 'E09' }],
    ['#/recipes/r1', { kind: 'route', route: '/recipes' }],
    ['#/recipes/r1/boil', { kind: 'route', route: '/recipes' }],
    ['#/batches/b1/quality', { kind: 'route', route: '/batches' }],
    ['#/style-guides/compare?bjcpGuideId=g1', null],
  ])('marks the entry of %s', (hash, expected) => {
    expect(currentNavTarget(hash)).toEqual(expected);
  });

  it('gives Settings as the parent of the settings list', () => {
    expect(parentRouteOf('E29')).toBe('/settings');
    expect(parentRouteOf('E07')).toBe('/stock');
    expect(parentRouteOf('E32')).toBeNull();
  });
});
