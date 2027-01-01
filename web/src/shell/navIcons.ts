import type { IconName } from '../kit/Icon/Icon';
import type { AppRoute, NavEntry, ScreenRouteId } from './navigation';

/** The sidebar icon of each entry (ADR-0021 table). */
const ROUTE_ICONS: Record<AppRoute, IconName> = {
  '/': 'home',
  '/recipes': 'recipe',
  '/batches': 'batch',
  '/stock': 'stock',
  '/containers': 'container',
  '/settings': 'settings',
};

const SCREEN_ICONS: Partial<Record<ScreenRouteId, IconName>> = {
  E09: 'production',
  E09P: 'tank-plan',
  E14: 'import',
  E16: 'tools',
  E19: 'today',
  E20: 'approvals',
  E22: 'cleaning',
  E25: 'yeast',
  E26: 'reports',
  E26C: 'costs',
  E26S: 'reports',
  E26A: 'import',
  E23C: 'container',
  E27: 'fermentation-profile',
  E32: 'calendar',
  E36: 'search',
  E39: 'tank-moves',
  E45: 'tank-tour',
  E52: 'ingredient',
  E53: 'water',
  E54: 'calibration',
  E55: 'operator',
  E56: 'layout',
  E61: 'inbox',
  E65: 'users',
  E67: 'subscription',
  E68: 'stock',
  E70: 'tank-moves',
  E73: 'users',
  E74: 'inbox',
  E75: 'subscription',
  E76: 'confirm',
  E77: 'container',
  E79: 'calendar',
  E83: 'tools',
  E85: 'inbox',
  E88: 'confirm',
};

export function navIcon(entry: NavEntry): IconName | undefined {
  return entry.kind === 'route' ? ROUTE_ICONS[entry.route] : SCREEN_ICONS[entry.key];
}
