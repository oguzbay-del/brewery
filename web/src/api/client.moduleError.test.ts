import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiFetch, onModuleError } from './client';
import { ApiError } from './errors';

type Listener = Parameters<typeof onModuleError>[0];

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function moduleProblem(code: string): Response {
  return jsonResponse({ code, status: 403 }, 403);
}

function stubFetch(response: Response): void {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
}

describe('onModuleError', () => {
  const cleanups: Array<() => void> = [];

  function subscribe(listener: Listener): () => void {
    const unsubscribe = onModuleError(listener);
    cleanups.push(unsubscribe);
    return unsubscribe;
  }

  afterEach(() => {
    cleanups.splice(0).forEach((unsubscribe) => unsubscribe());
    vi.unstubAllGlobals();
  });

  it('calls the listener with "disabled"', async () => {
    stubFetch(moduleProblem('module_disabled'));

    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('disabled');
  });

  it('calls the listener with "read_only"', async () => {
    stubFetch(moduleProblem('entitlement_required'));

    const listener = vi.fn();
    subscribe(listener);

    const request = { method: 'POST', body: {} };
    const promise = apiFetch('/v1/recipes', request);

    await expect(promise).rejects.toBeInstanceOf(ApiError);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('read_only');
  });

  it('stops calls after unsubscribe', async () => {
    stubFetch(moduleProblem('module_disabled'));

    const listener = vi.fn();
    const unsubscribe = subscribe(listener);

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('ignores non-module errors', async () => {
    const response = jsonResponse({ code: 'not_found', status: 404 }, 404);
    stubFetch(response);

    const listener = vi.fn();
    subscribe(listener);

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);

    expect(listener).not.toHaveBeenCalled();
  });

  it('removes only the unsubscribed listener', async () => {
    stubFetch(moduleProblem('module_disabled'));

    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = subscribe(first);
    subscribe(second);

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    unsubscribeFirst();

    await expect(apiFetch('/v1/recipes')).rejects.toBeInstanceOf(ApiError);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });
});
