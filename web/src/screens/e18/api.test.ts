import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RecipeCompare } from './api';
import { compareRecipeVersions } from './api';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => ({ apiFetch }));

function makeCompare(): RecipeCompare {
  return {
    a: { id: 'v1', recipe_id: 'r1', number: 1 },
    b: { id: 'v2', recipe_id: 'r1', number: 2 },
    fields: [],
    lines: {},
    summary: [],
  };
}

describe('compareRecipeVersions', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('calls the compare endpoint with every id encoded', async () => {
    apiFetch.mockResolvedValueOnce(makeCompare());

    await compareRecipeVersions('ws/1', 'ver 2', 'other&3');

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%2F1/recipe-versions/ver%202/compare/other%263',
      { signal: undefined },
    );
  });

  it('uses the given ids in the path', async () => {
    apiFetch.mockResolvedValueOnce(makeCompare());

    await compareRecipeVersions('workspace-1', 'version-2', 'version-3');

    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/recipe-versions/version-2/compare/version-3',
      { signal: undefined },
    );
  });

  it('passes the signal to apiFetch', async () => {
    apiFetch.mockResolvedValueOnce(makeCompare());
    const controller = new AbortController();

    await compareRecipeVersions('ws', 'a', 'b', controller.signal);

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/recipe-versions/a/compare/b', {
      signal: controller.signal,
    });
  });

  it('returns the result of apiFetch', async () => {
    const expected = makeCompare();
    apiFetch.mockResolvedValueOnce(expected);

    const actual = await compareRecipeVersions('ws', 'a', 'b');

    expect(actual).toBe(expected);
  });
});
