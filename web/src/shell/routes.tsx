import { lazy, Suspense, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { StateView } from '../kit/StateView/StateView';
import { useText, useTranslate } from '../i18n/useText';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import type { ShellLabels } from './AppShell';
import { ModulesList } from '../settings/ModulesList';
import { e48Text } from '../screens/e48/text';

import { AgentInbox } from '../agent/AgentInbox';
import { matchConsentHash } from '../consent/link';
import { StockRoute } from '../inventory/StockRoute';
import { ModuleGate, ModuleNotice } from '../modules/ModuleGate';
import { DisplaySettings } from '../settings/DisplaySettings';
import { HomeSummary } from '../screens/home/HomeSummary';
import { useModuleAccess } from '../modules/ModulesProvider';
import { useWorkspace } from '../workspace/useWorkspace';
import { matchWp01Route, Wp01RouteContent } from '../screen-delivery/wp01/routes';
import {
  PAGE_LINKS,
  ROUTE_MODULES,
  ROUTES,
  SETTINGS_ENTRIES,
  screenHash,
  type AppRoute,
  type NavEntry,
} from './navigation';
import { useLandingHash } from './landing';
import { DATA_HASH } from './screenLinks';
import { ScreenRouteContent } from './ScreenRouteContent';
import { matchSignInHash, SIGNIN_HASH } from './signInLink';
import { SignedOutRedirect, WorkspaceStatus } from '../workspace/WorkspaceGate';
import { matchScreenRoute } from './screenRoutes';
import { useNavAccess } from './navAccess';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';

// Route screens are separate chunks; the browser loads each one when its route opens.
const SignInScreen = lazy(() => import('../signin/SignInScreen'));
const InviteAcceptanceScreen = lazy(() => import('../invites/InviteAcceptanceScreen'));
const ConsentScreen = lazy(() => import('../consent/ConsentScreen'));
const DataRoute = lazy(() =>
  import('../settings/DataRoute').then((m) => ({ default: m.DataRoute })),
);
const UnitSettings = lazy(() =>
  import('../settings/UnitSettings').then((m) => ({ default: m.UnitSettings })),
);
const CalculationSettings = lazy(() =>
  import('../settings/CalculationSettings').then((m) => ({ default: m.CalculationSettings })),
);
const E48Route = lazy(() => import('../screens/e48').then((m) => ({ default: m.E48Route })));
const BatchRoute = lazy(() => import('../batches/BatchRoute'));
const RecipesRoute = lazy(() => import('../recipes/RecipesRoute'));
const ContainersScreen = lazy(() =>
  import('../containers/ContainersScreen').then((m) => ({ default: m.ContainersScreen })),
);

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
  return <Heading level={1}>{title}</Heading>;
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

export { DATA_HASH, SIGNIN_HASH };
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
  return <RouteSwitch labels={labels} />;
}

/**
 * Shows a loading state while the chunk of a lazy screen loads. A screen that draws the
 * page heading itself passes `heading`, so the page keeps a heading while it loads.
 */
function Lazy({ children, heading }: { children: ReactNode; heading?: string }) {
  const loading = useText('ui.shell.loading');
  return (
    <Suspense
      fallback={
        <>
          {heading && <Heading level={1}>{heading}</Heading>}
          <StateView kind="loading" title={loading} />
        </>
      }
    >
      {children}
    </Suspense>
  );
}

/** The visible links of a list of screen entries. Hidden entries (module, mode, permission) drop out. */
function useEntryLinks(
  entries: readonly NavEntry[],
): { key: string; href: string; label: string }[] {
  const navAccess = useNavAccess();
  const translate = useTranslate();
  return entries.flatMap((entry) =>
    entry.kind === 'screen' && navAccess(entry) !== 'hidden'
      ? [{ key: entry.key, href: screenHash(entry.key), label: translate(entry.label) }]
      : [],
  );
}

/** Links from a navigation page to the screens under it (`PAGE_LINKS`). */
function RouteActions({ route }: { route: AppRoute }) {
  const links = useEntryLinks(PAGE_LINKS[route] ?? []);
  return (
    <>
      {links.map((link) => (
        <TextLink key={link.key} href={link.href}>
          {link.label}
        </TextLink>
      ))}
    </>
  );
}

/** The settings list of the concept (`SETTINGS_ENTRIES`), Data and account deletion. */
function SettingsList() {
  const links = useEntryLinks(SETTINGS_ENTRIES);
  const label = useText('ui.nav.settings_list');
  const data = useText('ui.data.title');
  return (
    <List className="app-shell__settings-list" aria-label={label}>
      {links.map((link) => (
        <ListItem key={link.key}>
          <TextLink href={link.href}>{link.label}</TextLink>
        </ListItem>
      ))}
      <ListItem>
        <TextLink href={DATA_HASH}>{data}</TextLink>
      </ListItem>
      <ListItem>
        <TextLink href={ACCOUNT_DELETION_HASH}>{e48Text().sectionTitle}</TextLink>
      </ListItem>
    </List>
  );
}

