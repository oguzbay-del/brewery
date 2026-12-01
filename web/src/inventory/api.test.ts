import { afterEach, expect, it, vi } from 'vitest';
import { getIngredient, getTotals, listIngredients, listLots } from './api';

afterEach(() => vi.unstubAllGlobals());

it('uses the read endpoints and encodes documented filters and cursors', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], warnings: [] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
  vi.stubGlobal('fetch', fetchMock);
  await getTotals('workspace');
  await listLots('workspace', { q: 'pale malt', negative: true, cursor: 'a/b', limit: 25, sort: '-id' });
  await listIngredients('workspace', { kind: 'hop', source: 'library', sort: '-name', include_deleted: false });
  await getIngredient('workspace', 'ingredient');
  const urls = fetchMock.mock.calls.map(([url]: [string]) => new URL(url, 'http://localhost'));
  expect(urls[0]?.pathname).toBe('/v1/workspaces/workspace/stock/totals');
  expect(urls[1]?.pathname).toBe('/v1/workspaces/workspace/stock/lots');
  expect(urls[1]?.searchParams.get('q')).toBe('pale malt');
  expect(urls[1]?.searchParams.get('cursor')).toBe('a/b');
  expect(urls[1]?.searchParams.get('negative')).toBe('true');
  expect(urls[2]?.pathname).toBe('/v1/workspaces/workspace/ingredients');
  expect(urls[2]?.searchParams.get('include_deleted')).toBe('false');
  expect(urls[2]?.searchParams.get('sort')).toBe('-name');
  expect(urls[3]?.pathname).toBe('/v1/workspaces/workspace/ingredients/ingredient');
});
