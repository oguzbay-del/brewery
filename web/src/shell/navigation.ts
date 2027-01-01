import type { TextKey } from '../i18n/catalog';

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
  | 'E04'
  | 'E06'
  | 'E07'
  | 'E08'
  | 'E09'
  | 'E09P'
  | 'E26C'
  | 'E12'
  | 'E14'
  | 'E15'
  | 'E16'
  | 'E18'
  | 'E19'
  | 'E20'
  | 'E21'
  | 'E22'
  | 'E25'
  | 'E26'
  | 'E35'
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
  | 'E41M'
  | 'E41S'
  | 'E42'
  | 'E44'
  | 'E44L'
  | 'E46'
  | 'E47'
  | 'E49'
  | 'E50'
  | 'E52'
  | 'E53'
  | 'E54'
  | 'E55'
  | 'E56'
  | 'E57'
  | 'E58'
  | 'E59'
  | 'E61'
  | 'E62'
  | 'E63'
  | TradeScreenKey;

/**
 * The purchasing and sales screens. A letter after the key marks a part of the screen with its own route:
 * `D` detail, `N` new, `I` import, `R` report. The purchasing settings are parts of E08 (screen matrix). E23C
 * (kegs at the customers) is a part of E23; E26S and E26A (sales reports, accounting export) are
 * parts of E26. E79S: standing orders. E83P: cleaning plans. E83T: service tickets.
 * E88I: work instructions. E88V: the versions of one instruction. E90T: checklist tasks.
 */
export type TradeScreenKey =
  | 'E65'
  | 'E65I'
  | 'E65D'
  | 'E66'
  | 'E67'
  | 'E67N'
  | 'E67D'
  | 'E68'
  | 'E70'
  | 'E70N'
  | 'E70D'
  | 'E73'
  | 'E73D'
  | 'E74'
  | 'E74N'
  | 'E74D'
  | 'E75'
  | 'E75N'
  | 'E75D'
  | 'E76'
  | 'E77'
  | 'E77D'
  | 'E78'
  | 'E79'
  | 'E79S'
  | 'E80'
  | 'E81'
  | 'E82'
  | 'E82D'
  | 'E83'
  | 'E83P'
  | 'E83T'
  | 'E83D'
  | 'E85'
  | 'E85R'
  | 'E85D'
  | 'E87'
  | 'E87D'
  | 'E88'
  | 'E88N'
  | 'E88D'
  | 'E88I'
  | 'E88V'
  | 'E90'
  | 'E90D'
  | 'E90T'
  | 'E23C'
  | 'E26S'
  | 'E26A'
  | 'E08V'
  | 'E08I'
  | 'E08W'
  | 'E08F'
  | 'E08L';

export interface ScreenRoute {
  key: ScreenRouteId;
  /** Path with optional `:param` segments. Matched by `matchScreenRoute`. */
  pattern: string;
  /** The module that the screen needs, or `null` for none. */
  moduleId: string | null;
}

