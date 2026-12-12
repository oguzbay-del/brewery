import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import {
  getRecipeStyleValues,
  getStyle,
  isAccessError,
  listGuideStyles,
  listStyleGuides,
} from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('loads all style guide and style pages with encoded paths', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch)
    .mockResolvedValueOnce({ items: [{ id: 'g1', name: 'A' }], next_cursor: 'next' })
    .mockResolvedValueOnce({ items: [{ id: 'g2', name: 'B' }], next_cursor: null })
    .mockResolvedValueOnce({
      items: [{ id: 's1', guide_id: 'guide/1', name: 'Style' }],
      next_cursor: null,
    });

  await expect(listStyleGuides('ws / 1', signal)).resolves.toHaveLength(2);
  await listGuideStyles('ws / 1', 'guide/1', signal);

  expect(apiFetch).toHaveBeenNthCalledWith(
    1,
    '/v1/workspaces/ws%20%2F%201/style-guides?limit=200',
    { signal },
  );
  expect(apiFetch).toHaveBeenNthCalledWith(
    2,
    '/v1/workspaces/ws%20%2F%201/style-guides?limit=200&cursor=next',
    { signal },
  );
  expect(apiFetch).toHaveBeenNthCalledWith(
    3,
    '/v1/workspaces/ws%20%2F%201/style-guides/guide%2F1/styles?limit=200',
    { signal },
  );
});

it('reads a style and a server calculation summary', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch)
    .mockResolvedValueOnce({ id: 'style/1', guide_id: 'g1', name: 'Pale' })
    .mockResolvedValueOnce({
      calc_summary: { og_sg: 1.052, fg_sg: 1.012, ibu: 38, color_srm: 7, abv_pct: 5.4 },
    });

  await expect(getStyle('ws', 'style/1', signal)).resolves.toMatchObject({ id: 'style/1' });
  await expect(getRecipeStyleValues('ws', 'version/1', signal)).resolves.toMatchObject({
    og_sg: 1.052,
  });

  expect(apiFetch).toHaveBeenNthCalledWith(1, '/v1/workspaces/ws/styles/style%2F1', { signal });
  expect(apiFetch).toHaveBeenNthCalledWith(2, '/v1/workspaces/ws/recipe-versions/version%2F1', {
    signal,
  });
});

it('rejects a recipe without a calculation summary', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ calc_summary: null });
  await expect(getRecipeStyleValues('ws', 'version', new AbortController().signal)).rejects.toThrow(
    'Recipe calculation summary is unavailable',
  );
});

it('rejects a page response with an invalid item', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ items: [{ id: 1 }], next_cursor: null });
  await expect(listStyleGuides('ws', new AbortController().signal)).rejects.toThrow(
    'Invalid page response',
  );
});

it('rejects a page response with an invalid cursor', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: 7 });
  await expect(listStyleGuides('ws', new AbortController().signal)).rejects.toThrow(
    'Invalid page response',
  );
});

it('rejects an invalid style response', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ id: 'style/1', name: 'Pale' });
  await expect(getStyle('ws', 'style/1', new AbortController().signal)).rejects.toThrow(
    'Invalid style response',
  );
});

it('rejects a calculation summary with a non-numeric value', async () => {
  vi.mocked(apiFetch).mockResolvedValue({
    calc_summary: { og_sg: '1.052', fg_sg: 1.012, ibu: 38, color_srm: 7, abv_pct: 5.4 },
  });
  await expect(getRecipeStyleValues('ws', 'version', new AbortController().signal)).rejects.toThrow(
    'Invalid recipe calculation summary',
  );
});

it('classifies only authentication and authorization errors as access errors', () => {
  expect(isAccessError(new ApiError(401, null))).toBe(true);
  expect(isAccessError(new ApiError(403, null))).toBe(true);
  expect(isAccessError(new ApiError(500, null))).toBe(false);
});
