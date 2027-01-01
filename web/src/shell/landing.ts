import { useModuleAccess } from '../modules/ModulesProvider';
import { useWorkspace } from '../workspace/useWorkspace';
import { entryModuleId } from './navAccess';
import {
  NAV_GROUPS,
  navGateAllows,
  screenHash,
  type AppRoute,
  type NavEntry,
  type ScreenRouteId,
} from './navigation';

/**
 * The screen of each landing key of the server roles (`landing_screen`, `authz.rs`). A key that
 * is not here opens Home. The quality queue is the approval box, and the web shows the own trips
 * of a driver in the trip list.
 */
export const LANDING_SCREENS: Readonly<Record<string, AppRoute | ScreenRouteId>> = {
  production_board: 'E09',
  today: 'E19',
  quality_queue: 'E20',
  stock: '/stock',
  purchasing: 'E76',
  sales: 'E67',
  field_sales: 'E65',
  deliveries: 'E70',
  service: 'E83',
  reports: 'E26',
  recipes: '/recipes',
  field: 'E23C',
};

/** The navigation entry of a landing key. It carries the mode and the permission limits. */
function landingEntry(landing: string | undefined): NavEntry | null {
  const target = landing === undefined ? undefined : LANDING_SCREENS[landing];
  if (target === undefined) return null;
  const entries = NAV_GROUPS.flatMap((group) => group.entries);
  return (
    entries.find((entry) => (entry.kind === 'route' ? entry.route : entry.key) === target) ?? null
  );
}

/**
 * The hash of the landing screen of the role. `loading` while the module state loads; `null` when
 * the role has no landing screen, or when the module, the mode or a permission hides it.
 */
export function useLandingHash(): string | 'loading' | null {
  const workspace = useWorkspace();
  const ready = workspace.status === 'ready' ? workspace : null;
  const entry = landingEntry(ready?.landingScreen);
  const access = useModuleAccess(entry ? entryModuleId(entry) : null);
  if (!ready || !entry || access === 'off') return null;
  const profile = { mode: ready.mode ?? null, permissions: ready.permissions ?? null };
  if (entry.kind === 'screen' && !navGateAllows(entry, profile)) return null;
  if (access === 'loading') return 'loading';
  return entry.kind === 'route' ? `#${entry.route}` : screenHash(entry.key);
}
