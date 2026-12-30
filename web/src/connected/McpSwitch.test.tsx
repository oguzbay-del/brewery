import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import ConnectedAppsRoute from './ConnectedAppsRoute';
import { McpSwitch } from './McpSwitch';

const WS = 'ws-1';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers by method and path; records each request. */
function stubApi(answer: (method: string, path: string) => Response) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (!url.endsWith('/v1/me/session')) {
        calls.push({ method, path: url, body: init?.body });
      }
      return Promise.resolve(answer(method, url));
    }),
  );
  return calls;
}

const toggle = () => screen.findByRole<HTMLInputElement>('switch');

describe('McpSwitch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it('turns the switch off only after the confirmation', async () => {
    const onTurnedOff = vi.fn();
    const calls = stubApi((method) =>
      json(
        method === 'PUT'
          ? { enabled: false, revoked_grants: 2 }
          : { enabled: true, revoked_grants: 0 },
      ),
    );
    render(<McpSwitch workspaceId={WS} onTurnedOff={onTurnedOff} />);

    const input = await toggle();
    expect(input.checked).toBe(true);
    fireEvent.click(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(calls.filter((call) => call.method === 'PUT')).toHaveLength(0);

    fireEvent.click(input);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));

    expect(
      await screen.findByText('Assistant access is off. Connections removed: 2.'),
    ).toBeTruthy();
    expect(input.checked).toBe(false);
    expect(onTurnedOff).toHaveBeenCalledTimes(1);
    const put = calls.find((call) => call.method === 'PUT');
    expect(put?.path).toContain('/v1/workspaces/ws-1/mcp');
    expect(put?.body).toBe('{"enabled":false}');
  });

  it('turns the switch on without a confirmation', async () => {
    stubApi((method) => json({ enabled: method === 'PUT', revoked_grants: 0 }));
    render(<McpSwitch workspaceId={WS} />);

    fireEvent.click(await toggle());

    expect(await screen.findByText('Assistant access is on.')).toBeTruthy();
    expect((await toggle()).checked).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the state and shows an error when the change fails', async () => {
    stubApi((method) =>
      method === 'PUT' ? json({}, 500) : json({ enabled: false, revoked_grants: 0 }),
    );
    render(<McpSwitch workspaceId={WS} />);

    fireEvent.click(await toggle());

    expect((await screen.findByRole('alert')).textContent).toBe('Could not save the setting.');
    expect((await toggle()).checked).toBe(false);
  });

  it('retries after a load error', async () => {
    let fail = true;
    stubApi(() => {
      if (!fail) return json({ enabled: true, revoked_grants: 0 });
      fail = false;
      return json({}, 500);
    });
    render(<McpSwitch workspaceId={WS} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    expect((await toggle()).checked).toBe(true);
  });

  it('shows nothing when the server refuses the read', async () => {
    stubApi(() => json({ code: 'forbidden' }, 403));
    const { container } = render(<McpSwitch workspaceId={WS} />);

    await waitFor(() => expect(container.firstChild).toBeNull());
  });
});

describe('ConnectedAppsRoute', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  function renderRoute(mode: string, permissions: string[]) {
    const calls = stubApi((_method, path) => {
      if (path.endsWith('/v1/me/session')) {
        return json({ workspaces: [{ id: WS, name: 'Taproom', mode, permissions }] });
      }
      if (path.endsWith('/mcp')) return json({ enabled: true, revoked_grants: 0 });
      return json({ items: [], mcp_url: '' });
    });
    render(
      <WorkspaceProvider>
        <ConnectedAppsRoute />
      </WorkspaceProvider>,
    );
    return calls;
  }

  it('shows the switch to an administrator of a Business workspace', async () => {
    renderRoute('business', ['workspace.manage']);

    expect(await toggle()).toBeTruthy();
    expect(screen.getByText(/to the Taproom workspace/)).toBeTruthy();
  });

  it.each([
    ['home', ['workspace.manage']],
    ['business', ['recipe.view']],
  ])('does not ask for the switch in mode %s with %s', async (mode, permissions) => {
    const calls = renderRoute(mode, permissions);

    expect(await screen.findByText('No connected apps')).toBeTruthy();
    // The session must have arrived before the absence means something.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('switch')).toBeNull();
    expect(calls.some((call) => call.path.endsWith('/mcp'))).toBe(false);
  });
});
