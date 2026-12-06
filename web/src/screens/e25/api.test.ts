import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { listYeastHarvests, type YeastHarvestPage } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

const mockedApiFetch = vi.mocked(apiFetch);

const workspaceId = 'ws-1';

function makePage(overrides: Record<string, unknown> = {}): YeastHarvestPage {
  return {
    items: [],
    next_cursor: null,
    ...overrides,
  } as unknown as YeastHarvestPage;
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('listYeastHarvests', () => {
  it('calls the yeast harvests route without a query string when no filter is set', async () => {
    mockedApiFetch.mockResolvedValue(makePage());

    await listYeastHarvests(workspaceId);

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/yeast-harvests', {
      signal: undefined,
    });
  });

  it('encodes the workspace id and the supported filters and paging parameters', async () => {
    mockedApiFetch.mockResolvedValue(makePage());

    await listYeastHarvests('ws 1/2', {
      strain_id: 'strain-1',
      limit: 25,
      cursor: 'cursor-2',
    });

    const query = new URLSearchParams({
      strain_id: 'strain-1',
      limit: '25',
      cursor: 'cursor-2',
    });
    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith(
      `/v1/workspaces/ws%201%2F2/yeast-harvests?${query.toString()}`,
      { signal: undefined },
    );
  });

  it('omits the filters that the caller does not set', async () => {
    mockedApiFetch.mockResolvedValue(makePage());

    await listYeastHarvests(workspaceId, { limit: 10 });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/yeast-harvests?limit=10', {
      signal: undefined,
    });
  });

  it('forwards the abort signal', async () => {
    const controller = new AbortController();
    mockedApiFetch.mockResolvedValue(makePage());

    await listYeastHarvests(workspaceId, { signal: controller.signal });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/yeast-harvests', {
      signal: controller.signal,
    });
  });

  it('returns the paging response with null fields unchanged', async () => {
    const item = {
      id: 'harvest-1',
      strain_id: null,
      generation: null,
      viability_pct: null,
    };
    const response = {
      items: [item],
      next_cursor: 'cursor-2',
    } as unknown as YeastHarvestPage;
    mockedApiFetch.mockResolvedValue(response);

    const result = await listYeastHarvests(workspaceId, { cursor: 'cursor-1', limit: 10 });

    expect(result).toBe(response);
    expect(item.strain_id).toBeNull();
    expect(item.generation).toBeNull();
    expect(item.viability_pct).toBeNull();
  });

  it('propagates an API error such as 403 module_disabled', async () => {
    const error = Object.assign(new Error('HTTP 403 (module_disabled)'), {
      status: 403,
      code: 'module_disabled',
    });
    mockedApiFetch.mockRejectedValue(error);

    await expect(listYeastHarvests(workspaceId)).rejects.toBe(error);
  });
});
