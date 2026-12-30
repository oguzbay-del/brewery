import type { PermissionCheck } from './tradeSettingsRoutes';
import type { TradeSettingsRouteProps } from './TradeSettingsRoute';
import { TRADE_SETTINGS_ROUTE_META } from './tradeSettingsRouteMeta';

export type { PermissionCheck, TradeSettingsRouteProps };

/**
 * The permissions that the trade settings route reads. The shell reads this list to build the
 * navigation entry and to hide the route outside Business mode.
 */
export const TRADE_SETTINGS_ROUTE_PERMISSIONS: readonly string[] = [
  TRADE_SETTINGS_ROUTE_META.purchasePermission,
  TRADE_SETTINGS_ROUTE_META.costPermission,
  TRADE_SETTINGS_ROUTE_META.salesPermission,
];

/**
 * The permissions of one member, in the order of the screen props. The shell maps its permission
 * check onto this list and passes the three values to the route.
 */
export function tradeSettingsRoutePermissions(
  hasPermission: PermissionCheck,
): TradeSettingsRouteProps {
  return {
    canViewPurchase: hasPermission(TRADE_SETTINGS_ROUTE_META.purchasePermission),
    canSeeCost: hasPermission(TRADE_SETTINGS_ROUTE_META.costPermission),
    canViewSales: hasPermission(TRADE_SETTINGS_ROUTE_META.salesPermission),
  };
}
