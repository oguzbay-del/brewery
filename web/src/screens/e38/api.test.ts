import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import {
  getStyleFit,
  listGuideStyles,
  listStyleMappings,
  type StyleFit,
  type StyleMappingPage,
  type StylePage,
} from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

const mockApiFetch = vi.mocked(apiFetch as unknown as (...args: unknown[]) => Promise<unknown>);

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('listGuideStyles', () => {
  it('calls the styles path of the guide and passes the signal', async () => {
    const page = { items: [] } as unknown as StylePage;
    mockApiFetch.mockResolvedValueOnce(page);
    const controller = new AbortController();

    await listGuideStyles('ws-1', 'guide-1', controller.signal);

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/style-guides/guide-1/styles?limit=200',
      { signal: controller.signal },
    );
  });

  it('returns the apiFetch result', async () => {
    const page = { items: [{ id: 'style-1' }] } as unknown as StylePage;
    mockApiFetch.mockResolvedValueOnce(page);

    const result = await listGuideStyles('ws-1', 'guide-1');

    expect(result).toBe(page);
  });

  it('encodes the workspace id and the guide id', async () => {
    mockApiFetch.mockResolvedValueOnce({ items: [] } as unknown as StylePage);

    await listGuideStyles('ws 1', 'guide/1');

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/style-guides/guide%2F1/styles?limit=200',
      { signal: undefined },
    );
  });
});

describe('listStyleMappings', () => {
  it('calls style-mappings with the query parameters from its arguments', async () => {
    const page = { items: [] } as unknown as StyleMappingPage;
    mockApiFetch.mockResolvedValueOnce(page);
    const controller = new AbortController();

    await listStyleMappings('ws-1', 'from-1', 'to-1', controller.signal);

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/style-mappings?from_guide_id=from-1&to_guide_id=to-1&limit=200',
      { signal: controller.signal },
    );
  });

  it('returns the apiFetch result', async () => {
    const page = { items: [{ id: 'mapping-1' }] } as unknown as StyleMappingPage;
    mockApiFetch.mockResolvedValueOnce(page);

    const result = await listStyleMappings('ws-1', 'from-1', 'to-1');

    expect(result).toBe(page);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/style-mappings?from_guide_id=from-1&to_guide_id=to-1&limit=200',
      { signal: undefined },
    );
  });

  it('encodes the workspace id and the guide ids', async () => {
    mockApiFetch.mockResolvedValueOnce({ items: [] } as unknown as StyleMappingPage);

    await listStyleMappings('ws 1', 'from 1', 'to&1');

    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/style-mappings?from_guide_id=from+1&to_guide_id=to%261&limit=200',
      { signal: undefined },
    );
  });
});

describe('getStyleFit', () => {
  const fit: StyleFit = {
    metrics: [],
    overall_within_count: 0,
    recipe_version_id: 'version-1',
    style_id: 'style-1',
  };

  it('getStyleFit reads the encoded recipe style-fit path', async () => {
    mockApiFetch.mockResolvedValueOnce(fit);
    const controller = new AbortController();

    await getStyleFit('ws 1', 'recipe/1', 'style&1', controller.signal);

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%201/recipes/recipe%2F1/style-fit?style_id=style%261',
      { signal: controller.signal },
    );
  });

  it('getStyleFit returns the server response unchanged', async () => {
    mockApiFetch.mockResolvedValueOnce(fit);

    const result = await getStyleFit('ws-1', 'recipe-1', 'style-1');

    expect(result).toBe(fit);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/recipes/recipe-1/style-fit?style_id=style-1',
      { signal: undefined },
    );
  });

  it('getStyleFit propagates a 404 ApiError', async () => {
    const error = new ApiError(404, null, 'req-1');
    mockApiFetch.mockRejectedValueOnce(error);

    await expect(getStyleFit('ws-1', 'recipe-1', 'style-1')).rejects.toBe(error);
  });
});
