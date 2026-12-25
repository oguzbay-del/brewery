import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

const verifyEmailSignIn = vi.hoisted(() => vi.fn());
vi.mock('../signin/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../signin/api')>()),
  verifyEmailSignIn,
  listIdentities: vi.fn(() => Promise.resolve({ items: [] })),
  listPasskeys: vi.fn(() => Promise.resolve({ items: [] })),
}));

import { ApiError } from '../api/errors';
import { ModulesProvider } from '../modules/ModulesProvider';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import type { ShellLabels } from './AppShell';
import { RouteContent } from './routes';

const labels = { recipes: 'Recipes', home: 'Home' } as ShellLabels;

function renderRoutes() {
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
  verifyEmailSignIn.mockReset();
  window.location.hash = '';
});

describe('RouteContent without a session', () => {
  it('moves a signed-out user to sign-in and keeps the page they opened', async () => {
    apiFetch.mockImplementation((path: string) =>
      path === '/v1/me/session'
        ? Promise.reject(new ApiError(401, null))
        : Promise.resolve({ items: [] }),
    );
    window.location.hash = '#/settings/audit';
    renderRoutes();

    await waitFor(() => expect(window.location.hash).toBe('#/signin'));
    expect(sessionStorage.getItem('gristora.signin_return')).toBe('#/settings/audit');
  });

  it('shows a message instead of a blank page when the session request fails', async () => {
    apiFetch.mockImplementation((path: string) =>
      path === '/v1/me/session'
        ? Promise.reject(new ApiError(500, null))
        : Promise.resolve({ items: [] }),
    );
    window.location.hash = '#/settings/audit';
    renderRoutes();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(window.location.hash).toBe('#/settings/audit');
  });
});

describe('RouteContent without a workspace', () => {
  it('shows the workspace setup on Home', async () => {
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve(path === '/v1/me/session' ? { workspaces: [] } : { items: [] }),
    );
    window.location.hash = '#/';
    renderRoutes();

    expect(await screen.findByRole('heading', { name: 'Set up your workspace' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Home' })).toBeNull();
  });
});

describe('RouteContent /recipes', () => {
  it('shows the recipe list of the workspace', async () => {
    apiFetch.mockImplementation((path: string) => {
      if (path === '/v1/me/session') return Promise.resolve({ workspaces: [{ id: 'w1' }] });
      if (path.startsWith('/v1/workspaces/w1/recipes')) {
        return Promise.resolve({
          items: [{ id: 'r1', name: 'Pale ale', kind: 'all_grain' }],
          next_cursor: null,
        });
      }
      return Promise.resolve({ items: [] });
    });
    window.location.hash = '#/recipes';
    renderRoutes();

    expect(await screen.findByRole('heading', { level: 1, name: 'Recipes' })).toBeTruthy();
    expect(await screen.findByText('Pale ale')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });
});

describe('RouteContent sign-in links', () => {
  it('verifies the token of an e-mailed link and offers to continue', async () => {
    verifyEmailSignIn.mockResolvedValue({ is_new_user: false, account_hint: null });
    window.location.hash = '#/signin/t-1';
    render(<RouteContent labels={labels} />);

    expect(await screen.findByRole('button', { name: 'Continue' })).toBeTruthy();
    expect(verifyEmailSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ token: 't-1', client: 'web' }),
      expect.anything(),
    );
  });

  it('shows the error of a failed Apple or Google sign-in', () => {
    window.location.hash = '#/signin?error=access_denied';
    render(<RouteContent labels={labels} />);

    expect(
      screen.getByText(
        'The sign-in with Apple or Google did not complete. Try again or use email.',
      ),
    ).toBeTruthy();
  });
});
