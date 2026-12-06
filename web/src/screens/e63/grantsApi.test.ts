import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Grant } from './grantsApi';
import { createSupportGrant, listSupportAccessHistory, revokeSupportGrant } from './grantsApi';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('grantsApi', () => {
  it('createSupportGrant sends the Idempotency-Key header', async () => {
    const granted: Grant = {
      id: 'grant-1',
      created_at: '2026-12-06T00:00:00Z',
      expires_at: '2026-12-07T00:00:00Z',
      revoked_at: null,
    };

    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(granted), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const grant = await createSupportGrant('ws-1', { hours: 24 }, 'idem-key-1');

    expect(grant.id).toBe('grant-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws-1/support/grants');
    expect(init?.method).toBe('POST');

    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toBe('idem-key-1');
    expect(headers.get('Accept')).toBe('application/json');

    expect(JSON.parse(init?.body as string)).toEqual({ hours: 24 });
  });

  it('revokeSupportGrant deletes the encoded grant path', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await revokeSupportGrant('ws 1', 'grant/1');

    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws%201/support/grants/grant%2F1');
    expect(init?.method).toBe('DELETE');
  });

  it('listSupportAccessHistory propagates a 403 ApiError', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          type: 'about:blank',
          title: 'Forbidden',
          status: 403,
          code: 'forbidden',
        }),
        {
          status: 403,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    );

    await expect(listSupportAccessHistory('ws-1')).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
    });
  });
});
