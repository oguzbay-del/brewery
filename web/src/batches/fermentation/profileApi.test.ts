import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => request);

import { loadTargetSegments } from './profileApi';

beforeEach(() => request.apiFetch.mockReset());

describe('loadTargetSegments', () => {
  it('reads the batch, its steps and its recipe version and places the profile', async () => {
    const signal = new AbortController().signal;
    request.apiFetch.mockImplementation(async (path = '') => {
      if (path.endsWith('/steps')) {
        return {
          items: [{ kind: 'ferment', actual_start_at: '2026-12-02T00:00:00.000Z' }],
        };
      }
      if (path.includes('/recipe-versions/')) {
        return { fermentation_snapshot: { steps: [{ name: 'Primary', days: 7, temp_c: 18 }] } };
      }
      return { id: 'batch/1', recipe_version_id: 'version-1', started_at: '2026-12-01T00:00:00Z' };
    });

    const segments = await loadTargetSegments('ws/1', 'batch/1', signal);

    expect(request.apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%2F1/batches/batch%2F1', {
      signal,
    });
    expect(request.apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%2F1/batches/batch%2F1/steps', {
      signal,
    });
    expect(request.apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%2F1/recipe-versions/version-1',
      { signal },
    );
    expect(segments).toEqual([
      {
        name: 'Primary',
        fromMs: Date.parse('2026-12-02T00:00:00.000Z'),
        toMs: Date.parse('2026-12-09T00:00:00.000Z'),
        tempC: 18,
      },
    ]);
  });

  it('gives no segment when the version has no profile', async () => {
    request.apiFetch.mockImplementation(async (path = '') =>
      path.endsWith('/steps')
        ? { items: [] }
        : path.includes('/recipe-versions/')
          ? { fermentation_snapshot: null }
          : { recipe_version_id: 'v', started_at: null },
    );
    await expect(loadTargetSegments('ws', 'b')).resolves.toEqual([]);
  });
});
