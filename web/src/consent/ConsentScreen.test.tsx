import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import type { ShellLabels } from '../shell/AppShell';
import { RouteContent } from '../shell/routes';
import type { ConsentRequestView, ConsentWorkspace } from './api';
import ConsentScreen from './ConsentScreen';

const ALL = ['recipes:read', 'costs:read', 'recipes:draft', 'measurements:write'];

function workspace(over: Partial<ConsentWorkspace> = {}): ConsentWorkspace {
  return {
    id: 'ws-1',
    name: 'Cellar',
    mode: 'business',
    eligible: true,
    ineligible_reason: null,
    allowed_scopes: ALL,
    granted_scopes: [],
    ...over,
  };
}

function view(
  workspaces: ConsentWorkspace[] = [workspace()],
  client: Partial<ConsentRequestView['client']> = {},
): ConsentRequestView {
  return {
    client: {
      client_id: 'https://agent.example/client.json',
      client_name: 'Example Agent',
      logo_uri: 'https://agent.example/logo.png',
      client_id_host: 'agent.example',
      redirect_host: 'callback.example',
      localhost_redirect: false,
      verified: false,
      ...client,
    },
    resource: 'https://api.example/mcp',
    requested_scopes: ALL.map((scope) => ({
      scope,
      write: scope === 'recipes:draft' || scope === 'measurements:write',
    })),
    workspaces,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockFetch(...responses: (Response | Error)[]) {
  const fetchMock = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) fetchMock.mockRejectedValueOnce(response);
    else fetchMock.mockResolvedValueOnce(response);
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof vi.fn>): unknown {
  const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
  return JSON.parse(String(init.body));
}

const box = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name });
const radio = (name: string) => screen.getByRole<HTMLInputElement>('radio', { name });
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

const RECIPES = /See recipes/;
const COSTS = /See costs/;
const DRAFT = /Create and edit draft/;
const READINGS = /Add readings/;

async function renderReady(data = view(), ...rest: (Response | Error)[]) {
  const navigate = vi.fn();
  const fetchMock = mockFetch(jsonResponse(data), ...rest);
  render(<ConsentScreen request="req-1" navigate={navigate} />);
  await screen.findByRole('button', { name: 'Approve' });
  return { fetchMock, navigate };
}

const redirect = (to = 'https://callback.example/cb?code=1') => jsonResponse({ redirect_to: to });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