/** The page heading of a navigation page. */
function RouteHeader({ title, route }: { title: string; route: AppRoute }) {
  const access = useModuleAccess(ROUTE_MODULES[route]);
  // Links to the screens under a page show only when the module of the page is usable.
  const showActions =
    PAGE_LINKS[route] !== undefined && (access === 'on' || access === 'read_only');
  return (
    <PageHeader
      title={title}
      headingId="app-route-heading"
      actions={showActions ? <RouteActions route={route} /> : null}
    />
  );
}

/**
 * Home. A user without a workspace gets the workspace setup (E10) here, because each new user
 * starts on this route. The setup draws its own heading. An address without a route (the app was
 * opened, or a sign-in ended) opens the landing screen of the role; `#/` always shows Home.
 */
function HomeRoute({ title }: { title: string }) {
  const workspace = useWorkspace();
  const opened = useHashLocation() === '';
  const landing = useLandingHash();
  const target = opened && landing !== 'loading' ? landing : null;
  const loading = useText('ui.shell.loading');
  useEffect(() => {
    // `replace`: Back must not return to the address that redirects.
    if (target) window.location.replace(target);
  }, [target]);
  if (workspace.status === 'empty') return <WorkspaceStatus />;
  if (opened && landing) {
    return (
      <section className="app-shell__home" aria-labelledby="app-route-heading">
        <Heading level={1} id="app-route-heading">
          {title}
        </Heading>
        <StateView kind="loading" title={loading} />
      </section>
    );
  }
  return (
    <section className="app-shell__home" aria-labelledby="app-route-heading">
      <SignedOutRedirect />
      <RouteHeader title={title} route="/" />
      <ModuleNotice />
      <ModuleGate moduleId={ROUTE_MODULES['/']}>
        <HomeSummary />
        <AgentInbox />
        <HomeShoppingList />
      </ModuleGate>
    </section>
  );
}

function RouteSwitch({ labels }: { labels: ShellLabels }) {
  const hash = useHashLocation();
  // Sign-in needs no workspace and no module, so it renders outside ModuleGate.
  // It is not in ROUTES because it is not a navigation entry.
  const signIn = matchSignInHash(hash);
  if (signIn) {
    return (
      <Lazy>
        <SignInScreen key={hash} token={signIn.token} providerError={signIn.error} />
      </Lazy>
    );
  }
  if (hash === ACCOUNT_DELETION_HASH) {
    return (
      <Lazy>
        <E48Route />
      </Lazy>
    );
  }
  if (hash === DATA_HASH) {
    return (
      <Lazy>
        <DataRoute />
      </Lazy>
    );
  }
  // The consent page of an AI agent is not a module; it asks for the workspace itself.
  const consentRequest = matchConsentHash(hash);
  if (consentRequest !== null) {
    return (
      <Lazy>
        <ConsentScreen key={consentRequest} request={consentRequest} />
      </Lazy>
    );
  }
  const inviteToken = matchInviteHash(hash);
  if (inviteToken !== null) {
    return (
      <Lazy>
        <InviteAcceptanceScreen token={inviteToken} />
      </Lazy>
    );
  }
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

  if (!wp01Match && !screenMatch && route === '/') return <HomeRoute title={title[route]} />;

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
        <RouteHeader title={title[route]} route={route} />
      )}
      <ModuleNotice />
      {wp01Match ? (
        <ModuleGate moduleId={wp01Match.moduleId}>
          <Lazy>
            <Wp01RouteContent match={wp01Match} />
          </Lazy>
        </ModuleGate>
      ) : screenMatch ? (
        <ModuleGate moduleId={screenMatch.route.moduleId}>
          <Lazy>
            <ScreenRouteContent match={screenMatch} />
          </Lazy>
        </ModuleGate>
      ) : (
        <>
          <ModuleGate moduleId={ROUTE_MODULES[route]}>
            {route === '/recipes' && (
              <Lazy heading={title[route]}>
                <RecipesRoute />
              </Lazy>
            )}
            {route === '/batches' && (
              <Lazy heading={title[route]}>
                <BatchRoute />
              </Lazy>
            )}
            {route === '/stock' && <StockRoute />}
            {route === '/containers' && (
              <Lazy>
                <ContainersScreen />
              </Lazy>
            )}
            {route === '/settings' && (
              <>
                <ModulesList />
                <Lazy>
                  <UnitSettings />
                  <CalculationSettings />
                </Lazy>
                <DisplaySettings />
                <SettingsList />
              </>
            )}
          </ModuleGate>
        </>
      )}
    </section>
  );
}
