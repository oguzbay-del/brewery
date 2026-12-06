import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../../api/client';
import { createWaterProfile, type WaterProfile, type WaterProfileCreate } from './api';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

interface CreateWaterProfileInit {
  method: string;
  body: WaterProfileCreate;
  idempotencyKey: string;
}

type CreateWaterProfileCall = [path: string, init: CreateWaterProfileInit];

const mockedApiFetch = vi.mocked(apiFetch);

const profile = { id: 'wp-1' } as unknown as WaterProfile;
const body = { name: 'Test water' } as unknown as WaterProfileCreate;

function createCalls(): CreateWaterProfileCall[] {
  return mockedApiFetch.mock.calls as unknown as CreateWaterProfileCall[];
}

describe('createWaterProfile', () => {
  beforeEach(() => {
    mockedApiFetch.mockReset();
    mockedApiFetch.mockResolvedValue(profile);
  });

  it('posts to the workspace water-profiles endpoint with the encoded workspace id', async () => {
    await createWaterProfile('ws 1', body, 'idem-1');

    expect(mockedApiFetch).toHaveBeenCalledTimes(1);
    expect(createCalls()[0]?.[0]).toBe('/v1/workspaces/ws%201/water-profiles');
  });

  it('passes the body and the idempotency key to apiFetch', async () => {
    await createWaterProfile('ws-1', body, 'idem-2');

    expect(mockedApiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/water-profiles', {
      method: 'POST',
      body,
      idempotencyKey: 'idem-2',
    });
  });

  it('returns the apiFetch result', async () => {
    const result = await createWaterProfile('ws-1', body, 'idem-3');

    expect(result).toBe(profile);
  });
});
