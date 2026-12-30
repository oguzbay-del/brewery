import { describe, expect, it } from 'vitest';
import {
  TRADE_SETTINGS_ROUTE_PERMISSIONS,
  tradeSettingsRoutePermissions,
  type PermissionCheck,
} from './TradeSettingsRouteEntry';
import { TRADE_SETTINGS_ROUTE_META } from './tradeSettingsRouteMeta';

function withPermissions(granted: string[]): PermissionCheck {
  return (permission: string) => granted.includes(permission);
}

describe('trade settings route entry', () => {
  it('the permission list carries the three permissions of the screen', () => {
    expect(TRADE_SETTINGS_ROUTE_PERMISSIONS).toEqual([
      'purchasing.view',
      'cost.view',
      'sales.view',
    ]);
  });

  it('the permission list holds no permission twice', () => {
    expect(new Set(TRADE_SETTINGS_ROUTE_PERMISSIONS).size).toBe(
      TRADE_SETTINGS_ROUTE_PERMISSIONS.length,
    );
  });

  it('the permission list matches the permissions of the route meta', () => {
    expect(TRADE_SETTINGS_ROUTE_PERMISSIONS).toContain(
      TRADE_SETTINGS_ROUTE_META.purchasePermission,
    );
    expect(TRADE_SETTINGS_ROUTE_PERMISSIONS).toContain(TRADE_SETTINGS_ROUTE_META.costPermission);
    expect(TRADE_SETTINGS_ROUTE_PERMISSIONS).toContain(TRADE_SETTINGS_ROUTE_META.salesPermission);
  });

  it('the route permissions read the three flags of the member', () => {
    const props = tradeSettingsRoutePermissions(withPermissions(['cost.view']));

    expect(props).toEqual({
      canViewPurchase: false,
      canSeeCost: true,
      canViewSales: false,
    });
  });

  it('the route permissions open all three lists for a member with all permissions', () => {
    const props = tradeSettingsRoutePermissions(
      withPermissions([...TRADE_SETTINGS_ROUTE_PERMISSIONS]),
    );

    expect(props.canViewPurchase).toBe(true);
    expect(props.canSeeCost).toBe(true);
    expect(props.canViewSales).toBe(true);
  });
});
