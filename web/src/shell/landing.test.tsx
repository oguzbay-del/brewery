import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));
// The landing screens and the summary have their own tests.
vi.mock('../screens/home/HomeSummary', () => ({ HomeSummary: () => 'Summary' }));
vi.mock('./ScreenRouteContent', () => ({ ScreenRouteContent: () => null }));
vi.mock('../recipes/RecipesRoute', () => ({ default: () => null }));
vi.mock('../inventory/StockRoute', () => ({ StockRoute: () => null }));

import { ModulesProvider } from '../modules/ModulesProvider';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import type { ShellLabels } from './AppShell';
import { RouteContent } from './routes';

const labels = { home: 'Home', stock: 'Stock' } as ShellLabels;

interface Session {
  landing: string | null;
  permissions: string[];
  mode?: 'home' | 'business';
  modules?: string[];
}

function open(hash: string, { landing, permissions, mode = 'business', modules }: Session) {
  apiFetch.mockImplementation((path: string) => {
    if (path === '/v1/me/session') {
      return Promise.resolve({
        workspaces: [{ id: 'w1', mode, permissions, landing_screen: landing }],
      });
    }
    if (path.startsWith('/v1/meta')) {
      const on = modules ?? ['core', 'stock', 'production', 'team', 'cost_reports'];
      return Promise.resolve({
        modules: on.map((id) => ({ id, enabled: true, read_only: false })),
      });
    }
    return Promise.resolve({ items: [], next_cursor: null });
  });
  window.location.hash = hash;
  render(
    <WorkspaceProvider>
      <ModulesProvider>
        <RouteContent labels={labels} />
      </ModulesProvider>
    </WorkspaceProvider>,
  );
}

beforeEach(() => sessionStorage.clear());

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  window.location.hash = '';
});

/** The preset roles of `authz.rs`, with the permissions that open or close the landing screen. */
const ROLES: [role: string, landing: string, hash: string, permissions: string[]][] = [
  ['admin', 'production_board', '#/production', ['workspace.manage', 'recipe.view']],
  ['brewmaster', 'production_board', '#/production', ['recipe.view', 'batch.plan']],
  ['operator', 'today', '#/today', ['recipe.view', 'batch.record']],
  ['quality', 'quality_queue', '#/approvals', ['quality.record', 'release.approve']],
  ['warehouse', 'stock', '#/stock', ['stock.move', 'warehouse.manage']],
  ['purchasing manager', 'purchasing', '#/purchasing/receiving', ['purchasing.view', 'cost.view']],
  ['sales office', 'sales', '#/sales/orders', ['sales.view', 'sales.manage', 'delivery.perform']],
  ['field sales', 'field_sales', '#/sales/customers', ['sales.view', 'sales.manage']],
  ['driver', 'deliveries', '#/sales/shipments', ['sales.view', 'delivery.perform']],
  ['technical service', 'service', '#/service/calendar', ['service.view', 'service.manage']],
  ['accounting', 'reports', '#/reports', ['reports.export', 'accounting.export']],
  ['viewer', 'recipes', '#/recipes', ['recipe.view', 'reports.export']],
  ['field', 'field', '#/sales/kegs', ['field.view', 'container.status']],
];

describe('the landing screen of a role (#2282)', () => {
  it.each(ROLES)('opens for %s (%s) on %s', async (_role, landing, hash, permissions) => {
    open('', { landing, permissions });
    await waitFor(() => expect(window.location.hash).toBe(hash));
  });

  it.each(['share editor', 'share viewer'])('opens the recipes for a %s in Home mode', async () => {
    open('', { landing: 'recipes', permissions: ['recipe.view'], mode: 'home' });
    await waitFor(() => expect(window.location.hash).toBe('#/recipes'));
  });

  const stays = async (hash: string) => {
    await screen.findByText('Summary');
    // A late redirect would come after the module state.
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/v1/meta'), expect.anything()),
    );
    await act(async () => {});
    expect(window.location.hash).toBe(hash);
  };

  it('keeps Home when the user chose it', async () => {
    open('#/', { landing: 'sales', permissions: ['sales.view'] });
    await stays('#/');
  });

  it.each<[string, Session]>([
    ['the role has no landing screen', { landing: null, permissions: ['recipe.view'] }],
    ['the web does not know the key', { landing: 'other', permissions: ['recipe.view'] }],
    ['a permission is missing', { landing: 'sales', permissions: ['recipe.view'] }],
    [
      'the module is off',
      {
        landing: 'production_board',
        permissions: ['recipe.view'],
        mode: 'home',
        modules: ['core'],
      },
    ],
  ])('stays on Home when %s', async (_reason, session) => {
    open('', session);
    await stays('');
  });
});
