import type { ReactNode } from 'react';
import { TradeSettingsRoute } from './TradeSettingsRoute';
import { TRADE_SETTINGS_ROUTE_META, type WorkspaceMode } from './tradeSettingsRouteMeta';

/** Checks one permission of the signed-in member of the workspace. */
export type PermissionCheck = (permission: string) => boolean;

/** One entry of the shell route table. */
export interface TradeSettingsRouteDescriptor {
  path: string;
  /** The modes that show this entry. Business mode only. */
  modes: WorkspaceMode[];
  /** The permission that opens the entry. The shell also uses it to hide the navigation entry. */
  permission: string;
  /** Text key of the navigation label. */
  navLabelKey: string;
  /** Builds the screen. The shell calls it when the route is active. */
  render: () => ReactNode;
}

/**
 * The route entries of the trade settings for the shell route table.
 *
 * The function answers with an empty list when the member has no `purchasing.view`, so the route
 * and the navigation entry stay out for that member. The finished product list of the screen adds
 * its own permission view when `sales.view` is missing.
 */
export function tradeSettingsRoutes(
  hasPermission: PermissionCheck,
): TradeSettingsRouteDescriptor[] {
  if (!hasPermission(TRADE_SETTINGS_ROUTE_META.purchasePermission)) return [];

  return [
    {
      path: TRADE_SETTINGS_ROUTE_META.path,
      modes: TRADE_SETTINGS_ROUTE_META.modes,
      permission: TRADE_SETTINGS_ROUTE_META.purchasePermission,
      navLabelKey: TRADE_SETTINGS_ROUTE_META.navLabelKey,
      render: () => (
        <TradeSettingsRoute
          canViewPurchase={hasPermission(TRADE_SETTINGS_ROUTE_META.purchasePermission)}
          canSeeCost={hasPermission(TRADE_SETTINGS_ROUTE_META.costPermission)}
          canViewSales={hasPermission(TRADE_SETTINGS_ROUTE_META.salesPermission)}
        />
      ),
    },
  ];
}

/** True when the member opens the trade settings at all. */
export function canOpenTradeSettings(hasPermission: PermissionCheck): boolean {
  return tradeSettingsRoutes(hasPermission).length > 0;
}
