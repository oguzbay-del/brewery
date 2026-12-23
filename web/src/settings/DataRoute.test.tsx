import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

import { ApiError } from '../api/errors';
import { ModulesProvider } from '../modules/ModulesProvider';
import type { ShellLabels } from '../shell/AppShell';
import { currentNavTarget } from '../shell/navCurrent';
import { DATA_HASH, RouteContent } from '../shell/routes';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';

const ROOT = '/v1/workspaces/w1/trash';

const item = (id: string, name: string, kind = 'recipe') => ({
  id,
  name,
  kind,
  deleted_at: '2026-12-01T12:00:00Z',
  restorable_until: '2026-12-31T12:00:00Z',
});

function problem(status: number, code?: string): ApiError {
  return new ApiError(status, {
    code: status === 409 ? 'conflict' : 'internal',
    errors: code ? [{ field: '/id', code }] : [],
  } as never);
}

/** Answers the session and module requests; `trash` answers the trash requests. */
function renderAt(
  trash: (path: string, init?: { method?: string }) => Promise<unknown>,
  hash = DATA_HASH,
) {
  apiFetch.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === '/v1/me/session') return Promise.resolve({ workspaces: [{ id: 'w1' }] });
    if (path.startsWith('/v1/meta')) return Promise.resolve({ modules: [] });
    return trash(path, init);
  });
  window.location.hash = hash;
  return render(
    <WorkspaceProvider>
      <ModulesProvider>
        <RouteContent labels={{ settings: 'Settings' } as ShellLabels} />
      </ModulesProvider>
    </WorkspaceProvider>,
  );
}

const page = (items: unknown[], next_cursor: string | null = null) =>
  Promise.resolve({ items, next_cursor });

const restoreButton = (name: string) => screen.findByRole('button', { name: `Restore: ${name}` });

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  sessionStorage.clear();
  window.location.hash = '';
});

describe('Settings > Data, recently deleted', () => {
  it('opens from the settings list and keeps Settings current', async () => {
    renderAt(() => page([]), '#/settings');
    const link = await screen.findByRole('link', { name: 'Data' });
    expect(link).toHaveAttribute('href', DATA_HASH);
    expect(currentNavTarget(DATA_HASH)).toEqual({ kind: 'route', route: '/settings' });
  });

  it('shows the loading state', async () => {
    renderAt(() => new Promise(() => undefined));
    expect(await screen.findByText('Loading deleted records…')).toBeInTheDocument();
  });

  it('shows the kind, the name and both dates of each record', async () => {
    renderAt(() => page([item('r1', 'House IPA'), item('b1', 'Batch 7', 'batch')]));
    const rows = within(await screen.findByRole('list', { name: 'Recently deleted' })).getAllByRole(
      'listitem',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Recipe');
    expect(rows[0]).toHaveTextContent('House IPA');
    expect(rows[0]).toHaveTextContent('Deleted' + 'Dec 1, 2026');
    expect(rows[0]).toHaveTextContent('Last day to restore' + 'Dec 31, 2026');
    expect(rows[1]).toHaveTextContent('Batch');
  });

  it('shows the empty state', async () => {
    renderAt(() => page([]));
    expect(await screen.findByText('There are no recently deleted records.')).toBeInTheDocument();
  });

  it('shows an error and loads again on retry', async () => {
    let calls = 0;
    renderAt(() => (++calls === 1 ? Promise.reject(problem(500)) : page([item('r1', 'Stout')])));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await restoreButton('Stout (Recipe)')).toBeInTheDocument();
  });

  it.each([
    [403, 'You don’t have permission to view deleted records.'],
    [404, 'The workspace was not found.'],
  ])('shows the state of a %s answer without retry', async (status, text) => {
    renderAt(() => Promise.reject(problem(status)));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('restores a record, removes its row and announces it', async () => {
    renderAt((_path, init) =>
      init?.method === 'POST'
        ? Promise.resolve(item('r1', 'House IPA'))
        : page([item('r1', 'House IPA')]),
    );
    fireEvent.click(await restoreButton('House IPA (Recipe)'));
    expect(await screen.findByText('House IPA was restored.')).toHaveAttribute('role', 'status');
    expect(apiFetch).toHaveBeenCalledWith(`${ROOT}/recipe/r1/restore`, { method: 'POST' });
    expect(screen.queryByRole('button', { name: /Restore:/ })).not.toBeInTheDocument();
    expect(screen.getByText('There are no recently deleted records.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Recently deleted' })).toHaveFocus();
  });

  it.each([
    [409, 'restore_window_expired', 'can no longer be restored', false],
    [404, undefined, 'is no longer in Recently deleted', false],
    [409, 'taken', 'another record uses the same name', true],
    [403, undefined, 'permission to restore', true],
    [500, undefined, 'could not be restored. Try again.', true],
  ])('handles a %s %s restore answer', async (status, code, text, keepsRow) => {
    renderAt((_path, init) =>
      init?.method === 'POST'
        ? Promise.reject(problem(status, code))
        : page([item('r1', 'House IPA')]),
    );
    fireEvent.click(await restoreButton('House IPA (Recipe)'));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByRole('button', { name: /Restore:/ }) !== null).toBe(keepsRow);
  });

  it('loads the next page with the cursor', async () => {
    renderAt((path) =>
      path === ROOT
        ? page([item('r1', 'First')], 'c 1')
        : page([item('e1', 'Second', 'equipment')]),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await restoreButton('Second (Equipment)')).toBeInTheDocument();
    expect(await restoreButton('First (Recipe)')).toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith(`${ROOT}?cursor=c%201`);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument(),
    );
  });
});
