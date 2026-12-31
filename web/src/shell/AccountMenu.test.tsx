import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCsrfToken } from '../api/client';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import { AccountMenu } from './AccountMenu';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

const fetchMock = vi.fn<typeof fetch>();
const replace = vi.fn();
const reload = vi.fn();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  sessionStorage.clear();
  setCsrfToken(null);
  fetchMock.mockReset();
  replace.mockReset();
  reload.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('location', { hash: '', pathname: '/', replace, reload });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function renderSignedIn() {
  fetchMock.mockResolvedValueOnce(
    json({ session: { csrf_token: 'csrf-1' }, workspaces: [{ id: 'ws-1', name: 'Home' }] }),
  );
  render(
    <WorkspaceProvider>
      <AccountMenu />
    </WorkspaceProvider>,
  );
  return screen.findByRole('button', { name: 'Sign out' });
}

describe('AccountMenu', () => {
  it('ends the session, clears the stored choice and opens sign-in', async () => {
    const button = await renderSignedIn();
    sessionStorage.setItem('gristora.signin_return', '#/stock');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    fireEvent.click(button);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/#/signin'));
    expect(reload).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('/v1/me/session');
    expect(init?.method).toBe('DELETE');
    expect(new Headers(init?.headers).get('X-CSRF-Token')).toBe('csrf-1');
    expect(sessionStorage.getItem('gristora.workspace_id')).toBeNull();
    expect(sessionStorage.getItem('gristora.signin_return')).toBeNull();
  });

  it('stays on the page and shows an error when the server fails', async () => {
    const button = await renderSignedIn();
    fetchMock.mockResolvedValueOnce(json({ status: 500 }, 500));

    fireEvent.click(button);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('gristora.workspace_id')).toBe('ws-1');
  });
});
