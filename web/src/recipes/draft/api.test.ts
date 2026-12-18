import { afterEach, describe, expect, it, vi } from 'vitest';

const { apiFetchMock, apiFetchResponseMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
  apiFetchResponseMock: vi.fn(),
}));
vi.mock('../../api/client', () => ({
  apiFetch: apiFetchMock,
  apiFetchResponse: apiFetchResponseMock,
  newUuid: () => 'uuid-1',
}));

import { apiFetch, apiFetchResponse } from '../../api/client';
import { StaleVersionError } from '../../api/errors';
import {
  calculateRecipeDraft,
  createRecipe,
  updateRecipeDraft,
  type NewRecipe,
  type VersionInput,
} from './api';

afterEach(() => {
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetchResponse).mockReset();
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
    vi.mocked(apiFetchResponse).mockResolvedValue(
      new Response('{"version":2}', {
        status: 200,
        headers: { etag: '"version-2"' },
      }),
    );

    const result = await updateRecipeDraft(
      'workspace-1',
      'version-1',
      patch,
      '"version-1"',
      controller.signal,
    );

    expect(apiFetchResponse).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/recipe-versions/version-1',
      {
        method: 'PATCH',
        body: patch,
        contentType: 'application/merge-patch+json',
        ifMatch: '"version-1"',
        signal: controller.signal,
      },
    );
    expect(result).toEqual({ body: { version: 2 }, etag: '"version-2"' });
  });

  it('preserves the server stale-version error for a 412 response', async () => {
    const stale = new StaleVersionError(412, {
      code: 'version_mismatch',
      status: 412,
      title: 'Version mismatch',
      type: 'about:blank',
    });
    vi.mocked(apiFetchResponse).mockRejectedValue(stale);

    await expect(
      updateRecipeDraft('workspace-1', 'version-1', { target_og_sg: 1.055 }, '"version-1"'),
    ).rejects.toBe(stale);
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
