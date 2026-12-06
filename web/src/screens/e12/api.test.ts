import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateWater,
  listWaterProfiles,
  type WaterCalculateRequest,
  type WaterCalculateResponse,
  type WaterProfileList,
} from './api';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => ({ apiFetch }));

beforeEach(() => {
  apiFetch.mockReset();
});

describe('listWaterProfiles', () => {
  it('calls the water-profiles route and returns the apiFetch result', async () => {
    const result = { water_profiles: [] } as unknown as WaterProfileList;
    apiFetch.mockResolvedValue(result);

    const signal = new AbortController().signal;

    await expect(listWaterProfiles('workspace-1', signal)).resolves.toBe(result);

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace-1/water-profiles', {
      signal,
    });
  });

  it('encodes the workspace id in the route', async () => {
    apiFetch.mockResolvedValue({} as unknown as WaterProfileList);

    await listWaterProfiles('ws 1/2');

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201%2F2/water-profiles', {
      signal: undefined,
    });
  });
});

describe('calculateWater', () => {
  const request: WaterCalculateRequest = {
    kind: 'mash',
    waters: [{ amount_l: 20, ph: 7.2, ions: { ca: 60 } }],
    salts: [{ salt: 'gypsum', amount_g: 3, usage: 'mash' }],
  };

  it('POSTs the request body to the water-calculate route and returns the apiFetch result', async () => {
    const result = { water_ph: 5.4 } as unknown as WaterCalculateResponse;
    apiFetch.mockResolvedValue(result);

    const signal = new AbortController().signal;

    await expect(calculateWater('workspace-1', request, signal)).resolves.toBe(result);

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace-1/tools/water-calculate', {
      method: 'POST',
      body: request,
      signal,
    });
  });

  it('encodes the workspace id in the route', async () => {
    apiFetch.mockResolvedValue({} as unknown as WaterCalculateResponse);

    await calculateWater('ws 1/2', request);

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201%2F2/tools/water-calculate', {
      method: 'POST',
      body: request,
      signal: undefined,
    });
  });
});
