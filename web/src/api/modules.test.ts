import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchWorkspaceModules } from './modules';

const workspaceId = 'team space&1';
const encodedId = 'team%20space%261';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('fetchWorkspaceModules', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requests the encoded workspace id and passes the abort signal', async () => {
    let calledUrl = '';
    let calledSignal: AbortSignal | undefined;
    vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => {
      calledUrl = String(url);
      calledSignal = init?.signal ?? undefined;
      return Promise.resolve(json({ modules: [] }));
    });

    const controller = new AbortController();
    const result = await fetchWorkspaceModules(workspaceId, controller.signal);

    expect(result).toEqual({ modules: [] });
    expect(calledUrl).toContain(`/v1/meta?workspace_id=${encodedId}`);
    expect(calledSignal).toBe(controller.signal);
  });
});
