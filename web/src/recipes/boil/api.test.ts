import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getRecipeBoilVersion } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

describe('getRecipeBoilVersion', () => {
  beforeEach(() => vi.mocked(apiFetch).mockReset());

  it('uses the workspace-scoped documented version endpoint', async () => {
    const controller = new AbortController();
    vi.mocked(apiFetch).mockResolvedValue({});

    await getRecipeBoilVersion('workspace 1', 'version/1', controller.signal);

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%201/recipe-versions/version%2F1',
      { signal: controller.signal },
    );
  });
});
