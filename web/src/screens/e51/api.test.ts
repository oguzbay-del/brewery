import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getCalculationExplanation } from './api';

vi.mock('../../api/client');

describe('E51 API', () => {
  beforeEach(() => vi.mocked(apiFetch).mockReset());

  it('encodes both path parameters and forwards the signal and optional metric', async () => {
    const { signal } = new AbortController();
    await getCalculationExplanation('ws 1/2', 'v?1#2', 'og', signal);
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith(
      '/v1/workspaces/ws%201%2F2/recipe-versions/v%3F1%232/calculation-explanation?metric=og',
      { signal },
    );
  });

  it('leaves the server default metric selection intact', async () => {
    await getCalculationExplanation('ws', 'v1');
    expect(apiFetch).toHaveBeenCalledExactlyOnceWith(
      '/v1/workspaces/ws/recipe-versions/v1/calculation-explanation',
      { signal: undefined },
    );
  });
});
