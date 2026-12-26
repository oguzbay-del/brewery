import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch, type ApiRequestOptions } from '../../api/client';
import { getOperatorToday, type OperatorToday } from './api';

const mockFetch = vi.mocked(apiFetch);

const payload = { date: '2026-12-06', items: [] } as unknown as OperatorToday;

function lastCall(): [string, ApiRequestOptions | undefined] {
  const call = mockFetch.mock.calls.at(-1);
  if (call === undefined) throw new Error('apiFetch was not called');
  return [call[0], call[1]];
}

afterEach(() => {
  mockFetch.mockReset();
});

describe('getOperatorToday', () => {
  it('omits the date query when the caller gives no date', async () => {
    mockFetch.mockResolvedValueOnce(payload);

    await getOperatorToday('ws-1');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [path, options] = lastCall();
    expect(path).toBe('/v1/workspaces/ws-1/today');
    expect(options).toEqual({});
  });

  it('adds the date query when the caller gives a date', async () => {
    mockFetch.mockResolvedValueOnce(payload);

    await getOperatorToday('ws-1', '2026-12-06');

    const [path] = lastCall();
    expect(path).toBe('/v1/workspaces/ws-1/today?date=2026-12-06');
  });

  it('encodes the workspace id in the path', async () => {
    mockFetch.mockResolvedValueOnce(payload);

    await getOperatorToday('ws/1 & ü', '2026-12-06');

    const [path] = lastCall();
    expect(path).toBe('/v1/workspaces/ws%2F1%20%26%20%C3%BC/today?date=2026-12-06');
  });

  it('returns the server response without a change', async () => {
    mockFetch.mockResolvedValueOnce(payload);

    const result = await getOperatorToday('ws-1', '2026-12-06');

    expect(result).toBe(payload);
  });

  it('forwards the abort signal', async () => {
    mockFetch.mockResolvedValueOnce(payload);
    const controller = new AbortController();

    await getOperatorToday('ws-1', '2026-12-06', controller.signal);

    const [, options] = lastCall();
    expect(options?.signal).toBe(controller.signal);
  });

  it('propagates a 403 error from the client', async () => {
    const error = Object.assign(new Error('HTTP 403 (entitlement_required)'), { status: 403 });
    mockFetch.mockImplementationOnce(() => Promise.reject(error));

    await expect(getOperatorToday('ws-1', '2026-12-06')).rejects.toBe(error);
  });
});
