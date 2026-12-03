import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from '../../api/client';
import { getRecipeVersionCalculation } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

const response = {
  id: 'version-1',
  number: 3,
  status: 'approved',
  batch_volume_l: 23,
  boil_time_min: 60,
  efficiency_pct: 72,
  calc_summary: { og_sg: 1.052, source: 'engine', engine_version: '1.0.0' },
};

describe('getRecipeVersionCalculation', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the version and keeps only the server calculation fields', async () => {
    vi.mocked(client.apiFetch).mockResolvedValue(response);
    const controller = new AbortController();

    await expect(
      getRecipeVersionCalculation('workspace/id', 'version/id', controller.signal),
    ).resolves.toEqual(response);
    expect(client.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%2Fid/recipe-versions/version%2Fid',
      { signal: controller.signal },
    );
  });

  it('rejects an invalid calculation response', async () => {
    vi.mocked(client.apiFetch).mockResolvedValue({ ...response, calc_summary: 'invalid' });

    await expect(getRecipeVersionCalculation('workspace', 'version')).rejects.toThrow(
      'Invalid recipe version response',
    );
  });
});
