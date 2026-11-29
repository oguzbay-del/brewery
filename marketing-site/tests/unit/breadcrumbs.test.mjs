import test from 'node:test';
import assert from 'node:assert/strict';

import { buildBreadcrumbList } from '../../src/data/breadcrumbs.ts';

test('buildBreadcrumbList returns an empty array for empty input', () => {
  assert.deepEqual(buildBreadcrumbList([]), []);
});

test('buildBreadcrumbList sets @context and @type', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', item: 'https://example.com/' },
  ]);

  assert.equal(result['@context'], 'https://schema.org');
  assert.equal(result['@type'], 'BreadcrumbList');
});

test('buildBreadcrumbList assigns 1-based positions in order', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', item: 'https://example.com/' },
    { name: 'Products', item: 'https://example.com/products' },
    { name: 'Widget', item: 'https://example.com/products/widget' },
  ]);

  assert.deepEqual(
    result.itemListElement.map((entry) => entry.position),
    [1, 2, 3],
  );
});

test('buildBreadcrumbList preserves name and item fields for each entry', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', item: 'https://example.com/' },
    { name: 'Products', item: 'https://example.com/products' },
  ]);

  assert.equal(result.itemListElement.length, 2);

  assert.equal(result.itemListElement[0].name, 'Home');
  assert.equal(result.itemListElement[0].item, 'https://example.com/');

  assert.equal(result.itemListElement[1].name, 'Products');
  assert.equal(result.itemListElement[1].item, 'https://example.com/products');
});
