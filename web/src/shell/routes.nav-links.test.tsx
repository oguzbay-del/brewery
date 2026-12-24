import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));

import { ModulesProvider } from '../modules/ModulesProvider';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import type { ShellLabels } from './AppShell';
import { NavigationProfileStub, type NavigationProfile } from './NavigationProfile';
import { RouteContent } from './routes';

const labels = { settings: 'Settings', stock: 'Stock', containers: 'Kegs' } as ShellLabels;

function mockApi(modules: string[]) {
  apiFetch.mockImplementation((path: string) => {
    if (path === '/v1/me/session') return Promise.resolve({ workspaces: [{ id: 'w1' }] });
    if (path.startsWith('/v1/meta')) {
      return Promise.resolve({
        modules: modules.map((id) => ({ id, enabled: true, read_only: false })),
      });
    }
    return new Promise(() => {});
  });
}

function renderAt(hash: string, profile: NavigationProfile) {
  window.location.hash = hash;
  return render(
    <WorkspaceProvider>
      <ModulesProvider>
        <NavigationProfileStub profile={profile}>
          <RouteContent labels={labels} />
        </NavigationProfileStub>
      </ModulesProvider>
    </WorkspaceProvider>,
  );
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  window.location.hash = '';
});

describe('settings list', () => {
  it('links the settings screens of the concept in Business mode', async () => {
    mockApi(['core', 'stock', 'production', 'team']);
    renderAt('#/settings', { mode: 'business', permissions: ['users.manage', 'workspace.manage'] });

    const list = within(await screen.findByRole('list', { name: 'Settings categories' }));
    expect(await list.findByRole('link', { name: 'Users' })).toHaveAttribute(
      'href',
      '#/settings/invite',
    );
    const expected: [string, string][] = [
      ['Equipment and tanks', '#/settings/equipment'],
      ['Security', '#/settings/security'],
      ['Audit log', '#/settings/audit'],
      ['Notifications', '#/settings/notifications'],
      ['Alert rules', '#/settings/alert-rules'],
      ['Devices', '#/settings/devices'],
      ['Connected apps', '#/settings/connected-apps'],
      ['Help and support', '#/help'],
      ['Data', '#/settings/data'],
      ['Delete account', '#/settings/account-deletion'],
    ];
    for (const [name, href] of expected) {
      expect(list.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('hides the Business and team entries in Home mode', async () => {
    mockApi(['core', 'stock']);
    renderAt('#/settings', { mode: 'home', permissions: ['users.manage', 'workspace.manage'] });

    const list = within(await screen.findByRole('list', { name: 'Settings categories' }));
    expect(await list.findByRole('link', { name: 'Equipment and tanks' })).toBeInTheDocument();
    // The team module is off after the module states load.
    await waitFor(() =>
      expect(list.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument(),
    );
    expect(list.queryByRole('link', { name: 'Audit log' })).not.toBeInTheDocument();
  });
});

describe('page links', () => {
  it('links the Stock page to inventory, receiving and lot traceability', async () => {
    mockApi(['core', 'stock']);
    renderAt('#/stock', { mode: 'home', permissions: [] });

    expect(await screen.findByRole('link', { name: 'Lot traceability' })).toHaveAttribute(
      'href',
      '#/stock/trace',
    );
    expect(screen.getByRole('link', { name: 'Stock receiving' })).toHaveAttribute(
      'href',
      '#/stock/receiving',
    );
  });
});
