import { afterEach, describe, expect, it, vi } from 'vitest';

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ apiFetch: apiFetchMock }));

import { apiFetch } from '../../api/client';
import {
  calculateRecipeDraft,
  createRecipe,
  updateRecipeDraft,
  type NewRecipe,
  type VersionInput,
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(apiFetch).mockReset();
});

describe('recipe draft API', () => {
  it('creates a recipe with the required idempotency key and abort signal', async () => {
    const controller = new AbortController();
    const payload: NewRecipe = { name: 'Test recipe', version: { kind: 'all_grain' } };
    vi.mocked(apiFetch).mockResolvedValue({});

    await createRecipe('workspace / one', payload, 'key-1', controller.signal);

    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/workspace%20%2F%20one/recipes', {
      method: 'POST',
      body: payload,
      idempotencyKey: 'key-1',
      signal: controller.signal,
    });
  });

  it('uses merge-patch content type and the current ETag for a draft update', async () => {
    const controller = new AbortController();
    const patch: VersionInput = { target_og_sg: 1.055 };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('{"version":2}', {
        status: 200,
        headers: { etag: '"version-2"' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await updateRecipeDraft(
      'workspace-1',
      'version-1',
      patch,
      '"version-1"',
      controller.signal,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/recipe-versions/version-1',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        headers: expect.objectContaining({
          Accept: 'application/json',
          'Content-Type': 'application/merge-patch+json',
          'If-Match': '"version-1"',
        }),
        body: JSON.stringify(patch),
        signal: controller.signal,
      }),
    );
    expect(result).toEqual({ body: { version: 2 }, etag: '"version-2"' });
  });

  it('preserves the server stale-version error for a 412 response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: 'version_mismatch',
            status: 412,
            title: 'Version mismatch',
            type: 'about:blank',
          }),
          { status: 412, headers: { 'content-type': 'application/problem+json' } },
        ),
      ),
    );

    await expect(
      updateRecipeDraft('workspace-1', 'version-1', { target_og_sg: 1.055 }, '"version-1"'),
    ).rejects.toMatchObject({ status: 412 });
  });

  it('requests calculation from the server without a client calculation', async () => {
    const controller = new AbortController();
    const summary = { og_sg: 1.055, source: 'engine' };
    vi.mocked(apiFetch).mockResolvedValue(summary);

    await expect(calculateRecipeDraft('workspace-1', 'version-1', controller.signal)).resolves.toBe(
      summary,
    );
    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/recipe-versions/version-1/calculate',
      { method: 'POST', signal: controller.signal },
    );
  });
});
