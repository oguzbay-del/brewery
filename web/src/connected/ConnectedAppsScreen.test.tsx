import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConnectedAppsScreen, type ConnectedAppsLabels } from './ConnectedAppsScreen';

const labels: ConnectedAppsLabels = {
  title: 'Connected apps',
  loading: 'Loading connected apps',
  loadError: 'Could not load connected apps',
  retry: 'Retry',
  empty: 'No connected apps',
  appName: 'App',
  workspace: 'Workspace',
  scopes: 'Scopes',
  lastUsed: 'Last used',
  neverUsed: 'Never used',
  remove: 'Remove',
  confirm: 'Confirm',
  cancel: 'Cancel',
  removing: 'Removing',
  removeError: 'Could not remove app',
};

const turkishLabels: ConnectedAppsLabels = {
  title: 'Bağlı uygulamalar',
  loading: 'Bağlı uygulamalar yükleniyor',
  loadError: 'Bağlı uygulamalar yüklenemedi',
  retry: 'Yeniden dene',
  empty: 'Bağlı uygulama yok',
  appName: 'Uygulama',
  workspace: 'Çalışma alanı',
  scopes: 'İzinler',
  lastUsed: 'Son kullanım',
  neverUsed: 'Hiç kullanılmadı',
  remove: 'Kaldır',
  confirm: 'Onayla',
  cancel: 'İptal',
  removing: 'Kaldırılıyor',
  removeError: 'Uygulama kaldırılamadı',
};

const app = {
  grant_id: 'grant-1',
  client_name: 'Calendar',
  workspace_name: 'Acme',
  scopes: ['read', 'write'],
  last_used_at: null,
};

const anotherApp = { ...app, grant_id: 'grant-2', client_name: 'Drive' };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetchSequence(...responses: Response[]) {
  const fetchMock = vi.fn();

  responses.forEach((response) => {
    fetchMock.mockResolvedValueOnce(response);
  });

  vi.stubGlobal('fetch', fetchMock);

  return fetchMock;
}

function renderScreen(screenLabels = labels, locale = 'en-US') {
  return render(<ConnectedAppsScreen labels={screenLabels} locale={locale} />);
}

function getAppRow(clientName: string) {
  const cell = screen.getByText(clientName);
  const row = cell.closest('tr');

  expect(row).not.toBeNull();

  return within(row as HTMLTableRowElement);
}

