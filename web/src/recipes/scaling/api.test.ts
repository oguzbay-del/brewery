import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getRecipeVersion, previewRecipeScale } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('reads an encoded recipe version with the request signal', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({ batch_volume_l: 20, status: 'draft' });

  await expect(getRecipeVersion('ws / 1', 'version/1', signal)).resolves.toEqual({
    batch_volume_l: 20,
    status: 'draft',
  });

  expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%20%2F%201/recipe-versions/version%2F1', {
    signal,
  });
});

it('posts only the target volume for a scale preview', async () => {
  const signal = new AbortController().signal;
  const response = {
    factor: 2,
    batch_volume_l: 40,
    boil_volume_l: null,
    fermentables: [],
    hops: [],
    yeasts: [],
    miscs: [],
    water_additions: [],
    summary: null,
  };
  vi.mocked(apiFetch).mockResolvedValue(response);

  await expect(
    previewRecipeScale('ws / 1', 'version/1', { batch_volume_l: 40 }, signal),
  ).resolves.toEqual(response);

  expect(apiFetch).toHaveBeenCalledWith(
    '/v1/workspaces/ws%20%2F%201/recipe-versions/version%2F1/scale',
    {
      method: 'POST',
      body: { batch_volume_l: 40 },
      signal,
    },
  );
});

it('rejects an incomplete recipe version response', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ batch_volume_l: 20 });
  await expect(getRecipeVersion('ws', 'version')).rejects.toThrow(
    'Invalid recipe version response',
  );
});

it('rejects malformed scaled lines instead of returning partial data', async () => {
  vi.mocked(apiFetch).mockResolvedValue({
    factor: 2,
    batch_volume_l: 40,
    fermentables: [{ amount_kg: '9' }],
    hops: [],
    yeasts: [],
    miscs: [],
    water_additions: [],
    summary: null,
  });

  await expect(previewRecipeScale('ws', 'version', { batch_volume_l: 40 })).rejects.toThrow(
    'Invalid recipe scale response',
  );
});

it('accepts supported nullable amounts in scaled yeast lines', async () => {
  const response = {
    factor: 2,
    batch_volume_l: 40,
    fermentables: [],
    hops: [],
    yeasts: [{ name: 'US-05', amount_kg: null, packs: 2 }],
    miscs: [],
    water_additions: [],
    summary: null,
  };
  vi.mocked(apiFetch).mockResolvedValue(response);

  await expect(previewRecipeScale('ws', 'version', { batch_volume_l: 40 })).resolves.toEqual(
    response,
  );
});
