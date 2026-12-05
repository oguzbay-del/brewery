import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestAccountDeletion } from './api';

const view = { status: 'pending' } as never;

function okResponse() {
  return new Response(JSON.stringify(view), {
    status: 201,
    headers: { 'Content-Type': 'application/json' },
  });
}

function keyOf(call: unknown[]): string | null {
  const init = call[1] as RequestInit;
  return new Headers(init.headers).get('Idempotency-Key');
}

afterEach(() => {
  vi.unstubAllGlobals();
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