describe('ConsentScreen', () => {
  it('shows who asks, without loading the logo of the client', async () => {
    await renderReady();

    expect(screen.getByRole('heading', { name: 'Example Agent' })).toBeTruthy();
    expect(screen.getByText('Unverified')).toBeTruthy();
    expect(screen.getByText('agent.example')).toBeTruthy();
    expect(screen.getByText('callback.example')).toBeTruthy();
    expect(screen.getByText(/cannot publish, approve or delete/)).toBeTruthy();
    expect(screen.getByText(/Settings, Connected apps/)).toBeTruthy();
    expect(screen.queryByText(/program on this computer/)).toBeNull();
    expect(document.querySelector('img')).toBeNull();
  });

  it('notes a client without a verified address and warns about localhost', async () => {
    await renderReady(
      view([workspace()], {
        client_id_host: '',
        redirect_host: '127.0.0.1',
        localhost_redirect: true,
      }),
    );

    expect(screen.getByText('This app has no verified address.')).toBeTruthy();
    expect(screen.getByText(/program on this computer/)).toBeTruthy();
  });

  it('checks only read scopes and sends what the user checked', async () => {
    const { fetchMock, navigate } = await renderReady(view(), redirect());

    expect(radio('Cellar').checked).toBe(true);
    expect(box(RECIPES).checked).toBe(true);
    expect(box(COSTS).checked).toBe(false);
    expect(box(DRAFT).checked).toBe(false);
    expect(box(READINGS).checked).toBe(false);
    expect(screen.getByRole('group', { name: 'View and calculate' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Add and change' })).toBeTruthy();

    fireEvent.click(box(DRAFT));
    fireEvent.click(button('Approve'));
    fireEvent.click(button('Approve'));

    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(navigate).toHaveBeenCalledWith('https://callback.example/cb?code=1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentBody(fetchMock)).toEqual({
      decision: 'approve',
      workspace_id: 'ws-1',
      scopes: ['recipes:read', 'recipes:draft'],
    });
    expect(screen.getByText('Returning to the app…')).toBeTruthy();
  });

  it('sends one decision for two quick clicks', async () => {
    const { fetchMock } = await renderReady();
    fetchMock.mockReturnValue(new Promise<Response>(() => {}));

    fireEvent.click(button('Refuse'));
    fireEvent.click(button('Refuse'));

    await screen.findByText('Sending…');
    expect(button('Approve').disabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('disables approve without a scope', async () => {
    await renderReady();

    fireEvent.click(box(RECIPES));

    expect(button('Approve').disabled).toBe(true);
  });

  it('asks for a workspace and resets the scopes on a change', async () => {
    const second = workspace({ id: 'ws-2', name: 'Garage', allowed_scopes: ['recipes:read'] });
    await renderReady(view([workspace(), second]));

    expect(radio('Cellar').checked).toBe(false);
    expect(radio('Garage').checked).toBe(false);
    expect(box(RECIPES).disabled).toBe(true);
    expect(button('Approve').disabled).toBe(true);

    fireEvent.click(radio('Cellar'));
    fireEvent.click(box(DRAFT));
    expect(box(DRAFT).checked).toBe(true);

    fireEvent.click(radio('Garage'));
    expect(box(DRAFT).checked).toBe(false);
    expect(box(DRAFT).disabled).toBe(true);
    expect(screen.getAllByText('Your role does not allow this.')).toHaveLength(3);
    expect(box(RECIPES).checked).toBe(true);
    expect(button('Approve').disabled).toBe(false);

    fireEvent.click(radio('Cellar'));
    expect(box(DRAFT).checked).toBe(false);
  });

  it('shows why a workspace is not eligible and preselects the only eligible one', async () => {
    const off = (id: string, name: string, reason: string) =>
      workspace({ id, name, eligible: false, ineligible_reason: reason });
    await renderReady(
      view([
        off('a', 'A', 'business_only'),
        off('b', 'B', 'plan_required'),
        off('c', 'C', 'mcp_disabled'),
        workspace(),
      ]),
    );

    expect(radio('A').disabled).toBe(true);
    expect(screen.getByText('Available for business workspaces only.')).toBeTruthy();
    expect(screen.getByText('Needs a paid Home plan.')).toBeTruthy();
    expect(screen.getByText(/administrator turned off AI connections/)).toBeTruthy();
    expect(radio('Cellar').checked).toBe(true);
  });

  it('can only refuse without an eligible workspace', async () => {
    const { fetchMock } = await renderReady(
      view([workspace({ eligible: false, ineligible_reason: 'plan_required' })]),
      redirect('https://callback.example/cb?error=access_denied'),
    );

    expect(screen.getByText('None of your workspaces can connect this app.')).toBeTruthy();
    expect(button('Approve').disabled).toBe(true);
    fireEvent.click(button('Refuse'));

    await screen.findByText('Returning to the app…');
    expect(sentBody(fetchMock)).toEqual({ decision: 'deny' });
  });

  it('shows and sends only the new scopes of an existing grant', async () => {
    const { fetchMock } = await renderReady(
      view([workspace({ granted_scopes: ['recipes:read', 'costs:read'] })]),
      redirect(),
    );

    expect(screen.queryByRole('checkbox', { name: RECIPES })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: COSTS })).toBeNull();
    expect(screen.getByText(/Only new ones are listed/)).toBeTruthy();
    fireEvent.click(box(READINGS));
    fireEvent.click(button('Approve'));

    await screen.findByText('Returning to the app…');
    expect(sentBody(fetchMock)).toMatchObject({ scopes: ['measurements:write'] });
  });

  it('connects again when the client already has every scope', async () => {
    const { fetchMock } = await renderReady(view([workspace({ granted_scopes: ALL })]), redirect());

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(button('Approve'));

    await screen.findByText('Returning to the app…');
    expect(sentBody(fetchMock)).toMatchObject({ scopes: ALL });
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'http://evil.example/cb'])(
    'does not go to %s',
    async (to) => {
      const { navigate } = await renderReady(view(), redirect(to));

      fireEvent.click(button('Approve'));

      expect((await screen.findByRole('alert')).textContent).toContain('unsafe return address');
      expect(navigate).not.toHaveBeenCalled();
      expect(screen.queryByRole('link')).toBeNull();
    },
  );

  it('keeps the choice and allows a retry after a decision error', async () => {
    const { navigate } = await renderReady(view(), jsonResponse({}, 500), redirect());

    fireEvent.click(box(DRAFT));
    fireEvent.click(button('Approve'));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not send');
    expect(box(DRAFT).checked).toBe(true);

    fireEvent.click(button('Approve'));
    await waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
  });

  it('shows an expired request after a 404 on the decision', async () => {
    await renderReady(view(), jsonResponse({}, 404));

    fireEvent.click(button('Approve'));

    expect(await screen.findByText('This request is no longer valid')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('shows an expired or unknown request', async () => {
    mockFetch(jsonResponse({}, 404));
    render(<ConsentScreen request="req-1" />);

    expect(await screen.findByText('This request is no longer valid')).toBeTruthy();
    // Focus moves in an effect after the text appears.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
  });

  it('does not call the server without a request id', () => {
    const fetchMock = mockFetch();
    render(<ConsentScreen request="" />);

    expect(screen.getByText('This request is no longer valid')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads again after a network error', async () => {
    mockFetch(new TypeError('offline'), jsonResponse(view()));
    render(<ConsentScreen request="req-1" />);

    expect((await screen.findByRole('alert')).textContent).toContain('Could not load');
    fireEvent.click(button('Try again'));

    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy();
  });

  it('goes to sign-in on 401 and keeps the request', async () => {
    mockFetch(jsonResponse({}, 401));
    window.location.hash = '#/oauth/consent/req-1';
    render(<ConsentScreen request="req-1" />);

    await waitFor(() => expect(window.location.hash).toBe('#/signin'));
    expect(sessionStorage.getItem('gristora.signin_return')).toBe('#/oauth/consent/req-1');
    expect(localStorage.getItem('gristora.consent_return')).toContain('#/oauth/consent/req-1');
  });

  it('renders on its route without a workspace or a module gate', async () => {
    mockFetch(jsonResponse(view()));
    window.location.hash = '#/oauth/consent/req-1';
    render(<RouteContent labels={{} as ShellLabels} />);

    expect(await screen.findByRole('button', { name: 'Approve' })).toBeTruthy();
  });
});
