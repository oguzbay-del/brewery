import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import {
  createYeastHarvest,
  listYeastHarvests,
  type NewYeastHarvest,
  type YeastHarvest,
  type YeastHarvestPage,
} from './api';

vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch: vi.fn(),
}));

const mockedApiFetch = vi.mocked(apiFetch);

const workspaceId = 'ws-1';

function makeHarvest(overrides: Partial<YeastHarvest> = {}): YeastHarvest {
  const base = {
    id: 'harvest-1',
    workspace_id: workspaceId,
    batch_id: 'batch-1',
    strain_id: null as string | null,
    generation: 1,
    amount_ml: 20000,
    viability_pct: null as number | null,
    harvested_at: '2026-01-01T00:00:00Z',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };
  return { ...base, ...overrides };
}

function makePage(overrides: Partial<YeastHarvestPage> = {}): YeastHarvestPage {
  return {
    items: [],
    next_cursor: null,
    ...overrides,
  };
}

const harvestBody: NewYeastHarvest = {
  harvested_at: '2026-01-02T00:00:00Z',
  amount_ml: 250,
  source_generation: 1,
  notes: null,
  viability_pct: 92,
};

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

  it('returns the paging response with null item fields unchanged', async () => {
    const item = makeHarvest({ strain_id: null, viability_pct: null });
    const response = makePage({ items: [item], next_cursor: 'cursor-2' });
    mockedApiFetch.mockResolvedValue(response);

    const result = await listYeastHarvests(workspaceId, { cursor: 'cursor-1', limit: 10 });

    expect(result).toBe(response);
    expect(result.items[0]).toBe(item);
    expect(item.strain_id).toBeNull();
    expect(item.viability_pct).toBeNull();
    expect(item.generation).toBe(1);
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

describe('createYeastHarvest', () => {
  it('posts the harvest body to the batch route and returns the record', async () => {
    const created = makeHarvest({ id: 'harvest-2', generation: 2, amount_ml: 250 });
    mockedApiFetch.mockResolvedValue(created);
    const path = '/v1/workspaces/ws-1/batches/batch-1/yeast-harvests';

    const result = await createYeastHarvest(workspaceId, 'batch-1', harvestBody);

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith(path, {
      method: 'POST',
      body: harvestBody,
      idempotencyKey: expect.any(String) as unknown,
      signal: undefined,
    });
    expect(result).toBe(created);
  });

  it('encodes the workspace id and the batch id', async () => {
    mockedApiFetch.mockResolvedValue(makeHarvest());

    await createYeastHarvest('ws 1/2', 'batch 1/2', harvestBody);

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201%2F2/batches/batch%201%2F2/yeast-harvests',
      {
        method: 'POST',
        body: harvestBody,
        idempotencyKey: expect.any(String) as unknown,
        signal: undefined,
      },
    );
  });

  it('forwards the abort signal', async () => {
    const controller = new AbortController();
    mockedApiFetch.mockResolvedValue(makeHarvest());

    await createYeastHarvest(workspaceId, 'batch-1', harvestBody, {
      signal: controller.signal,
    });

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(mockedApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/batches/batch-1/yeast-harvests',
      {
        method: 'POST',
        body: harvestBody,
        idempotencyKey: expect.any(String) as unknown,
        signal: controller.signal,
      },
    );
  });

  it('propagates an API error such as 422 validation_failed', async () => {
    const error = Object.assign(new Error('HTTP 422 (validation_failed)'), {
      status: 422,
      code: 'validation_failed',
    });
    mockedApiFetch.mockRejectedValue(error);

    await expect(createYeastHarvest(workspaceId, 'batch-1', harvestBody)).rejects.toBe(error);
  });
});
