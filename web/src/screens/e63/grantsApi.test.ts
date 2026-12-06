import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccessHistory, Grant, NewGrant } from './grantsApi';
import { createSupportGrant, listSupportAccessHistory, revokeSupportGrant } from './grantsApi';

const fetchMock = vi.fn<typeof fetch>();

const newGrant: NewGrant = { hours: 24 };

const granted: Grant = {
  id: 'grant-1',
  starts_at: '2026-12-06T00:00:00Z',
  ends_at: '2026-12-07T00:00:00Z',
  emergency: false,
  version: 1,
  revoked_at: null,
};

const historyBody: AccessHistory = {
  grants: [granted],
  actions: [],
};

function firstFetchCall(): Parameters<typeof fetch> {
  const calls = fetchMock.mock.calls;
  expect(calls).toHaveLength(1);
  const call = calls[0];
  if (call === undefined) {
    throw new Error('Expected one fetch call');
  }
  return call;
}

function forbidden(): Response {
  return new Response(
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
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('grantsApi', () => {
  it('createSupportGrant sends the Idempotency-Key header', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(granted), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const grant = await createSupportGrant('ws-1', newGrant, 'idem-key-1');

    expect(grant).toEqual(granted);

    const [url, init] = firstFetchCall();
    expect(url).toBe('/v1/workspaces/ws-1/support/grants');
    expect(init?.method).toBe('POST');

    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toBe('idem-key-1');
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Content-Type')).toBe('application/json');

    const sent: unknown = JSON.parse(String(init?.body));
    expect(sent).toEqual({ hours: 24 });
    expect(sent).toHaveProperty('hours', 24);
  });

  it('listSupportAccessHistory returns the fields of the access history', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(historyBody), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const history = await listSupportAccessHistory('ws-1');

    expect(history).toEqual(historyBody);

    const [url, init] = firstFetchCall();
    expect(url).toBe('/v1/workspaces/ws-1/support/access-history');
    expect(init?.method).toBe('GET');
    expect(init?.body).toBeUndefined();
    expect(init?.credentials).toBe('include');

    const headers = new Headers(init?.headers);
    expect(headers.get('Accept')).toBe('application/json');
    expect(headers.get('Idempotency-Key')).toBeNull();
  });

  it('revokeSupportGrant deletes the encoded grant path', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await revokeSupportGrant('ws 1', 'grant/1');

    const [url, init] = firstFetchCall();
    expect(url).toBe('/v1/workspaces/ws%201/support/grants/grant%2F1');
    expect(init?.method).toBe('DELETE');
    expect(init?.body).toBeUndefined();

    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toBeNull();
  });

  it('listSupportAccessHistory propagates a 403 ApiError', async () => {
    fetchMock.mockResolvedValue(forbidden());

    await expect(listSupportAccessHistory('ws-1')).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
    });
  });

  it('createSupportGrant propagates a 403 ApiError', async () => {
    fetchMock.mockResolvedValue(forbidden());

    await expect(createSupportGrant('ws-1', newGrant, 'idem-key-2')).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
    });
  });
});
