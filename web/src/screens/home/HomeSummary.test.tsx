import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLocale } from '../../i18n/locale';
import { ModulesProvider } from '../../modules/ModulesProvider';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import { HomeSummary } from './HomeSummary';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

const today = {
  date: '2026-12-28',
  brew_days: [
    {
      batch_id: 'b1',
      planned_at: '2026-12-28T08:00:00Z',
      recipe_name: 'Citra Pale Ale',
      next_step: null,
    },
  ],
  active_batches: [{ batch_id: 'b1', stage: 'brewing' }],
  due_tasks: [{ step_id: 's1', batch_id: 'b1', kind: 'boil', due_at: '2026-12-28T09:00:00Z' }],
  notifications: [],
  unread_notification_count: 3,
};

const empty = {
  date: '2026-12-28',
  brew_days: [],
  active_batches: [],
  due_tasks: [],
  notifications: [],
  unread_notification_count: 0,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubApi(answer: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/v1/me/session'))
        return Promise.resolve(json({ workspaces: [{ id: workspaceId }] }));
      if (url.includes('/v1/meta'))
        return Promise.resolve(
          json({ modules: [{ id: 'core', enabled: true, read_only: false }] }),
        );
      return Promise.resolve(answer());
    }),
  );
}

function show() {
  return render(
    <WorkspaceProvider>
      <ModulesProvider>
        <HomeSummary />
      </ModulesProvider>
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setLocale('en');
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('HomeSummary', () => {
  it('shows one card for each part of the day', async () => {
    stubApi(() => json(today));
    show();

    const brewDays = await screen.findByRole('region', { name: 'Brew days today' });
    expect(brewDays).toHaveTextContent('1');
    expect(brewDays).toHaveTextContent('Citra Pale Ale');
    expect(screen.getByRole('region', { name: 'Active batches' })).toHaveTextContent('1');
    expect(screen.getByRole('region', { name: 'Upcoming steps' })).toHaveTextContent('Boil');
    expect(screen.getByRole('region', { name: 'Unread notifications' })).toHaveTextContent('3');
  });

  it('shows the empty state when nothing is planned', async () => {
    stubApi(() => json(empty));
    show();

    expect(await screen.findByText('Nothing planned for today')).toBeInTheDocument();
  });

  it('offers a retry after a failed read', async () => {
    let calls = 0;
    stubApi(() => {
      calls += 1;
      return calls === 1
        ? json({ code: 'x', status: 500, title: 'x', type: 'x' }, 500)
        : json(empty);
    });
    show();

    const summary = await screen.findByRole('region', { name: 'Today' });
    fireEvent.click(await within(summary).findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Nothing planned for today')).toBeInTheDocument();
  });

  it('shows nothing when the user may not read the day', async () => {
    stubApi(() => json({ code: 'forbidden', status: 403, title: 'x', type: 'x' }, 403));
    show();

    await vi.waitFor(() => expect(screen.queryByRole('region')).toBeNull());
  });
});
