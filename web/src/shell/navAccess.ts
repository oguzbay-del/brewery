import { useModuleAccess, type ModuleAccess } from '../modules/ModulesProvider';
import { navGateAllows, ROUTE_MODULES, screenRoute, type NavEntry } from './navigation';
import { useNavigationProfile } from './NavigationProfile';

/** `hidden`: the module, the mode or a permission does not allow the entry. */
export type NavEntryAccess = Exclude<ModuleAccess, 'off'> | 'hidden';

/** The module ids that navigation entries can need. A test keeps this list complete. */
export const NAV_MODULE_IDS = ['core', 'stock', 'production', 'team', 'cost_reports'] as const;

export function entryModuleId(entry: NavEntry): string | null {
  return entry.kind === 'route' ? ROUTE_MODULES[entry.route] : screenRoute(entry.key).moduleId;
}

/**
 * Returns a function that gives the access of a navigation entry. The module state comes
 * from `useModuleAccess` (the same gate as the screens); the mode and the permissions come
 * from the navigation profile.
 */
export function useNavAccess(): (entry: NavEntry) => NavEntryAccess {
  const core = useModuleAccess('core');
  const stock = useModuleAccess('stock');
  const production = useModuleAccess('production');
  const team = useModuleAccess('team');
  const costReports = useModuleAccess('cost_reports');
  const profile = useNavigationProfile();
  const byModule: Record<(typeof NAV_MODULE_IDS)[number], ModuleAccess> = {
    core,
    stock,
    production,
    team,
    cost_reports: costReports,
  };

  return (entry) => {
    const moduleId = entryModuleId(entry);
    // A module the list does not know is treated as off, like a module the API does not list.
    const access: ModuleAccess =
      moduleId === null
        ? 'on'
        : ((byModule as Record<string, ModuleAccess | undefined>)[moduleId] ?? 'off');
    if (access === 'off') return 'hidden';
    if (entry.kind === 'screen' && !navGateAllows(entry, profile)) return 'hidden';
    return access;
  };
}
