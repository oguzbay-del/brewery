import { afterEach, expect, it, vi } from 'vitest';
import { listShoppingItems, updateShoppingItem } from './shoppingListApi';
afterEach(() => vi.unstubAllGlobals());
it('requests the workspace shopping list with an encoded cursor and abort signal', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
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

it('sends the checked patch with the item version', async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ id: 'item' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetchMock);
  await updateShoppingItem('workspace/one', 'item/a', true, 7);
  const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(new URL(url, 'http://localhost').pathname).toBe(
    '/v1/workspaces/workspace%2Fone/shopping-list/item%2Fa',
  );
  expect(options.method).toBe('PATCH');
  expect(options.body).toBe(JSON.stringify({ checked: true }));
  const headers = new Headers(options.headers);
  expect(headers.get('If-Match')).toBe('"7"');
  expect(headers.get('Content-Type')).toBe('application/merge-patch+json');
  expect(options.credentials).toBe('include');
});
