import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { createCipRun, createPackagingRun, listCipRuns } from './api';
import type { CipRunBody, PackagingRunBody } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

/**
 * The options type of the API client.
 * The mock keeps the client contract, so a test never uses a raw fetch shape.
 */
type RequestOptions = Parameters<typeof apiFetch>[1];

interface CapturedRequest {
  url: string;
  init: RequestOptions | undefined;
}

const fetchMock = vi.mocked(apiFetch);

function capture(): CapturedRequest[] {
  const captured: CapturedRequest[] = [];
  fetchMock.mockImplementation((path, init) => {
    captured.push({ url: path, init });
    return Promise.resolve(undefined as never);
  });
  return captured;
}

/**
 * Returns the one request that the client sent.
 * The helper fails the test when the client sent no request.
 */
function firstRequest(captured: CapturedRequest[]): CapturedRequest {
  const request = captured[0];
  if (request === undefined) {
    throw new Error('the client sent no request');
  }
  return request;
}

function headerOf(init: RequestOptions | undefined, name: string): string | undefined {
  const headers = init?.headers;
  if (!headers) {
    return undefined;
  }
  return (headers as unknown as Record<string, string>)[name];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('listCipRuns', () => {
  it('sends a GET request to the workspace CIP runs path', async () => {
    const captured = capture();
    await listCipRuns('ws-1');
    expect(captured).toHaveLength(1);
    const request = firstRequest(captured);
    expect(request.url).toBe('/v1/workspaces/ws-1/cip-runs');
    expect((request.init?.method ?? 'GET').toUpperCase()).toBe('GET');
  });

  it('sends the supported filters as a query string', async () => {
    const captured = capture();
    await listCipRuns('ws-1', {
      target_id: 'vessel-1',
      from: '2026-01-01T00:00:00Z',
      to: '2026-01-02T00:00:00Z',
    });
    expect(captured).toHaveLength(1);
    expect(firstRequest(captured).url).toBe(
      '/v1/workspaces/ws-1/cip-runs?target_id=vessel-1&from=2026-01-01T00%3A00%3A00Z&to=2026-01-02T00%3A00%3A00Z',
    );
  });

  it('forwards the abort signal', async () => {
    const captured = capture();
    const controller = new AbortController();
    await listCipRuns('ws-1', { signal: controller.signal });
    expect(captured).toHaveLength(1);
    expect(firstRequest(captured).init?.signal).toBe(controller.signal);
  });
});

describe('createCipRun', () => {
  it('sends a POST request with the body and the idempotency key', async () => {
    const captured = capture();
    const body: CipRunBody = {
      program: 'caustic-rinse',
      result: 'pass',
      started_at: '2026-01-01T00:00:00Z',
      ended_at: '2026-01-01T00:30:00Z',
      target_kind: 'container',
      target_ids: ['c-1'],
    };
    await createCipRun('ws-1', body, { idempotencyKey: 'key-1' });
    expect(captured).toHaveLength(1);
    const request = firstRequest(captured);
    expect(request.url).toBe('/v1/workspaces/ws-1/cip-runs');
    expect(request.init?.method).toBe('POST');
    expect(request.init?.body).toBe(JSON.stringify(body));
    expect(headerOf(request.init, 'content-type')).toBe('application/json');
    expect(headerOf(request.init, 'idempotency-key')).toBe('key-1');
  });

  it('generates an idempotency key when the caller does not pass one', async () => {
    const captured = capture();
    await createCipRun('ws-1', {
      program: 'default',
      result: 'pass',
      started_at: '2026-01-01T00:00:00Z',
      ended_at: '2026-01-01T00:00:00Z',
      target_kind: 'vessel',
      target_ids: ['v-1'],
    });
    expect(captured).toHaveLength(1);
    const key = headerOf(firstRequest(captured).init, 'idempotency-key');
    expect(key).toBeTruthy();
    expect((key ?? '').length).toBeGreaterThan(0);
  });
});

describe('createPackagingRun', () => {
  it('sends a POST request to the workspace packaging runs path', async () => {
    const captured = capture();
    const body: PackagingRunBody = {
      batch_id: 'b-1',
      package_type_id: 'p-1',
      planned_volume: 20,
    };
    await createPackagingRun('ws-1', body, { idempotencyKey: 'key-2' });
    expect(captured).toHaveLength(1);
    const request = firstRequest(captured);
    expect(request.url).toBe('/v1/workspaces/ws-1/packaging-runs');
    expect(request.init?.method).toBe('POST');
    expect(request.init?.body).toBe(JSON.stringify(body));
    expect(headerOf(request.init, 'content-type')).toBe('application/json');
    expect(headerOf(request.init, 'idempotency-key')).toBe('key-2');
  });
});
