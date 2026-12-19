import { describe, expect, it } from 'vitest';
import { readHashRoute } from './routes';
import { matchScreenRoute } from './screenRoutes';
import {
  CONNECTED_APPS_HASH,
  fermentationHash,
  INVENTORY_HASH,
  NEW_ALTERNATIVE_RECIPE_HASH,
  NEW_RECIPE_HASH,
  PRODUCTION_BOARD_HASH,
  SEARCH_HASH,
  searchHitHash,
  startBatchHash,
  STOCK_RECEIVING_HASH,
  STYLE_GUIDE_COMPARE_HASH,
} from './screenLinks';

describe('screen links', () => {
  it.each([
    [NEW_RECIPE_HASH, 'E01'],
    [NEW_ALTERNATIVE_RECIPE_HASH, 'E33'],
    [fermentationHash('b 1'), 'E06'],
    [INVENTORY_HASH, 'E07'],
    [CONNECTED_APPS_HASH, 'E08'],
    [PRODUCTION_BOARD_HASH, 'E09'],
    [STOCK_RECEIVING_HASH, 'E31'],
    [SEARCH_HASH, 'E36'],
    [STYLE_GUIDE_COMPARE_HASH, 'E38'],
    [startBatchHash('r/1'), 'E46'],
  ])('%s opens %s', (hash, key) => {
    expect(matchScreenRoute(hash)?.route.key).toBe(key);
  });

  it('encodes the path parameters', () => {
    expect(matchScreenRoute(fermentationHash('b/1'))?.params).toEqual({ batchId: 'b/1' });
    expect(matchScreenRoute(startBatchHash('r/1'))?.params).toEqual({ recipeId: 'r/1' });
  });

  it('highlights no navigation entry on a screen route, as before', () => {
    expect(readHashRoute(INVENTORY_HASH)).toBe('/');
    expect(readHashRoute(PRODUCTION_BOARD_HASH)).toBe('/');
    expect(readHashRoute('#/stock')).toBe('/stock');
  });

  it('opens the route of a search hit', () => {
    expect(searchHitHash({ type: 'recipe', id: 'r1' })).toBe('#/recipes/r1');
    expect(searchHitHash({ type: 'batch', id: 'b1' })).toBe('#/batches');
    expect(searchHitHash({ type: 'ingredient', id: 'i1' })).toBe(INVENTORY_HASH);
    expect(searchHitHash({ type: 'stock', id: 's1' })).toBe(INVENTORY_HASH);
  });
});
