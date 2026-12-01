import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../api/client';
import { listRecipeWizardOptions } from './api';

afterEach(() => {
  vi.clearAllMocks();
});

describe('recipe wizard API options', () => {
  it('loads equipment, style guides, and styles from the workspace contract endpoints', async () => {
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({ items: [{ id: 'equipment-1' }], next_cursor: null })
      .mockResolvedValueOnce({ items: [{ id: 'guide-1' }], next_cursor: null })
      .mockResolvedValueOnce({ items: [{ id: 'style-1' }], next_cursor: null });
    const controller = new AbortController();

    const result = await listRecipeWizardOptions('workspace 1', controller.signal);

    expect(result).toEqual({
      equipment: [{ id: 'equipment-1' }],
      styleGuides: [{ id: 'guide-1' }],
      styles: [{ id: 'style-1' }],
    });
    expect(apiFetch).toHaveBeenNthCalledWith(
      1,
      '/v1/workspaces/workspace%201/equipment?limit=200&sort=name',
      { signal: controller.signal },
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      2,
      '/v1/workspaces/workspace%201/style-guides?limit=200&sort=name',
      { signal: controller.signal },
    );
    expect(apiFetch).toHaveBeenNthCalledWith(
      3,
      '/v1/workspaces/workspace%201/styles?limit=200&sort=name',
      { signal: controller.signal },
    );
  });

  it('continues through every result page', async () => {
    vi.mocked(apiFetch)
      .mockResolvedValueOnce({ items: [{ id: 'equipment-1' }], next_cursor: 'next-page' })
      .mockResolvedValueOnce({ items: [], next_cursor: null })
      .mockResolvedValueOnce({ items: [{ id: 'guide-1' }], next_cursor: null })
      .mockResolvedValueOnce({ items: [{ id: 'style-1' }], next_cursor: null });

    await listRecipeWizardOptions('workspace-1', new AbortController().signal);

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-1/equipment?limit=200&sort=name&cursor=next-page',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});
