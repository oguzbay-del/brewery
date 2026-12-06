import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { createCipRun, createPackagingRun, listCipRuns } from './api';
import type { CipRunBody, PackagingRunBody } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

interface CapturedRequest {
  url: string;
  init?: RequestInit;
}

const fetchMock = vi.mocked(apiFetch);

function capture(): CapturedRequest[] {
  const captured: CapturedRequest[] = [];
  fetchMock.mockImplementation((url: string, init?: RequestInit) => {
    captured.push({ url, init });
    return Promise.resolve(undefined as never);
  });
  return captured;
}

function headerOf(init: RequestInit | undefined, name: string): string | undefined {
  const headers = (init?.headers ?? {}) as Record<string, string>;
  return headers[name];
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('listCipRuns', () => {
  it('sends a GET request to the workspace CIP runs path', async () => {
    const captured = capture();
    await listCipRuns('ws-1');
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe('/v1/workspaces/ws-1/cip-runs');
    const method = captured[0].init?.method ?? 'GET';
    expect(method.toUpperCase()).toBe('GET');
  });

  it('sends the supported filters as a query string', async () => {
    const captured = capture();
    await listCipRuns('ws-1', {
      target_id: 'vessel-1',
      from: '2026-01-01T00:00:00Z',
      to: '2026-01-02T00:00:00Z',
    });
    expect(captured[0].url).toBe(
      '/v1/workspaces/ws-1/cip-runs?target_id=vessel-1&from=2026-01-01T00%3A00%3A00Z&to=2026-01-02T00%3A00%3A00Z',
    );
  });

  it('forwards the abort signal', async () => {
    const captured = capture();
    const controller = new AbortController();
    await listCipRuns('ws-1', { signal: controller.signal });
    expect(captured[0].init?.signal).toBe(controller.signal);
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
    expect(captured[0].url).toBe('/v1/workspaces/ws-1/cip-runs');
    expect(captured[0].init?.method).toBe('POST');
    expect(captured[0].init?.body).toBe(JSON.stringify(body));
    expect(headerOf(captured[0].init, 'content-type')).toBe('application/json');
    expect(headerOf(captured[0].init, 'idempotency-key')).toBe('key-1');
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
    const key = headerOf(captured[0].init, 'idempotency-key');
    expect(key).toBeTruthy();
    expect(key?.length).toBeGreaterThan(0);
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
    expect(captured[0].url).toBe('/v1/workspaces/ws-1/packaging-runs');
    expect(captured[0].init?.method).toBe('POST');
    expect(captured[0].init?.body).toBe(JSON.stringify(body));
    expect(headerOf(captured[0].init, 'content-type')).toBe('application/json');
    expect(headerOf(captured[0].init, 'idempotency-key')).toBe('key-2');
  });
});
