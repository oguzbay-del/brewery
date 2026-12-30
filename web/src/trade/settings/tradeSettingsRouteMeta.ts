/**
 * The route entry of the trade settings. The shell route table reads it, so the path, the
 * mode and the permissions of the screen live with the screen and not in the route table.
 */

export type WorkspaceMode = 'home' | 'business' | 'production';

export interface TradeSettingsRouteMeta {
  /** Path of the screen inside the workspace. */
  path: string;
  /** The screen shows only in Business mode. */
  modes: WorkspaceMode[];
  /** Permission that opens the purchase item and warehouse lists. */
  purchasePermission: string;
  /** Permission that adds the purchase cost value. */
  costPermission: string;
  /** Permission that opens the finished product list. */
  salesPermission: string;
  /** Text key of the navigation label. */
  navLabelKey: string;
}

export const TRADE_SETTINGS_ROUTE_META: TradeSettingsRouteMeta = {
  path: '/trade/settings',
  modes: ['business'],
  purchasePermission: 'purchasing.view',
  costPermission: 'cost.view',
  salesPermission: 'sales.view',
  navLabelKey: 'ui.trade.settings.title',
};

/** True when the route entry belongs to a workspace mode. */
export function tradeSettingsRouteVisible(mode: WorkspaceMode): boolean {
  return TRADE_SETTINGS_ROUTE_META.modes.includes(mode);
}
