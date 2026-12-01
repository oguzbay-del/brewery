import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider, useWorkspace } from './WorkspaceProvider';

const STORAGE_KEY = 'gristora.workspace_id';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sessionResponse(ids: string[]) {
  return json({
    workspaces: ids.map((id, index) => ({
      id,
      permissions: index === 0 ? ['batch.record'] : ['recipe.view'],
    })),
  });
}

function stubFetch(ids: string[]) {
  const fetchMock = vi.fn(() => Promise.resolve(sessionResponse(ids)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubFetchError() {
  const fetchMock = vi.fn(() => Promise.reject(new Error('network down')));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function Probe() {
  const state = useWorkspace();
  return (
    <output
      data-testid="workspace-state"
      data-status={state.status}
      data-workspace={state.workspaceId ?? ''}
      data-permissions={state.status === 'ready' ? state.permissions.join(',') : ''}
    />
  );
}

function renderProvider() {
  render(
    <WorkspaceProvider>
      <Probe />
    </WorkspaceProvider>,
  );
  return screen.getByTestId('workspace-state');
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WorkspaceProvider', () => {
  it('selects the first workspace when none is stored', async () => {
    const fetchMock = stubFetch(['ws-1', 'ws-2']);

    const element = renderProvider();

    await waitFor(() => expect(element.dataset.status).toBe('ready'));
    expect(element.dataset.workspace).toBe('ws-1');
    expect(element.dataset.permissions).toBe('batch.record');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe('ws-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the workspace id from sessionStorage', async () => {
    sessionStorage.setItem(STORAGE_KEY, 'ws-2');
    stubFetch(['ws-1', 'ws-2']);

    const element = renderProvider();

    await waitFor(() => expect(element.dataset.status).toBe('ready'));
    expect(element.dataset.workspace).toBe('ws-2');
    expect(element.dataset.permissions).toBe('recipe.view');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe('ws-2');
  });

  it('reports an empty session when the response has no workspace', async () => {
    stubFetch([]);

    const element = renderProvider();

    await waitFor(() => expect(element.dataset.status).toBe('empty'));
    expect(element.dataset.workspace).toBe('');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('reports an error when the request fails', async () => {
    stubFetchError();

    const element = renderProvider();

    await waitFor(() => expect(element.dataset.status).toBe('error'));
    expect(element.dataset.workspace).toBe('');
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