/**
 * Screens that the route map (K1) binds beyond the six root routes above. `NAV_GROUPS`,
 * `SETTINGS_ENTRIES` and `PAGE_LINKS` below link them; a screen with a `:param` segment is
 * linked from the screen of its parent object.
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
  { key: 'E15', pattern: '/batches/:batchId', moduleId: 'core' },
  { key: 'E04', pattern: '/batches/:batchId/brew-day', moduleId: 'core' },
  { key: 'E06', pattern: '/batches/:batchId/fermentation', moduleId: 'core' },
  { key: 'E21', pattern: '/batches/:batchId/quality', moduleId: 'core' },
  { key: 'E07', pattern: '/stock/inventory', moduleId: 'stock' },
  { key: 'E31', pattern: '/stock/receiving', moduleId: 'stock' },
  { key: 'E50', pattern: '/stock/trace', moduleId: 'stock' },
  { key: 'E08', pattern: '/settings/connected-apps', moduleId: null },
  { key: 'E09', pattern: '/production', moduleId: 'production' },
  // The tank plan is a part of E09 (concept panel `pane-pr`) with its own route.
  { key: 'E09P', pattern: '/production/plan', moduleId: 'production' },
  // Batch cost analysis is a part of the cost reports (E26) with its own route.
  { key: 'E26C', pattern: '/production/costs', moduleId: 'cost_reports' },
  { key: 'E36', pattern: '/search', moduleId: 'core' },
  { key: 'E38', pattern: '/style-guides/compare', moduleId: 'core' },
  { key: 'E27', pattern: '/fermentation-profiles', moduleId: 'core' },
  { key: 'E28', pattern: '/settings/alert-rules', moduleId: null },
  { key: 'E29', pattern: '/settings/equipment', moduleId: 'core' },
  { key: 'E30', pattern: '/settings/devices', moduleId: null },
  { key: 'E59', pattern: '/settings/package-types', moduleId: 'production' },
  { key: 'E35', pattern: '/settings/subscription', moduleId: null },
  { key: 'E32', pattern: '/calendar', moduleId: 'core' },
  { key: 'E41', pattern: '/settings/invite', moduleId: 'team' },
  // The members and the roles are a part of E41 with their own route.
  { key: 'E41M', pattern: '/settings/members', moduleId: 'team' },
  // The Home owner's list of shares is a part of E41. Home has no Team module, so it is `core`.
  { key: 'E41S', pattern: '/settings/shares', moduleId: 'core' },
  { key: 'E42', pattern: '/settings/audit', moduleId: 'core' },
  { key: 'E44', pattern: '/containers/:containerId/label', moduleId: 'production' },
  // The label sheet for tanks and stock lots is a part of E44 with its own route.
  { key: 'E44L', pattern: '/labels', moduleId: 'production' },
  { key: 'E47', pattern: '/recipes/:versionId/scale', moduleId: 'core' },
  { key: 'E12', pattern: '/recipes/:versionId/water', moduleId: 'core' },
  { key: 'E51', pattern: '/recipes/:versionId/explanation', moduleId: 'core' },
  { key: 'E46', pattern: '/recipes/:recipeId/start-batch', moduleId: 'core' },
  // After `/recipes/compare`, so that the fixed segment wins.
  { key: 'E02', pattern: '/recipes/:recipeId', moduleId: 'core' },
  { key: 'E52', pattern: '/ingredients/new', moduleId: 'core' },
  { key: 'E53', pattern: '/water-reports', moduleId: 'core' },
  { key: 'E54', pattern: '/calibration', moduleId: 'core' },
  { key: 'E55', pattern: '/operator', moduleId: 'production' },
  { key: 'E56', pattern: '/today/layout', moduleId: 'core' },
  { key: 'E26', pattern: '/reports', moduleId: 'core' },
  { key: 'E39', pattern: '/vessels/moves', moduleId: 'production' },
  // After `/vessels/moves`, so that the fixed segment wins.
  { key: 'E49', pattern: '/vessels/:vesselId', moduleId: 'production' },
  { key: 'E45', pattern: '/production/tank-tour', moduleId: 'production' },
  { key: 'E22', pattern: '/production/cip', moduleId: 'production' },
  { key: 'E25', pattern: '/yeast', moduleId: 'core' },
  { key: 'E57', pattern: '/settings/notifications', moduleId: 'core' },
  { key: 'E58', pattern: '/settings/mode', moduleId: null },
  { key: 'E61', pattern: '/notifications', moduleId: null },
  { key: 'E62', pattern: '/settings/security', moduleId: null },
  { key: 'E63', pattern: '/help', moduleId: 'core' },
  { key: 'E73', pattern: '/purchasing/suppliers', moduleId: 'production' },
  { key: 'E73D', pattern: '/purchasing/suppliers/:supplierId', moduleId: 'production' },
  { key: 'E74', pattern: '/purchasing/requests', moduleId: 'production' },
  { key: 'E74N', pattern: '/purchasing/requests/new', moduleId: 'production' },
  { key: 'E74D', pattern: '/purchasing/requests/:requestId', moduleId: 'production' },
  { key: 'E75', pattern: '/purchasing/orders', moduleId: 'production' },
  { key: 'E75N', pattern: '/purchasing/orders/new', moduleId: 'production' },
  { key: 'E75D', pattern: '/purchasing/orders/:orderId', moduleId: 'production' },
  { key: 'E76', pattern: '/purchasing/receiving', moduleId: 'production' },
  { key: 'E65', pattern: '/sales/customers', moduleId: 'production' },
  // Before `/sales/customers/:customerId`, so that the fixed segment wins.
  { key: 'E65I', pattern: '/sales/customers/import', moduleId: 'production' },
  { key: 'E65D', pattern: '/sales/customers/:customerId', moduleId: 'production' },
  { key: 'E66', pattern: '/settings/price-lists', moduleId: 'production' },
  { key: 'E67', pattern: '/sales/orders', moduleId: 'production' },
  { key: 'E67N', pattern: '/sales/orders/new', moduleId: 'production' },
  { key: 'E67D', pattern: '/sales/orders/:orderId', moduleId: 'production' },
  { key: 'E68', pattern: '/sales/finished-stock', moduleId: 'production' },
  { key: 'E78', pattern: '/sales/finished-stock/:lotId', moduleId: 'production' },
  { key: 'E85', pattern: '/sales/complaints', moduleId: 'production' },
  { key: 'E85R', pattern: '/sales/complaints/report', moduleId: 'production' },
  { key: 'E85D', pattern: '/sales/complaints/:complaintId', moduleId: 'production' },
  { key: 'E87', pattern: '/sales/returns', moduleId: 'production' },
  { key: 'E87D', pattern: '/sales/returns/:returnId', moduleId: 'production' },
  { key: 'E70', pattern: '/sales/shipments', moduleId: 'production' },
  { key: 'E70N', pattern: '/sales/shipments/new', moduleId: 'production' },
  { key: 'E70D', pattern: '/sales/shipments/:shipmentId', moduleId: 'production' },
  { key: 'E23C', pattern: '/sales/kegs', moduleId: 'production' },
  { key: 'E26S', pattern: '/sales/reports', moduleId: 'production' },
  { key: 'E26A', pattern: '/sales/accounting-export', moduleId: 'production' },
  { key: 'E82', pattern: '/service/equipment', moduleId: 'production' },
  { key: 'E82D', pattern: '/service/equipment/:equipmentId', moduleId: 'production' },
  { key: 'E83', pattern: '/service/calendar', moduleId: 'production' },
  { key: 'E83P', pattern: '/service/cleaning-plans', moduleId: 'production' },
  { key: 'E83T', pattern: '/service/tickets', moduleId: 'production' },
  { key: 'E83D', pattern: '/service/tickets/:ticketId', moduleId: 'production' },
  { key: 'E88', pattern: '/checklists/templates', moduleId: 'production' },
  { key: 'E88N', pattern: '/checklists/templates/new', moduleId: 'production' },
  { key: 'E88D', pattern: '/checklists/templates/:templateId', moduleId: 'production' },
  { key: 'E88I', pattern: '/checklists/instructions', moduleId: 'production' },
  { key: 'E88V', pattern: '/checklists/instructions/:instructionId', moduleId: 'production' },
  { key: 'E90T', pattern: '/checklists/tasks', moduleId: 'production' },
  { key: 'E90', pattern: '/checklists/history', moduleId: 'production' },
  { key: 'E90D', pattern: '/checklists/history/:runId', moduleId: 'production' },
  { key: 'E79', pattern: '/production/planning', moduleId: 'production' },
  { key: 'E79S', pattern: '/production/planning/standing-orders', moduleId: 'production' },
  { key: 'E81', pattern: '/production/planning/affected-orders', moduleId: 'production' },
  { key: 'E80', pattern: '/production/planning/products/:productId', moduleId: 'production' },
  { key: 'E77', pattern: '/production/packaging-orders', moduleId: 'production' },
  { key: 'E77D', pattern: '/production/packaging-orders/:orderId', moduleId: 'production' },
  { key: 'E08V', pattern: '/settings/vehicles', moduleId: 'production' },
  { key: 'E08I', pattern: '/settings/purchase-items', moduleId: 'production' },
  { key: 'E08W', pattern: '/settings/warehouses', moduleId: 'production' },
  { key: 'E08F', pattern: '/settings/finished-products', moduleId: 'production' },
  { key: 'E08L', pattern: '/settings/purchase-approval', moduleId: 'production' },
];

/** `home` or `business`: the mode of a workspace (`WorkspaceSummary.mode`). */
export type WorkspaceMode = 'home' | 'business';

