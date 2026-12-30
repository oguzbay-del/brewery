import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCorrection, getWorkspaceSummary, searchWorkspaces } from './api';

function mockResponse(body: unknown, status = 200): Response {
  const response = {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    clone: () => response,
    json: async () => body,
  };
  return response as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('support api client', () => {
  it('searches workspaces with the query parameter', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse([
        {
          workspace_id: 'ws-1',
          name: 'Brewery',
          mode: 'simple',
          region: 'eu',
          pseudonym: 'lager-1',
          created_at: '2026-01-01T00:00:00Z',
        },
      ]),
    );
    vi.stubGlobal('fetch', fetchMock);

    const results = await searchWorkspaces('lager 1');

    expect(fetchMock).toHaveBeenCalledWith(
      '/internal/v1/workspaces?q=lager+1',
      expect.objectContaining({ method: 'GET', credentials: 'same-origin' }),
    );
    expect(results[0]?.workspace_id).toBe('ws-1');
  });

  it('sends the reason on the summary request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await getWorkspaceSummary('ws-1', 'check subscription');

    expect(fetchMock).toHaveBeenCalledWith(
      '/internal/v1/workspaces/ws-1/summary?reason=check+subscription',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('sends a deletion correction with a member selection', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(mockResponse({ id: 'corr-1', status: 'pending' }, 202));
    vi.stubGlobal('fetch', fetchMock);

    await createCorrection('ws-1', {
      kind: 'deletion_request',
      user_id: 'user-1',
      reason: 'customer asked',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/internal/v1/workspaces/ws-1/corrections',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({
          kind: 'deletion_request',
          user_id: 'user-1',
          reason: 'customer asked',
        }),
      }),
    );
  });

  it('turns a 403 answer into an ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse({ code: 'forbidden' }, 403)));

    await expect(searchWorkspaces('lager')).rejects.toMatchObject({ status: 403 });
  });
});
