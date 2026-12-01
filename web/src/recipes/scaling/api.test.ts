import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getRecipeVersion, previewRecipeScale } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('reads an encoded recipe version with the request signal', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({ batch_volume_l: 20 });

  await getRecipeVersion('ws / 1', 'version/1', signal);

  expect(apiFetch).toHaveBeenCalledWith(
    '/v1/workspaces/ws%20%2F%201/recipe-versions/version%2F1',
    { signal },
  );
});

it('posts only the target volume for a scale preview', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({ factor: 2, batch_volume_l: 40 });

  await previewRecipeScale('ws / 1', 'version/1', { batch_volume_l: 40 }, signal);

  expect(apiFetch).toHaveBeenCalledWith(
    '/v1/workspaces/ws%20%2F%201/recipe-versions/version%2F1/scale',
    {
      method: 'POST',
      body: { batch_volume_l: 40 },
      signal,
    },
  );
});