/**
 * Extra limits of one navigation entry, after its module. The concept shows the entry only in
 * the given mode, and only to a user with the given workspace-wide permission code.
 */
export interface NavGate {
  mode?: WorkspaceMode;
  permission?: string;
  /** All of these permissions. */
  allOf?: readonly string[];
  /** At least one of these permissions. */
  anyOf?: readonly string[];
  /**
   * Not for a driver, who holds `sales.view` for the stops of a trip only. The server refuses
   * the customers to a role with `delivery.perform` and no sales or warehouse right.
   */
  exceptDriver?: boolean;
  /** Not for quality and the brewmaster, who read the orders but not the trips. */
  exceptQuality?: boolean;
}

const SUPPLIER_GATE: NavGate = { mode: 'business', permission: 'purchasing.view' };
// An order shows purchase prices, so the server asks for `cost.view` too.
const ORDER_GATE: NavGate = { mode: 'business', allOf: ['purchasing.view', 'cost.view'] };

const CUSTOMER_GATE: NavGate = { mode: 'business', permission: 'sales.view', exceptDriver: true };
const COMPLAINT_GATE: NavGate = { mode: 'business', permission: 'complaints.view' };
const REQUEST_GATE: NavGate = {
  mode: 'business',
  anyOf: ['purchasing.request', 'purchasing.view', 'purchasing.manage', 'purchasing.approve'],
};
const SHIPMENT_GATE: NavGate = {
  mode: 'business',
  permission: 'sales.view',
  exceptQuality: true,
};
const PLANNING_GATE: NavGate = { mode: 'business', permission: 'planning.view' };
const SERVICE_GATE: NavGate = { mode: 'business', permission: 'service.view' };
const CHECKLIST_GATE: NavGate = { mode: 'business', permission: 'checklists.view' };
const PACKAGING_GATE: NavGate = { mode: 'business', permission: 'packaging.view' };

