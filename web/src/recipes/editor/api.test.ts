import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRecipe, getRecipeVersion, listRecipeVersions } from './api';

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('recipe editor api', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [
      'recipe',
      () => getRecipe('workspace/one', 'recipe/one'),
      '/v1/workspaces/workspace%2Fone/recipes/recipe%2Fone',
    ],
    [
      'version list',
      () => listRecipeVersions('workspace/one', 'recipe/one'),
      '/v1/workspaces/workspace%2Fone/recipes/recipe%2Fone/versions',
    ],
    [
      'version',
      () => getRecipeVersion('workspace/one', 'version/one'),
      '/v1/workspaces/workspace%2Fone/recipe-versions/version%2Fone',
    ],
  ])('reads the %s with the contract path', async (_name, request, path) => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);

    await request();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(path);
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get('Accept')).toBe('application/json');
  });

  it('forwards the abort signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await getRecipeVersion('workspace-1', 'version-1', controller.signal);

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.signal).toBe(controller.signal);
  });
});
