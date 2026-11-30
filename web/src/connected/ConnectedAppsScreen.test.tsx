import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const app = {
  grant_id: 'grant-1',
  client_name: 'Calendar',
  workspace_name: 'Acme',
  scopes: ['read', 'write'],
  last_used_at: null,
};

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

function renderScreen() {
  return render(<ConnectedAppsScreen labels={labels} locale="en-US" />);
}

describe('ConnectedAppsScreen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
    expect(screen.getByText('read, write')).not.toBeNull();
    expect(screen.getByText(labels.neverUsed)).not.toBeNull();
    expect(screen.getByRole('button', { name: labels.remove })).not.toBeNull();
  });

  it('cancels remove confirmation without calling delete', async () => {
    const fetchMock = mockFetchSequence(jsonResponse({ items: [app] }));

    renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(screen.getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.cancel }));

    expect(screen.queryByRole('button', { name: labels.confirm })).toBeNull();
    expect(screen.getByText('Calendar')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('removes an app after confirmation', async () => {
    const fetchMock = mockFetchSequence(jsonResponse({ items: [app] }), jsonResponse({}));

    renderScreen();

    await screen.findByText('Calendar');
    fireEvent.click(screen.getByRole('button', { name: labels.remove }));
    fireEvent.click(screen.getByRole('button', { name: labels.confirm }));

    await waitFor(() => {
      expect(screen.queryByText('Calendar')).toBeNull();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(String(url)).toContain('/v1/me/connected-apps/grant-1');
    expect(init.method).toBe('DELETE');
  });

  it('keeps the app and shows an error when removal fails', async () => {
    const fetchMock = mockFetchSequence(
      jsonResponse({ items: [app] }),
      jsonResponse({ message: 'nope' }, 500),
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
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