/** Who decides recipe versions, and who decides purchasing and sales documents (E20). */
const APPROVAL_GATE: NavGate = {
  mode: 'business',
  anyOf: [
    'recipe.approve',
    'purchasing.approve',
    'sales.approve',
    'workspace.manage',
    // Quality decides the customer returns.
    'release.approve',
  ],
};

/** The read limits of the purchasing and sales screens, for the navigation and for the screens. */
export const TRADE_GATES: Record<TradeScreenKey, NavGate> = {
  E73: SUPPLIER_GATE,
  E73D: SUPPLIER_GATE,
  E74: REQUEST_GATE,
  E74N: { mode: 'business', anyOf: ['purchasing.request', 'purchasing.manage'] },
  E74D: REQUEST_GATE,
  E75: ORDER_GATE,
  E75N: ORDER_GATE,
  E75D: ORDER_GATE,
  // The expected deliveries have no prices, so the warehouse needs no `cost.view`.
  E76: SUPPLIER_GATE,
  E65: CUSTOMER_GATE,
  E65I: { ...CUSTOMER_GATE, allOf: ['sales.manage'] },
  E65D: CUSTOMER_GATE,
  E66: { ...CUSTOMER_GATE, allOf: ['sales.manage'] },
  // The orders follow the customers: the server hides the prices from a role that only reads.
  E67: CUSTOMER_GATE,
  E67N: { ...CUSTOMER_GATE, allOf: ['sales.manage'] },
  E67D: CUSTOMER_GATE,
  E68: PACKAGING_GATE,
  E78: PACKAGING_GATE,
  // A driver sees the own trips, so the limit of the customers is not here.
  E70: SHIPMENT_GATE,
  E70N: { mode: 'business', allOf: ['sales.view', 'delivery.perform'] },
  E70D: SHIPMENT_GATE,
  E23C: { mode: 'business', permission: 'field.view' },
  E26S: CUSTOMER_GATE,
  E26A: { mode: 'business', permission: 'accounting.export' },
  E79: PLANNING_GATE,
  E79S: PLANNING_GATE,
  E80: PLANNING_GATE,
  E81: PLANNING_GATE,
  E82: SERVICE_GATE,
  E82D: SERVICE_GATE,
  E83: SERVICE_GATE,
  E83P: SERVICE_GATE,
  E83T: SERVICE_GATE,
  E83D: SERVICE_GATE,
  E85: COMPLAINT_GATE,
  E85R: COMPLAINT_GATE,
  E85D: COMPLAINT_GATE,
  E87: COMPLAINT_GATE,
  E87D: COMPLAINT_GATE,
  E88: CHECKLIST_GATE,
  E88N: { mode: 'business', allOf: ['checklists.view', 'checklists.manage'] },
  E88D: CHECKLIST_GATE,
  E88I: CHECKLIST_GATE,
  E88V: CHECKLIST_GATE,
  E90: CHECKLIST_GATE,
  E90D: CHECKLIST_GATE,
  E90T: CHECKLIST_GATE,
  E77: PACKAGING_GATE,
  E77D: PACKAGING_GATE,
  E08V: SHIPMENT_GATE,
  E08I: SUPPLIER_GATE,
  E08W: {
    mode: 'business',
    anyOf: ['purchasing.view', 'sales.view', 'packaging.view', 'warehouse.manage'],
  },
  E08F: { mode: 'business', anyOf: ['sales.view', 'packaging.view'] },
  E08L: { mode: 'business', allOf: ['workspace.manage', 'purchasing.view', 'cost.view'] },
};

