import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelAccountDeletion,
  getAccountDeletion,
  requestAccountDeletion,
  runStepUp,
} from './api';

const view = { status: 'pending' } as never;

function okResponse() {
  return new Response(JSON.stringify(view), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function keyOf(call: unknown[]): string | null {
  const init = call[1] as RequestInit;
  return new Headers(init.headers).get('Idempotency-Key');
}

function methodOf(call: unknown[]): string {
  const init = call[1] as RequestInit | undefined;
  return init?.method ?? 'GET';
}

function urlOf(call: unknown[]): string {
  const url = call[0];
  if (typeof url === 'string') return url;
  if (url instanceof URL) return url.toString();
  if (url instanceof Request) return url.url;
  return String(url);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getAccountDeletion', () => {
  it('reads the current request with GET /v1/me/deletion', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await getAccountDeletion();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] ?? [];
    expect(urlOf(call)).toContain('/v1/me/deletion');
    expect(methodOf(call)).toBe('GET');
  });

  it('returns null when the server has no request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getAccountDeletion()).resolves.toBeNull();
  });
});

describe('cancelAccountDeletion', () => {
  it('cancels the request with DELETE /v1/me/deletion', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await cancelAccountDeletion();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] ?? [];
    expect(urlOf(call)).toContain('/v1/me/deletion');
    expect(methodOf(call)).toBe('DELETE');
  });
});

describe('requestAccountDeletion', () => {
  it('sends an Idempotency-Key and reuses it after a network failure', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down'))
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestAccountDeletion()).rejects.toThrow();
    await requestAccountDeletion();

    const first = keyOf(fetchMock.mock.calls[0] ?? []);
    const second = keyOf(fetchMock.mock.calls[1] ?? []);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
  });

  it('uses a new key for the next request after success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse())
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);

    await requestAccountDeletion();
    await requestAccountDeletion();

    expect(keyOf(fetchMock.mock.calls[0] ?? [])).not.toBe(keyOf(fetchMock.mock.calls[1] ?? []));
  });
});
function stepUpOkResponse() {
  const ceremony = { challenge_id: 'ch-1', options: { publicKey: {} } };
  return new Response(JSON.stringify(ceremony), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('runStepUp', () => {
  it('sends POST to start and finish with the correct body and headers', async () => {
    const finishResponse = new Response(null, { status: 204 });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(stepUpOkResponse())
      .mockResolvedValueOnce(finishResponse);
    vi.stubGlobal('fetch', fetchMock);

    const mockCredential = {
      toJSON: () => ({ id: 'cred-1', rawId: 'raw-1', type: 'public-key' }),
    };
    vi.stubGlobal('PublicKeyCredential', {
      parseRequestOptionsFromJSON: vi.fn().mockReturnValue({}),
    });
    Object.defineProperty(navigator, 'credentials', {
      value: { get: vi.fn().mockResolvedValue(mockCredential) },
      configurable: true,
    });

    await runStepUp();

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const startCall = fetchMock.mock.calls[0] ?? [];
    expect(urlOf(startCall)).toContain('/v1/me/step-up/start');
    expect(methodOf(startCall)).toBe('POST');

    const finishCall = fetchMock.mock.calls[1] ?? [];
    expect(urlOf(finishCall)).toContain('/v1/me/step-up/finish');
    expect(methodOf(finishCall)).toBe('POST');
    const init = finishCall[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({
      challenge_id: 'ch-1',
      credential: { id: 'cred-1', rawId: 'raw-1', type: 'public-key' },
    });
  });

  it('rejects when the start call fails', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('server error'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(runStepUp()).rejects.toThrow('server error');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
