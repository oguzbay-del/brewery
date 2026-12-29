import { act, fireEvent, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModuleAccess } from '../modules/ModulesProvider';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const moduleState = vi.hoisted(() => ({ access: {} as Record<string, ModuleAccess> }));
vi.mock('../modules/ModulesProvider', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../modules/ModulesProvider')>()),
  useModuleAccess: (moduleId: string | null) =>
    moduleId === null ? 'on' : (moduleState.access[moduleId] ?? 'off'),
}));

import { AppShell, type ShellLabels } from './AppShell';
import { NavigationProfileStub, type NavigationProfile } from './NavigationProfile';
import { ThemeProvider } from './ThemeProvider';
import { navIcon } from './navIcons';
import { NAV_GROUPS } from './navigation';
import { NAV_GROUPS_STORAGE_KEY } from './useNavGroups';

const labels: ShellLabels = {
  appName: 'Demleme',
  skipToContent: 'Skip to content',
  navigation: 'Primary navigation',
  home: 'Home',
  recipes: 'Recipes',
  batches: 'Batches',
  stock: 'Stock',
  containers: 'Kegs',
  settings: 'Settings',
  readOnly: 'Read only',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  highContrast: 'High contrast',
};

const HOME_MODULES: Record<string, ModuleAccess> = { core: 'on', stock: 'on' };
const BUSINESS_MODULES: Record<string, ModuleAccess> = {
  core: 'on',
  stock: 'on',
  production: 'on',
  team: 'on',
};

function renderShell(profile: NavigationProfile) {
  return render(
    <ThemeProvider>
      <NavigationProfileStub profile={profile}>
        <AppShell labels={labels}>
          <h1>Page</h1>
        </AppShell>
      </NavigationProfileStub>
    </ThemeProvider>,
  );
}

function nav() {
  return within(screen.getByRole('navigation', { name: 'Primary navigation' }));
}

function media(matches: Record<string, boolean>) {
  return (query: string) =>
    ({
      matches: matches[query] ?? false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList;
}

beforeEach(() => {
  window.localStorage.clear();
  // The long production group starts closed; most tests read its links.
  window.localStorage.setItem(NAV_GROUPS_STORAGE_KEY, '{"production":true}');
  window.location.hash = '#/';
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: media({ '(min-width: 740px)': true }),
  });
});

afterEach(() => {
  cleanup();
  moduleState.access = {};
});

describe('sidebar groups', () => {
  it('shows the groups of the concept with their entries in Business mode', () => {
    moduleState.access = BUSINESS_MODULES;
    renderShell({
      mode: 'business',
      permissions: ['recipe.approve', 'reports.export', 'users.manage'],
    });

    for (const group of ['Recipe', 'Brewing', 'Production', 'System']) {
      expect(nav().getByRole('group', { name: group })).toBeInTheDocument();
    }
    const production = within(nav().getByRole('group', { name: 'Production' }));
    for (const name of [
      'Production board',
      'Operator view',
      'Approvals',
      'Kegs',
      'Tank movement',
      'Tank tour sheet',
      'Reports',
    ]) {
      expect(production.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(nav().getByRole('link', { name: 'Today' })).toHaveAttribute('href', '#/today');
    expect(nav().getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '#/calendar');
    expect(nav().getByRole('link', { name: 'Import' })).toHaveAttribute('href', '#/import');
    expect(nav().getByRole('link', { name: 'Notification inbox' })).toHaveAttribute(
      'href',
      '#/notifications',
    );
  });
});

describe('mode, module and permission gates', () => {
  it('hides Business screens and off modules in Home mode', () => {
    moduleState.access = HOME_MODULES;
    renderShell({ mode: 'home', permissions: ['recipe.view'] });

    for (const name of ['Today', 'Production board', 'Approvals', 'Kegs', 'Reports']) {
      expect(nav().queryByRole('link', { name })).not.toBeInTheDocument();
    }
    // A group without a visible entry shows no heading.
    expect(nav().queryByRole('group', { name: 'Production' })).not.toBeInTheDocument();
    for (const name of ['Home', 'Recipes', 'Batches', 'Stock', 'Calendar', 'Tools', 'Settings']) {
      expect(nav().getByRole('link', { name })).toBeInTheDocument();
    }
  });

  it('hides an entry when the user lacks its permission', () => {
    moduleState.access = BUSINESS_MODULES;
    renderShell({ mode: 'business', permissions: ['recipe.view'] });

    expect(nav().queryByRole('link', { name: 'Approvals' })).not.toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Today' })).toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Production board' })).toBeInTheDocument();
  });

  it('hides nothing for an unknown profile, except modules that are off', () => {
    moduleState.access = { core: 'on', stock: 'on' };
    renderShell({ mode: null, permissions: null });

    expect(nav().getByRole('link', { name: 'Today' })).toBeInTheDocument();
    expect(nav().getByRole('link', { name: 'Approvals' })).toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Production board' })).not.toBeInTheDocument();
  });

  it('marks an entry of a read-only module', () => {
    moduleState.access = { ...BUSINESS_MODULES, production: 'read_only' };
    renderShell({ mode: 'business', permissions: [] });

    expect(nav().getByRole('link', { name: /^Production board.*Read only/ })).toBeInTheDocument();
  });
});

describe('current entry', () => {
  it('marks the screen entry and not Home on a screen route', () => {
    moduleState.access = BUSINESS_MODULES;
    window.location.hash = '#/calendar';
    renderShell({ mode: 'business', permissions: [] });

    expect(nav().getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
    expect(nav().getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('marks Settings on a settings screen and follows the hash', () => {
    moduleState.access = BUSINESS_MODULES;
    window.location.hash = '#/settings/equipment';
    renderShell({ mode: 'business', permissions: [] });
    expect(nav().getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');

    act(() => {
      window.location.hash = '#/tools';
      window.dispatchEvent(new Event('hashchange'));
    });
    expect(nav().getByRole('link', { name: 'Tools' })).toHaveAttribute('aria-current', 'page');
    expect(nav().getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current');
  });
});

describe('collapsible groups', () => {
  const business: NavigationProfile = { mode: 'business', permissions: null };
  const toggle = () => nav().getByRole('button', { name: 'Production' });

  beforeEach(() => {
    moduleState.access = BUSINESS_MODULES;
    window.localStorage.removeItem(NAV_GROUPS_STORAGE_KEY);
  });

  it('keeps the production group closed until the user opens it, and remembers the choice', () => {
    const first = renderShell(business);
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(nav().queryByRole('link', { name: 'Production board' })).toBeNull();
    expect(nav().getByRole('link', { name: 'Recipes' })).toBeInTheDocument();

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(nav().getByRole('link', { name: 'Production board' })).toBeInTheDocument();

    first.unmount();
    renderShell(business);
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens the group of the current screen and shows it in the header', () => {
    window.location.hash = '#/production';
    const { container } = renderShell(business);

    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(container.querySelector('.app-shell__breadcrumb')).toHaveTextContent(
      'Production › Production board',
    );
  });

  it('has an icon for each sidebar entry', () => {
    const missing = NAV_GROUPS.flatMap((group) => group.entries).filter((entry) => !navIcon(entry));
    expect(missing).toEqual([]);
  });
});