export type NavEntry =
  | { kind: 'route'; route: AppRoute }
  | ({ kind: 'screen'; key: ScreenRouteId; label: TextKey } & NavGate);

export interface NavGroup {
  id: 'main' | 'recipe' | 'brewing' | 'production' | 'purchasing' | 'system';
  /** The group heading. `null`: the group has no heading. */
  label: TextKey | null;
  entries: readonly NavEntry[];
}

const route = (path: AppRoute): NavEntry => ({ kind: 'route', route: path });
const screen = (key: ScreenRouteId, label: TextKey, gate: NavGate = {}): NavEntry => ({
  kind: 'screen',
  key,
  label,
  ...gate,
});

/**
 * The sidebar of the concept (iPad and web): the six root routes and the root screens, in the
 * groups of the concept screen map (Recipe, Brewing, Production, Purchasing, System). Business-only
 * screens of the `core` module carry `mode: 'business'`. Screens of the `production` and
 * `team` modules need no mode gate, because the server turns those modules off in Home mode.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: 'main',
    label: null,
    entries: [
      route('/'),
      screen('E19', 'ui.nav.today', { mode: 'business' }),
      screen('E56', 'ui.nav.layout', { mode: 'business' }),
      screen('E36', 'ui.nav.search'),
      screen('E61', 'ui.nav.inbox'),
    ],
  },
  {
    id: 'recipe',
    label: 'ui.nav.group_recipe',
    entries: [
      route('/recipes'),
      screen('E14', 'ui.nav.import'),
      screen('E27', 'ui.nav.fermentation_profiles'),
      screen('E53', 'ui.nav.water_reports'),
      screen('E52', 'ui.nav.custom_ingredient'),
    ],
  },
  {
    id: 'brewing',
    label: 'ui.nav.group_brewing',
    entries: [route('/batches'), screen('E32', 'ui.nav.calendar'), screen('E16', 'ui.nav.tools')],
  },
  {
    id: 'production',
    label: 'ui.nav.group_production',
    entries: [
      screen('E09', 'ui.nav.production_board'),
      screen('E09P', 'ui.nav.tank_plan'),
      screen('E79', 'ui.planning.title', TRADE_GATES.E79),
      screen('E55', 'ui.nav.operator'),
      screen('E20', 'ui.nav.approvals', APPROVAL_GATE),
      screen('E77', 'ui.packaging_order.title', TRADE_GATES.E77),
      route('/containers'),
      screen('E39', 'ui.nav.tank_moves'),
      screen('E45', 'ui.nav.tank_tour'),
      screen('E22', 'ui.nav.cip', { mode: 'business' }),
      screen('E25', 'ui.nav.yeast', { mode: 'business' }),
      screen('E88', 'ui.checklists.section', TRADE_GATES.E88),
      screen('E26', 'ui.nav.reports', { mode: 'business', permission: 'reports.export' }),
      screen('E26C', 'ui.nav.batch_costs', { mode: 'business', permission: 'cost.view' }),
    ],
  },
  {
    // Purchasing and sales share one group: at 1280 x 800 the sidebar has no room for one more
    // group heading without a scroll.
    id: 'purchasing',
    label: 'ui.sales.nav_group',
    entries: [
      screen('E65', 'ui.customer.title', TRADE_GATES.E65),
      screen('E67', 'ui.sales_order.title', TRADE_GATES.E67),
      screen('E70', 'ui.shipment.title', TRADE_GATES.E70),
      screen('E23C', 'ui.keg_tracking.title', TRADE_GATES.E23C),
      screen('E85', 'ui.complaint.title', TRADE_GATES.E85),
      screen('E83', 'ui.service.title', TRADE_GATES.E83),
      screen('E68', 'ui.finished_stock.title', TRADE_GATES.E68),
      screen('E74', 'ui.request.title', TRADE_GATES.E74),
      screen('E75', 'ui.purchasing.title_orders', TRADE_GATES.E75),
      screen('E76', 'ui.purchasing.title_receiving', TRADE_GATES.E76),
      screen('E73', 'ui.purchasing.title_suppliers', TRADE_GATES.E73),
      screen('E26S', 'ui.trade_report.title', TRADE_GATES.E26S),
      screen('E26A', 'ui.accounting.title', TRADE_GATES.E26A),
    ],
  },
  {
    id: 'system',
    label: 'ui.nav.group_system',
    entries: [route('/stock'), screen('E54', 'ui.nav.calibration'), route('/settings')],
  },
];

/** The settings list of the concept (Settings page). Each entry opens one settings screen. */
export const SETTINGS_ENTRIES: readonly NavEntry[] = [
  screen('E58', 'ui.nav.settings_mode', { permission: 'workspace.manage' }),
  screen('E29', 'ui.nav.settings_equipment'),
  screen('E59', 'ui.nav.settings_package_types'),
  screen('E08F', 'ui.purchasing.title_products', TRADE_GATES.E08F),
  screen('E08I', 'ui.purchasing.title_items', TRADE_GATES.E08I),
  screen('E08W', 'ui.purchasing.title_warehouses', TRADE_GATES.E08W),
  screen('E08V', 'ui.shipment.vehicles', TRADE_GATES.E08V),
  screen('E66', 'ui.price_list.title', TRADE_GATES.E66),
  screen('E08L', 'ui.purchasing.title_approval_settings', TRADE_GATES.E08L),
  screen('E41', 'ui.nav.settings_users', { permission: 'users.manage' }),
  screen('E41M', 'ui.members.title', { mode: 'business', permission: 'users.manage' }),
  screen('E41S', 'ui.nav.my_shares', { mode: 'home', permission: 'users.manage' }),
  screen('E62', 'ui.nav.settings_security'),
  screen('E35', 'ui.nav.subscription'),
  screen('E42', 'ui.nav.settings_audit', { mode: 'business', permission: 'workspace.manage' }),
  screen('E57', 'ui.nav.settings_notifications'),
  screen('E28', 'ui.nav.settings_alert_rules'),
  screen('E30', 'ui.nav.settings_devices'),
  screen('E08', 'ui.connected_apps.title'),
  screen('E63', 'ui.help.title'),
];

