import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
import { RouteContent } from './routes';

const labels = {
  home: 'Home',
  recipes: 'Recipes',
  batches: 'Batches',
  stock: 'Stock',
  containers: 'Kegs',
  settings: 'Settings',
} as ShellLabels;

const BJCP_ID = '11111111-1111-4111-8111-111111111111';
const BA_ID = '22222222-2222-4222-8222-222222222222';

type Handler = (path: string, init?: { method?: string; body?: unknown }) => unknown;

/** Answers the session and module requests; `extra` answers the screen's own requests. */
function mockApi(extra: Handler = () => undefined) {
  apiFetch.mockImplementation((path: string, init?: { method?: string; body?: unknown }) => {
    const answer = extra(path, init);
    if (answer !== undefined) return Promise.resolve(answer);
    if (path === '/v1/me/session') return Promise.resolve({ workspaces: [{ id: 'w1' }] });
    if (path === '/v1/workspaces/w1/production/board') {
      return Promise.resolve({ columns: [], unassigned_vessels: [] });
    }
    if (path.startsWith('/v1/meta')) {
      return Promise.resolve({
        modules: ['core', 'stock', 'production'].map((id) => ({
          id,
          enabled: true,
          read_only: false,
        })),
      });
    }
    return Promise.resolve({ items: [], next_cursor: null });
  });
}

function renderAt(hash: string) {
  window.location.hash = hash;
  return render(
    <WorkspaceProvider>
      <ModulesProvider>
        <RouteContent labels={labels} />
      </ModulesProvider>
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  window.location.hash = '';
});

