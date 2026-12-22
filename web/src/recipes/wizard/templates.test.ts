import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../api/client';
import { copyRecipeTemplate, listRecipeTemplates } from './templates';

afterEach(() => {
  vi.clearAllMocks();
});

describe('recipe template API', () => {
  it('lists templates with the search text and the cursor', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    const controller = new AbortController();

    await listRecipeTemplates('workspace 1', { q: '  saint ', cursor: 'c1' }, controller.signal);

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%201/recipe-templates?limit=50&sort=name&q=saint&cursor=c1',
      { signal: controller.signal },
    );
  });

  it('leaves out an empty search', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });

    await listRecipeTemplates('w1', { q: '   ' });

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/w1/recipe-templates?limit=50&sort=name', {
      signal: undefined,
    });
  });

  it('copies a template with an idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ id: 'r1' });

    const recipe = await copyRecipeTemplate('w1', 't/1', 'key-1');

    expect(recipe).toEqual({ id: 'r1' });
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/w1/recipe-templates/t%2F1/copy', {
      method: 'POST',
      body: {},
      idempotencyKey: 'key-1',
      signal: undefined,
    });
  });
});
