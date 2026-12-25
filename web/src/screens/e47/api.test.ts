import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../../api/client';
import { getRecipeVersion, saveScaled, scaleRecipeVersion } from './api';
import { updateRecipeDraft } from '../../recipes/draft/api';
import type { RecipeVersionLines, ScaleBody, ScaledRecipe } from './api';

vi.mock('../../recipes/draft/api', () => ({ updateRecipeDraft: vi.fn() }));
vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

const apiFetchMock = vi.mocked(apiFetch);

const workspaceId = 'workspace one/1';
const versionId = 'version one/2';
const versionPath = '/v1/workspaces/workspace%20one%2F1/recipe-versions/version%20one%2F2';
const scalePath = `${versionPath}/scale`;

const version: RecipeVersionLines = {
  batch_volume_l: 20,
  hops: [{ amount_g: 10 }],
};

const scaled: ScaledRecipe = {
  factor: 2,
  batch_volume_l: 40,
  hops: [{ amount_g: 20 }],
};

const scaleBody = { factor: 2 } as unknown as ScaleBody;

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('getRecipeVersion', () => {
  it('calls the recipe version path with encoded ids', async () => {
    apiFetchMock.mockResolvedValue(version as never);

    await getRecipeVersion(workspaceId, versionId);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith(versionPath, { signal: undefined });
  });

  it('forwards the abort signal', async () => {
    const controller = new AbortController();
    apiFetchMock.mockResolvedValue(version as never);

    await getRecipeVersion(workspaceId, versionId, controller.signal);

    expect(apiFetchMock).toHaveBeenCalledWith(versionPath, { signal: controller.signal });
  });

  it('returns the apiFetch result', async () => {
    apiFetchMock.mockResolvedValue(version as never);

    await expect(getRecipeVersion(workspaceId, versionId)).resolves.toBe(version);
  });
});

describe('scaleRecipeVersion', () => {
  it('posts the scale body to the scale path with encoded ids', async () => {
    apiFetchMock.mockResolvedValue(scaled as never);

    await scaleRecipeVersion(workspaceId, versionId, scaleBody);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith(scalePath, {
      method: 'POST',
      body: scaleBody,
      signal: undefined,
    });
  });

  it('forwards the abort signal', async () => {
    const controller = new AbortController();
    apiFetchMock.mockResolvedValue(scaled as never);

    await scaleRecipeVersion(workspaceId, versionId, scaleBody, controller.signal);

    expect(apiFetchMock).toHaveBeenCalledWith(scalePath, {
      method: 'POST',
      body: scaleBody,
      signal: controller.signal,
    });
  });

  it('returns the apiFetch result', async () => {
    apiFetchMock.mockResolvedValue(scaled as never);

    await expect(scaleRecipeVersion(workspaceId, versionId, scaleBody)).resolves.toBe(scaled);
  });

  it('rejects when the request fails', async () => {
    const error = new Error('scale failed');
    apiFetchMock.mockRejectedValue(error);

    await expect(scaleRecipeVersion(workspaceId, versionId, scaleBody)).rejects.toBe(error);
    expect(apiFetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('saveScaled', () => {
  it('patches amounts by position and the values of the preview, and keeps line ids', async () => {
    vi.mocked(updateRecipeDraft).mockResolvedValue({ body: {}, etag: '"4"' });
    const current = {
      version: { status: 'draft', fermentables: [{ id: 'f1', name: 'Pale', amount_kg: 4 }] },
      etag: '"3"',
    };
    await saveScaled(
      'w',
      'v',
      current,
      {
        factor: 2,
        batch_volume_l: 40,
        boil_volume_l: 46,
        efficiency_pct: null,
        fermentables: [{ name: 'Pale', amount_kg: 8 }],
      },
      'eq-1',
    );
    expect(updateRecipeDraft).toHaveBeenCalledWith(
      'w',
      'v',
      {
        batch_volume_l: 40,
        boil_volume_l: 46,
        fermentables: [{ id: 'f1', name: 'Pale', amount_kg: 8 }],
        equipment_id: 'eq-1',
      },
      '"3"',
    );
  });
});