describe('newly routed screens', () => {
  it.each([
    ['#/recipes/new', 'New recipe'],
    ['#/recipes/new/alternative', 'New alternative drink'],
    ['#/batches/b1/fermentation', 'Fermentation readings'],
    ['#/stock/receiving', 'Stock receiving'],
    ['#/settings/connected-apps', 'Connected apps'],
    ['#/search', 'Search'],
  ])('shows the screen of %s', async (hash, heading) => {
    mockApi();
    renderAt(hash);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
  });

  it('shows the production board after the aggregate response loads', async () => {
    mockApi();
    renderAt('#/production');
    expect(await screen.findByRole('heading', { level: 1, name: 'Production board' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'No batches.' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'No vessels.' })).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/w1/production/board',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('shows the inventory read view', async () => {
    mockApi((path) =>
      path === '/v1/workspaces/w1/stock/totals' ? { items: [], warnings: [] } : undefined,
    );
    renderAt('#/stock/inventory');
    expect(await screen.findByRole('heading', { level: 2, name: 'Lots' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Ingredients' })).toBeTruthy();
    expect(await screen.findByRole('heading', { level: 2, name: 'Inventory' })).toBeTruthy();
  });

  it('starts a batch from a recipe', async () => {
    mockApi();
    renderAt('#/recipes/r1/start-batch');
    expect(await screen.findByRole('heading', { level: 2, name: 'Start batch' })).toBeTruthy();
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('/v1/workspaces/w1/recipes/r1/versions'),
        expect.anything(),
      ),
    );
  });

  it('finds the BJCP and BA guides for the style guide comparison', async () => {
    mockApi((path) => {
      if (path.startsWith('/v1/workspaces/w1/style-guides?')) {
        return {
          items: [
            { id: BA_ID, name: 'Brewers Association', year: 2024 },
            { id: BJCP_ID, name: 'BJCP', year: 2021 },
          ],
          next_cursor: null,
        };
      }
      return undefined;
    });
    renderAt('#/style-guides/compare');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Style guide comparison' }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining(`/style-guides/${BA_ID}/styles`),
        expect.anything(),
      ),
    );
    expect(apiFetch).toHaveBeenCalledWith(
      expect.stringContaining(`/style-guides/${BJCP_ID}/styles`),
      expect.anything(),
    );
  });

  it('shows an empty state when the workspace has no BJCP or BA guide', async () => {
    mockApi();
    renderAt('#/style-guides/compare');
    expect(await screen.findByText('No style guides')).toBeTruthy();
  });

  it('collects ingredient options for stock receiving from every page', async () => {
    mockApi((path) => {
      if (path.startsWith('/v1/workspaces/w1/ingredients')) {
        return path.includes('cursor=c2')
          ? { items: [{ id: 'i2', name: 'Cascade' }], next_cursor: null }
          : { items: [{ id: 'i1', name: 'Pilsner malt' }], next_cursor: 'c2' };
      }
      return undefined;
    });
    renderAt('#/stock/receiving');
    expect(await screen.findByRole('option', { name: 'Cascade' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Pilsner malt' })).toBeTruthy();
  });
});

describe('links to the newly routed screens', () => {
  it('links the recipe list to the wizard, the alternative drink form, search and style guides', async () => {
    mockApi();
    renderAt('#/recipes');
    expect(await screen.findByRole('link', { name: 'New recipe' })).toHaveAttribute(
      'href',
      '#/recipes/new',
    );
    expect(screen.getByRole('link', { name: 'New alternative drink' })).toHaveAttribute(
      'href',
      '#/recipes/new/alternative',
    );
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '#/search');
    expect(screen.getByRole('link', { name: 'Style guide comparison' })).toHaveAttribute(
      'href',
      '#/style-guides/compare',
    );
  });

  it('links one recipe to the start batch form', async () => {
    mockApi((path) => {
      if (path === '/v1/workspaces/w1/recipes/r1') {
        return { id: 'r1', name: 'Pale ale', kind: 'all_grain' };
      }
      return undefined;
    });
    renderAt('#/recipes/r1');
    expect(await screen.findByRole('link', { name: 'Start batch' })).toHaveAttribute(
      'href',
      '#/recipes/r1/start-batch',
    );
  });

  it('links Settings to connected apps', async () => {
    mockApi();
    renderAt('#/settings');
    expect(await screen.findByRole('link', { name: 'Connected apps' })).toHaveAttribute(
      'href',
      '#/settings/connected-apps',
    );
    expect(screen.getByRole('link', { name: 'Help and support' })).toHaveAttribute(
      'href',
      '#/help',
    );
  });

  it('links Stock to the inventory and to stock receiving', async () => {
    mockApi();
    renderAt('#/stock');
    expect(await screen.findByRole('link', { name: 'Inventory' })).toHaveAttribute(
      'href',
      '#/stock/inventory',
    );
    expect(screen.getByRole('link', { name: 'Stock receiving' })).toHaveAttribute(
      'href',
      '#/stock/receiving',
    );
  });

  it('hides the Stock links when the stock module is off', async () => {
    mockApi((path) =>
      path.startsWith('/v1/meta')
        ? { modules: [{ id: 'core', enabled: true, read_only: false }] }
        : undefined,
    );
    renderAt('#/stock');
    expect(await screen.findByRole('heading', { name: /module is off/i })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Stock receiving' })).toBeNull();
  });

  it('links Kegs to the production board', async () => {
    mockApi();
    renderAt('#/containers');
    expect(await screen.findByRole('link', { name: 'Production board' })).toHaveAttribute(
      'href',
      '#/production',
    );
    expect(screen.getByRole('link', { name: 'Tank and lot labels' })).toHaveAttribute(
      'href',
      '#/labels',
    );
  });
});

describe('navigation after an action', () => {
  it('opens the new recipe after the alternative drink form creates it', async () => {
    const created = vi.fn();
    mockApi((path, init) => {
      if (path === '/v1/workspaces/w1/recipes' && init?.method === 'POST') {
        created(init.body);
        return { id: 'r9', name: 'Mead' };
      }
      return undefined;
    });
    renderAt('#/recipes/new/alternative');
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Mead' } });
    fireEvent.change(screen.getByLabelText('Batch volume (L)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Efficiency (%)'), { target: { value: '75' } });
    fireEvent.change(screen.getByLabelText('Target original gravity'), {
      target: { value: '1.055' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create recipe' }));
    await waitFor(() => expect(window.location.hash).toBe('#/recipes/r9'));
    expect(created).toHaveBeenCalled();
  });
});

describe('operator view (E55)', () => {
  it('opens the batch list from a batch of the board', async () => {
    mockApi((path) =>
      path === '/v1/workspaces/w1/batches'
        ? {
            items: [{ id: 'b1', code: 'B-1', name: 'Porter', stage: 'fermenting' }],
            next_cursor: null,
          }
        : undefined,
    );
    renderAt('#/operator');
    fireEvent.click(await screen.findByRole('button', { name: 'Open batch' }));
    expect(window.location.hash).toBe('#/batches');
  });
});

describe('notification inbox (E61)', () => {
  it('opens the batch list from a notification of a batch', async () => {
    mockApi((path) =>
      path.startsWith('/v1/workspaces/w1/notifications')
        ? {
            items: [
              {
                id: 'n1',
                batch_id: 'b1',
                status: 'open',
                priority: 1,
                text_key: 'ui.notifications.preferences_title',
                params: {},
                created_at: '2026-12-01T08:00:00Z',
              },
            ],
            next_cursor: null,
          }
        : undefined,
    );
    renderAt('#/notifications');
    fireEvent.click(await screen.findByRole('button', { name: 'Open batch' }));
    expect(window.location.hash).toBe('#/batches');
  });
});
