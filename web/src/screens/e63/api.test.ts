import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  addSupportMessage,
  createSupportRequest,
  getSupportRequest,
  listSupportRequests,
  resolveSupportRequest,
  supportFailure,
  supportFailureForStatus,
} from './api';

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
}

function problemResponse(status: number, code: string): Response {
  return new Response(JSON.stringify({ type: 'about:blank', title: 'error', status, code }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('listSupportRequests', () => {
  it('listSupportRequests reads the encoded workspace path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [], next_cursor: null }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(listSupportRequests('ws 1')).resolves.toEqual({ items: [], next_cursor: null });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(typeof url).toBe('string');
    expect((url as string).endsWith('/v1/workspaces/ws%201/support/requests')).toBe(true);
    expect(init?.method).toBe('GET');
  });
});

describe('resolveSupportRequest', () => {
  it('posts to the resolve path of the request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ request: {}, messages: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await resolveSupportRequest('ws 1', 'r/1');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect((url as string).endsWith('/v1/workspaces/ws%201/support/requests/r%2F1/resolve')).toBe(
      true,
    );
    expect(init?.method).toBe('POST');
  });
});

describe('createSupportRequest', () => {
  it('createSupportRequest sends the Idempotency-Key header', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ request: {}, messages: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await createSupportRequest(
      'ws',
      { title: 'Brew day help', body: 'The kettle will not heat.', topic: 'other' },
      'idem-create',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect((url as string).endsWith('/v1/workspaces/ws/support/requests')).toBe(true);
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers as HeadersInit | undefined);
    expect(headers.get('Idempotency-Key')).toBe('idem-create');
  });
});

describe('getSupportRequest', () => {
  it('getSupportRequest reads one request by its encoded id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ request: {}, messages: [] }));
    vi.stubGlobal('fetch', fetchMock);

    await getSupportRequest('ws', 'r 1');

    const [url, init] = fetchMock.mock.calls[0]!;
    expect((url as string).endsWith('/v1/workspaces/ws/support/requests/r%201')).toBe(true);
    expect(init?.method).toBe('GET');
  });
});

describe('addSupportMessage', () => {
  it('addSupportMessage posts to the request messages path', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'm1' }));
    vi.stubGlobal('fetch', fetchMock);

    await addSupportMessage('ws', 'r 1', { body: 'Any update?' }, 'idem-message');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect((url as string).endsWith('/v1/workspaces/ws/support/requests/r%201/messages')).toBe(
      true,
    );
    expect(init?.method).toBe('POST');
    const headers = new Headers(init?.headers as HeadersInit | undefined);
    expect(headers.get('Idempotency-Key')).toBe('idem-message');
  });
});

describe('support api errors', () => {
  it('support calls propagate ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue(problemResponse(422, 'validation_failed'));
    vi.stubGlobal('fetch', fetchMock);

    const promise = listSupportRequests('ws');
    await expect(promise).rejects.toBeInstanceOf(ApiError);
    await expect(promise).rejects.toMatchObject({ status: 422, code: 'validation_failed' });
  });
});

describe('support failure state', () => {
  it.each([
    { status: 403, code: 'forbidden', kind: 'permission' },
    { status: 409, code: 'conflict', kind: 'error' },
    { status: 429, code: 'rate_limited', kind: 'error' },
  ] as const)(
    'maps a $status answer from a support call to a $kind state',
    async ({ status, code, kind }) => {
      const fetchMock = vi.fn().mockResolvedValue(problemResponse(status, code));
      vi.stubGlobal('fetch', fetchMock);

      const error: unknown = await getSupportRequest('ws', 'r1').then(
        () => undefined,
        (caught: unknown) => caught,
      );

      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status, code });

      const state = supportFailure(error);
      expect(state.kind).toBe(kind);
      expect(state.status.title.length).toBeGreaterThan(0);
      expect(state.status.description.length).toBeGreaterThan(0);
    },
  );

  it('uses the internal error state when the answer has no known status', () => {
    expect(supportFailureForStatus(undefined).kind).toBe('error');
    expect(supportFailure(new Error('network')).kind).toBe('error');
  });
});
