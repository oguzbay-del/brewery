import { afterEach, expect, it, vi } from 'vitest';
import { listShoppingItems } from './shoppingListApi';
afterEach(() => vi.unstubAllGlobals());
it('requests the workspace shopping list with an encoded cursor and abort signal', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ items: [], next_cursor: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  await listShoppingItems('workspace/one', 'cursor/a', controller.signal);
  const url = new URL(String(fetchMock.mock.calls[0]?.[0]), 'http://localhost');
  expect(url.pathname).toBe('/v1/workspaces/workspace%2Fone/shopping-list');
  expect(url.searchParams.get('cursor')).toBe('cursor/a');
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ signal: controller.signal });
});