/** Links in the page heading of a root route to the screens under it. */
export const PAGE_LINKS: Partial<Record<AppRoute, readonly NavEntry[]>> = {
  '/stock': [
    screen('E07', 'ui.inventory.inventory'),
    screen('E31', 'ui.stock_receiving.title'),
    screen('E50', 'ui.nav.lot_trace'),
  ],
  '/containers': [
    screen('E09', 'ui.production_board.title'),
    screen('E44L', 'ui.nav.label_sheet', { permission: 'container.manage' }),
  ],
};

/** Whether a route pattern has a `:param` segment. */
export function hasPathParam(pattern: string): boolean {
  return pattern.split('/').some((part) => part.startsWith(':'));
}

/** The route of a screen key. */
export function screenRoute(key: ScreenRouteId): ScreenRoute {
  const found = SCREEN_ROUTES.find((candidate) => candidate.key === key);
  if (!found) throw new Error(`Unknown screen route ${key}`);
  return found;
}

/** The hash link of a screen without path parameters. */
export function screenHash(key: ScreenRouteId): string {
  const { pattern } = screenRoute(key);
  if (hasPathParam(pattern)) throw new Error(`Screen route ${key} needs path parameters`);
  return `#${pattern}`;
}

/**
 * The root route that owns a screen in the settings list or in the page links, or `null`.
 * The sidebar marks this route as current while the screen is open.
 */
