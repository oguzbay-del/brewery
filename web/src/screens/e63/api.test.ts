import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import {
  addSupportMessage,
  createSupportRequest,
  getSupportRequest,
  listSupportRequests,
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
