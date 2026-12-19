import { useSyncExternalStore } from 'react';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import type { ShellLabels } from './AppShell';
import { ModulesList } from '../settings/ModulesList';
import SignInScreen from '../signin/SignInScreen';
import InviteAcceptanceScreen from '../invites/InviteAcceptanceScreen';
import { E48Route } from '../screens/e48';
import { e48Text } from '../screens/e48/text';

import { ContainersScreen } from '../containers/ContainersScreen';
import BatchRoute from '../batches/BatchRoute';
import { StockRoute } from '../inventory/StockRoute';
import { ModuleGate, ModuleNotice } from '../modules/ModuleGate';
import { useModuleAccess } from '../modules/ModulesProvider';
import { useWorkspace } from '../workspace/useWorkspace';
import { matchWp01Route, Wp01RouteContent } from '../screen-delivery/wp01/routes';
import { ROUTE_MODULES, ROUTES, type AppRoute } from './navigation';
import { ScreenRouteContent } from './ScreenRouteContent';
import { matchSignInHash, SIGNIN_HASH } from './signInLink';
import RecipesRoute from '../recipes/RecipesRoute';
import { SignedOutRedirect } from '../workspace/WorkspaceGate';
import { matchScreenRoute } from './screenRoutes';

export { ROUTES, type AppRoute };

export function readHashRoute(hash: string): AppRoute {
  const candidate = hash.startsWith('#') ? hash.slice(1) : hash;
  const route = candidate || '/';
  return ROUTES.includes(route as AppRoute) ? (route as AppRoute) : '/';
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getSnapshot(): AppRoute {
  return readHashRoute(window.location.hash);
}

export function useHashRoute(): AppRoute {
  return useSyncExternalStore(subscribe, getSnapshot, () => '/');
}

function getHashSnapshot(): string {
  return window.location.hash;
}

export function useHashLocation(): string {
  return useSyncExternalStore(subscribe, getHashSnapshot, () => '');
}

// Batches and Recipes draw their own heading when the list shows. Without the list
// (module off, no workspace) the route shows a plain heading.
function OwnScreenHeading({ title, route }: { title: string; route: '/batches' | '/recipes' }) {
  const workspace = useWorkspace();
  const access = useModuleAccess(ROUTE_MODULES[route]);
  if (workspace.status === 'ready' && access !== 'loading' && access !== 'off') return null;
  return <h1>{title}</h1>;
}

// E07 (K9): the shopping list shows on Home. Hide it when the stock module is off.
function HomeShoppingList() {
  const access = useModuleAccess('stock');
  if (access === 'off') return null;
  return (
    <ModuleGate moduleId="stock">
      <StockRoute />
    </ModuleGate>
  );
}

export { SIGNIN_HASH };
// Account deletion (E48) is reached from Settings. Like sign-in, it is not a module
// and not in ROUTES; it renders outside ModuleGate.
export const ACCOUNT_DELETION_HASH = '#/settings/account-deletion';
// Invitation acceptance (E64) is reached from an e-mail link before the user has a
// workspace, so it renders outside ModuleGate, like sign-in.
export function matchInviteHash(hash: string): string | null {
  const token = /^#\/invite\/([^/?#]+)$/.exec(hash)?.[1];
  if (!token) return null;
  try {
    return decodeURIComponent(token);
  } catch {
    return null;
  }
}

export function RouteContent({ labels }: { labels: ShellLabels }) {
  const hash = useHashLocation();
  // Sign-in needs no workspace and no module, so it renders outside ModuleGate.
  // It is not in ROUTES because it is not a navigation entry.
  const signIn = matchSignInHash(hash);
  if (signIn) {
    return <SignInScreen key={hash} token={signIn.token} providerError={signIn.error} />;
  }
  if (hash === ACCOUNT_DELETION_HASH) return <E48Route />;
  const inviteToken = matchInviteHash(hash);
  if (inviteToken !== null) return <InviteAcceptanceScreen token={inviteToken} />;
  const wp01Match = matchWp01Route(hash);
  const screenMatch = wp01Match ? null : matchScreenRoute(hash);
  const route = readHashRoute(hash);
  // These screens draw their own heading.
  const ownHeading = route === '/batches' || route === '/recipes';
  const title: Record<AppRoute, string> = {
    '/': labels.home,
    '/recipes': labels.recipes,
    '/batches': labels.batches,
    '/stock': labels.stock,
    '/containers': labels.containers,
    '/settings': labels.settings,
  };

  return (
    <section
      aria-labelledby={!wp01Match && !screenMatch && !ownHeading ? 'app-route-heading' : undefined}
      // The recipe list is a named region itself; a second "Recipes" region would repeat it.
      aria-label={!wp01Match && !screenMatch && route === '/batches' ? title[route] : undefined}
    >
      <SignedOutRedirect />
      {wp01Match || screenMatch ? null : route === '/batches' || route === '/recipes' ? (
        <OwnScreenHeading title={title[route]} route={route} />
      ) : (
        <PageHeader title={title[route]} headingId="app-route-heading" />
      )}
      <ModuleNotice />
      {wp01Match ? (
        <ModuleGate moduleId={wp01Match.moduleId}>
          <Wp01RouteContent match={wp01Match} />
        </ModuleGate>
      ) : screenMatch ? (
        <ModuleGate moduleId={screenMatch.route.moduleId}>
          <ScreenRouteContent match={screenMatch} />
        </ModuleGate>
      ) : (
        <>
          <ModuleGate moduleId={ROUTE_MODULES[route]}>
            {route === '/' && <HomeShoppingList />}
            {route === '/recipes' && <RecipesRoute />}
            {route === '/batches' && <BatchRoute />}
            {route === '/stock' && <StockRoute />}
            {route === '/containers' && <ContainersScreen />}
            {route === '/settings' && (
              <>
                <ModulesList />
                <p>
                  <a href={ACCOUNT_DELETION_HASH}>{e48Text().sectionTitle}</a>
                </p>
              </>
            )}
          </ModuleGate>
        </>
      )}
    </section>
  );
}
