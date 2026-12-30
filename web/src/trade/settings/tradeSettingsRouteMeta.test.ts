import { describe, expect, it } from 'vitest';
import { TRADE_SETTINGS_ROUTE_META, tradeSettingsRouteVisible } from './tradeSettingsRouteMeta';

describe('trade settings route meta', () => {
  it('the route path of the screen is the trade settings path', () => {
    expect(TRADE_SETTINGS_ROUTE_META.path).toBe('/trade/settings');
  });

  it('the route shows only in Business mode', () => {
    expect(TRADE_SETTINGS_ROUTE_META.modes).toEqual(['business']);
    expect(tradeSettingsRouteVisible('business')).toBe(true);
    expect(tradeSettingsRouteVisible('home')).toBe(false);
    expect(tradeSettingsRouteVisible('production')).toBe(false);
  });

  it('the route names the permissions of the three lists', () => {
    expect(TRADE_SETTINGS_ROUTE_META.purchasePermission).toBe('purchasing.view');
    expect(TRADE_SETTINGS_ROUTE_META.costPermission).toBe('cost.view');
    expect(TRADE_SETTINGS_ROUTE_META.salesPermission).toBe('sales.view');
  });

  it('the route names the text key of the navigation label', () => {
    expect(TRADE_SETTINGS_ROUTE_META.navLabelKey).toBe('ui.trade.settings.title');
  });
});
