import { afterEach, expect, it, vi } from 'vitest';
import {
  getIngredient,
  getTotals,
  listIngredients,
  listIngredientSubstitutes,
  listLots,
} from './api';

afterEach(() => vi.unstubAllGlobals());

it('uses the read endpoints and encodes documented filters and cursors', async () => {
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    const isTotals = String(url).endsWith('/stock/totals');
    return Promise.resolve(
      new Response(
        JSON.stringify(isTotals ? { items: [], warnings: [] } : { items: [], next_cursor: null }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  await getTotals('workspace', controller.signal);
  await listLots('workspace', {
    ingredient_id: 'ingredient-1',
    q: 'pale malt',
    negative: true,
    cursor: 'a/b',
    limit: 25,
    sort: '-id',
  });
  await listIngredients('workspace', {
    kind: 'hop',
    source: 'library',
    q: 'cascade',
    cursor: 'b/c',
    limit: 10,
    sort: '-name',
    updated_since: '2026-11-20T10:00:00Z',
    include_deleted: false,
  });
  await getIngredient('workspace', 'ingredient/1');
  await listIngredientSubstitutes('workspace', 'ingredient/1');

  const urls = fetchMock.mock.calls.map((call) => new URL(String(call[0]), 'http://localhost'));
  expect(urls[0]?.pathname).toBe('/v1/workspaces/workspace/stock/totals');
  expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
    signal: controller.signal,
  });
  expect(urls[1]?.pathname).toBe('/v1/workspaces/workspace/stock/lots');
  expect(urls[1]?.searchParams.get('ingredient_id')).toBe('ingredient-1');
  expect(urls[1]?.searchParams.get('q')).toBe('pale malt');
  expect(urls[1]?.searchParams.get('cursor')).toBe('a/b');
  expect(urls[1]?.searchParams.get('negative')).toBe('true');
  expect(urls[1]?.searchParams.get('limit')).toBe('25');
  expect(urls[1]?.searchParams.get('sort')).toBe('-id');
  expect(urls[2]?.pathname).toBe('/v1/workspaces/workspace/ingredients');
  expect(urls[2]?.searchParams.get('kind')).toBe('hop');
  expect(urls[2]?.searchParams.get('source')).toBe('library');
  expect(urls[2]?.searchParams.get('q')).toBe('cascade');
  expect(urls[2]?.searchParams.get('cursor')).toBe('b/c');
  expect(urls[2]?.searchParams.get('limit')).toBe('10');
  expect(urls[2]?.searchParams.get('include_deleted')).toBe('false');
  expect(urls[2]?.searchParams.get('sort')).toBe('-name');
  expect(urls[2]?.searchParams.get('updated_since')).toBe('2026-11-20T10:00:00Z');
  expect(urls[3]?.pathname).toBe('/v1/workspaces/workspace/ingredients/ingredient%2F1');
  expect(urls[4]?.pathname).toBe('/v1/workspaces/workspace/ingredients/ingredient%2F1/substitutes');
});