export function parentRouteOf(key: ScreenRouteId): AppRoute | null {
  if (SETTINGS_ENTRIES.some((entry) => entry.kind === 'screen' && entry.key === key)) {
    return '/settings';
  }
  for (const [parent, entries] of Object.entries(PAGE_LINKS)) {
    if (entries.some((entry) => entry.kind === 'screen' && entry.key === key)) {
      return parent as AppRoute;
    }
  }
  return null;
}

/**
 * Whether the mode and permission limits allow an entry. `null` mode or permissions mean that
 * the session could not be read: then the interface hides nothing, and the server still
 * enforces the limits (the same rule as the module state `unknown`).
 */
export function navGateAllows(
  gate: NavGate,
  profile: { mode: WorkspaceMode | null; permissions: readonly string[] | null },
): boolean {
  if (gate.mode && profile.mode !== null && profile.mode !== gate.mode) return false;
  const { permissions } = profile;
  if (permissions === null) return true;
  if (gate.permission && !permissions.includes(gate.permission)) return false;
  if (gate.allOf && !gate.allOf.every((code) => permissions.includes(code))) return false;
  const driver =
    permissions.includes('delivery.perform') &&
    !permissions.includes('sales.manage') &&
    !permissions.includes('warehouse.manage');
  if (gate.exceptDriver && driver) return false;
  const quality =
    permissions.includes('quality.record') &&
    !permissions.includes('delivery.perform') &&
    !permissions.includes('sales.manage');
  if (gate.exceptQuality && quality) return false;
  return !gate.anyOf || gate.anyOf.some((code) => permissions.includes(code));
}