describe('ConnectedAppsScreen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('data-theme');
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1280,
    });
  });

  it('shows the loading state', () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);

    renderScreen();

    expect(screen.getByRole('status').textContent).toContain(labels.loading);
  });

  it('shows an error state when loading fails', async () => {
    mockFetchSequence(jsonResponse({ message: 'boom' }, 500));

    renderScreen();

    const alert = await screen.findByRole('alert');

    expect(alert.textContent).toContain(labels.loadError);
  });

  it.each([403, 409, 503])('retries loading after a %s response', async (status) => {
    const fetchMock = mockFetchSequence(
      jsonResponse({ message: 'boom' }, status),
      jsonResponse({ items: [app] }),
    );

    renderScreen();

    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));

    expect(await screen.findByText('Calendar')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state', async () => {
    mockFetchSequence(jsonResponse({ items: [] }));

    renderScreen();

    expect(await screen.findByText(labels.empty)).not.toBeNull();
  });

  it('lists connected apps in a table', async () => {
    mockFetchSequence(jsonResponse({ items: [app] }));

    renderScreen();

    expect(await screen.findByText('Calendar')).not.toBeNull();
    expect(screen.getByRole('columnheader', { name: labels.appName })).not.toBeNull();
    expect(screen.getByText('read')).not.toBeNull();
    expect(screen.getByText('write')).not.toBeNull();
    expect(screen.getByText(labels.neverUsed)).not.toBeNull();
    expect(screen.getByRole('button', { name: labels.remove })).not.toBeNull();
  });

  it('keeps long app names and confirmation actions accessible', async () => {
    const clientName = ['Calendar', ...Array(8).fill('Customer integration')].join(' ');
    const workspaceName = ['Acme', ...Array(8).fill('Regional workspace')].join(' ');
    const longNamedApp = { ...app, client_name: clientName, workspace_name: workspaceName };
    mockFetchSequence(jsonResponse({ items: [longNamedApp] }));

    renderScreen();

    expect(await screen.findByText(clientName)).not.toBeNull();
    expect(screen.getByText(workspaceName)).not.toBeNull();

    const row = getAppRow(clientName);
    fireEvent.click(row.getByRole('button', { name: labels.remove }));

    expect(row.getByRole('button', { name: labels.confirm })).not.toBeNull();
    expect(row.getByRole('button', { name: labels.cancel })).not.toBeNull();
  });

  it('cancels remove confirmation without calling delete', async () => {
    const fetchMock = mockFetchSequence(jsonResponse({ items: [app] }));

    renderScreen();

    await screen.findByText('Calendar');
    const removeButton = screen.getByRole('button', { name: labels.remove });
    removeButton.focus();
    fireEvent.click(removeButton);

    const cancelButton = await screen.findByRole('button', { name: labels.cancel });
    await waitFor(() => {
      expect(document.activeElement).toBe(cancelButton);
    });

    fireEvent.click(cancelButton);

    expect(screen.queryByRole('button', { name: labels.confirm })).toBeNull();
    expect(screen.getByText('Calendar')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: labels.remove }));
    });
  });

  it('removes an app after confirmation', async () => {
    const fetchMock = mockFetchSequence(
      jsonResponse({ items: [app, anotherApp] }),
      jsonResponse({}),
    );

    renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(getAppRow('Calendar').getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/connected-apps/grant-1');
    expect(init.method).toBe('DELETE');
    await waitFor(() => {
      const survivingRemoveButton = getAppRow('Drive').getByRole('button', { name: labels.remove });

      expect(document.activeElement).toBe(survivingRemoveButton);
    });
  });

  it('moves focus to the section heading after removing the last app', async () => {
    mockFetchSequence(jsonResponse({ items: [app] }), jsonResponse({}));

    renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(screen.getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: labels.title }));
    });
  });

  it('disables confirmation controls while removal is pending', async () => {
    let completeRemoval!: (response: Response) => void;
    const pendingDelete = new Promise<Response>((resolve) => {
      completeRemoval = resolve;
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ items: [app, anotherApp] }))
      .mockReturnValueOnce(pendingDelete);
    vi.stubGlobal('fetch', fetchMock);

    renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(getAppRow('Calendar').getByRole('button', { name: labels.remove }));
    const confirmButton = screen.getByRole('button', { name: labels.confirm });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    const removingButton = await screen.findByRole('button', { name: labels.removing });
    const cancelButton = screen.getByRole('button', { name: labels.cancel });
    expect(removingButton.hasAttribute('disabled')).toBe(true);
    expect(cancelButton.hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('status').textContent).toContain(labels.removing);
    const otherRemoveButton = getAppRow('Drive').getByRole('button', { name: labels.remove });
    expect(otherRemoveButton.hasAttribute('disabled')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    completeRemoval(jsonResponse({}));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
    });
  });

  it('filters a refreshed list after a pending removal and focuses a surviving row', async () => {
    let completeRemoval!: (response: Response) => void;
    const pendingDelete = new Promise<Response>((resolve) => {
      completeRemoval = resolve;
    });
    const refreshedApp = { ...anotherApp, grant_id: 'grant-3', client_name: 'Brewday' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ items: [app, anotherApp] }))
      .mockReturnValueOnce(pendingDelete)
      .mockResolvedValueOnce(jsonResponse({ items: [app, refreshedApp] }));
    vi.stubGlobal('fetch', fetchMock);

    const view = renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(getAppRow('Calendar').getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

    view.rerender(
      <ConnectedAppsScreen
        labels={{ ...labels, loadError: 'Could not refresh connected apps' }}
        locale="en-US"
      />,
    );

    expect(await screen.findByText('Brewday')).not.toBeNull();
    completeRemoval(jsonResponse({}));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
      expect(screen.queryByText('Drive')).toBeNull();

      const survivingRemoveButton = getAppRow('Brewday').getByRole('button', {
        name: labels.remove,
      });

      expect(document.activeElement).toBe(survivingRemoveButton);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not restore a removed app when a refresh finishes after the removal', async () => {
    let completeRemoval!: (response: Response) => void;
    const pendingDelete = new Promise<Response>((resolve) => {
      completeRemoval = resolve;
    });
    let completeRefresh!: (response: Response) => void;
    const pendingRefresh = new Promise<Response>((resolve) => {
      completeRefresh = resolve;
    });
    const refreshedApp = { ...anotherApp, grant_id: 'grant-3', client_name: 'Brewday' };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ items: [app, anotherApp] }))
      .mockReturnValueOnce(pendingDelete)
      .mockReturnValueOnce(pendingRefresh);
    vi.stubGlobal('fetch', fetchMock);

    const view = renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(getAppRow('Calendar').getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

    view.rerender(
      <ConnectedAppsScreen
        labels={{ ...labels, loadError: 'Could not refresh connected apps' }}
        locale="en-US"
      />,
    );

    completeRemoval(jsonResponse({}));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
    });

    completeRefresh(jsonResponse({ items: [app, refreshedApp] }));

    expect(await screen.findByText('Brewday')).not.toBeNull();
    expect(screen.queryByText('Calendar')).toBeNull();
    expect(screen.queryByText('Drive')).toBeNull();
    await waitFor(() => {
      const survivingRemoveButton = getAppRow('Brewday').getByRole('button', {
        name: labels.remove,
      });

      expect(document.activeElement).toBe(survivingRemoveButton);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([403, 409, 500])(
    'keeps the stale app and shows an error after a %s removal response',
    async (status) => {
      const fetchMock = mockFetchSequence(
        jsonResponse({ items: [app] }),
        jsonResponse({ message: 'nope' }, status),
      );

      renderScreen();

      await screen.findByText('Calendar');
      fireEvent.click(screen.getByRole('button', { name: labels.remove }));
      fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

      const alert = await screen.findByRole('alert');

      expect(alert.textContent).toContain(labels.removeError);
      expect(screen.getByText('Calendar')).not.toBeNull();
      await waitFor(() => {
        expect(screen.getByRole('button', { name: labels.remove })).not.toBeNull();
        expect(document.activeElement).toBe(screen.getByRole('button', { name: labels.remove }));
      });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it('keeps confirmation actions keyboard accessible across language, theme and width states', async () => {
    const variants = [
      { labels, locale: 'en-US' },
      { labels: turkishLabels, locale: 'tr-TR' },
    ];
    const themes = ['light', 'dark', 'contrast', 'contrast-dark'] as const;
    const widths = [320, 1180, 1920];

    for (const variant of variants) {
      for (const theme of themes) {
        for (const width of widths) {
          document.documentElement.dataset.theme = theme;
          Object.defineProperty(window, 'innerWidth', {
            configurable: true,
            value: width,
          });
          mockFetchSequence(jsonResponse({ items: [app] }));

          const view = renderScreen(variant.labels, variant.locale);
          const removeButton = await screen.findByRole('button', {
            name: variant.labels.remove,
          });

          removeButton.focus();
          fireEvent.click(removeButton);

          const confirmButton = screen.getByRole('button', {
            name: variant.labels.confirm,
          });
          const cancelButton = screen.getByRole('button', {
            name: variant.labels.cancel,
          });

          expect(confirmButton.tabIndex).toBe(0);
          expect(cancelButton.tabIndex).toBe(0);
          confirmButton.focus();
          expect(document.activeElement).toBe(confirmButton);
          cancelButton.focus();
          expect(document.activeElement).toBe(cancelButton);

          view.unmount();
        }
      }
    }
  });
});
