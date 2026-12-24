import { describe, expect, it } from 'vitest';
import { readHashRoute } from './routes';
import { matchScreenRoute } from './screenRoutes';
import {
  batchDeviationsHash,
  boilHash,
  batchDeviationsHash,
  CONNECTED_APPS_HASH,
  containerLabelHash,
  explanationHash,
  fermentationHash,
  INVENTORY_HASH,
  lotTraceabilityHash,
  NEW_ALTERNATIVE_RECIPE_HASH,
  NEW_RECIPE_HASH,
  PRODUCTION_BOARD_HASH,
  paperTransferHash,
  qualityHash,
  recipeCompareHash,
  recipeHash,
  SEARCH_HASH,
  searchHitHash,
  scaleHash,
  startBatchHash,
  STOCK_RECEIVING_HASH,
  STYLE_GUIDE_COMPARE_HASH,
  vesselCipHash,
  vesselHash,
  waterHash,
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

describe('screen link hash builders', () => {
  it('recipeHash encodes special characters', () => {
    expect(recipeHash('a/b c')).toBe('#/recipes/a%2Fb%20c');
  });

  it('vesselHash encodes special characters', () => {
    expect(vesselHash('a/b c')).toBe('#/vessels/a%2Fb%20c');
  });

  it('vesselCipHash encodes special characters', () => {
    expect(vesselCipHash('a/b c')).toBe('#/production/cip?vessel=a%2Fb%20c');
  });

  it('containerLabelHash encodes special characters', () => {
    expect(containerLabelHash('a/b c')).toBe('#/containers/a%2Fb%20c/label');
  });

  it('qualityHash encodes special characters', () => {
    expect(qualityHash('a/b c')).toBe('#/batches/a%2Fb%20c/quality');
  });

  it('scaleHash encodes special characters', () => {
    expect(scaleHash('a/b c')).toBe('#/recipes/a%2Fb%20c/scale');
  });

  it('waterHash encodes special characters', () => {
    expect(waterHash('a/b c')).toBe('#/recipes/a%2Fb%20c/water');
  });

  it('boilHash encodes special characters', () => {
    expect(boilHash('a/b c')).toBe('#/recipes/a%2Fb%20c/boil');
  });

  it('paperTransferHash encodes special characters', () => {
    expect(paperTransferHash('a/b c')).toBe('#/batches/a%2Fb%20c/paper');
  });

  it('batchDeviationsHash encodes special characters', () => {
    expect(batchDeviationsHash('a/b c')).toBe('#/batches/a%2Fb%20c/deviations');
  });

  it('lotTraceabilityHash encodes special characters', () => {
    expect(lotTraceabilityHash('a/b c', 'd&e')).toBe('#/lots/a%2Fb%20c/traceability?name=d%26e');
  });

  it('explanationHash encodes special characters', () => {
    expect(explanationHash('a/b c')).toBe('#/recipes/a%2Fb%20c/explanation');
  });

  it('recipeCompareHash encodes special characters', () => {
    expect(recipeCompareHash('a/b', 'c d')).toBe(
      '#/recipes/compare?versionId=a%2Fb&otherVersionId=c%20d',
    );
  });
});
