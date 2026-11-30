import test from 'node:test';
import assert from 'node:assert/strict';

import { buildBreadcrumbList } from '../../src/data/breadcrumbs.ts';

test('buildBreadcrumbList returns an empty itemListElement for empty input', () => {
  assert.deepEqual(buildBreadcrumbList([]), {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [],
  });
});

test('buildBreadcrumbList sets @context and @type', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', url: 'https://example.com/' },
  ]);

  assert.equal(result['@context'], 'https://schema.org');
  assert.equal(result['@type'], 'BreadcrumbList');
});

test('buildBreadcrumbList assigns 1-based positions in order', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', url: 'https://example.com/' },
    { name: 'Products', url: 'https://example.com/products' },
    { name: 'Widget', url: 'https://example.com/products/widget' },
  ]);

  assert.deepEqual(
    result.itemListElement.map((entry) => entry.position),
    [1, 2, 3],
  );
});

test('buildBreadcrumbList sets ListItem type for each entry', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', url: 'https://example.com/' },
    { name: 'Products', url: 'https://example.com/products' },
  ]);

  assert.equal(result.itemListElement.length, 2);
  assert.equal(result.itemListElement[0]['@type'], 'ListItem');
  assert.equal(result.itemListElement[1]['@type'], 'ListItem');
});

test('buildBreadcrumbList maps name and url fields for each entry', () => {
  const result = buildBreadcrumbList([
    { name: 'Home', url: 'https://example.com/' },
    { name: 'Products', url: 'https://example.com/products' },
  ]);

  assert.equal(result.itemListElement.length, 2);

  assert.equal(result.itemListElement[0].name, 'Home');
  assert.equal(result.itemListElement[0].item, 'https://example.com/');

  assert.equal(result.itemListElement[1].name, 'Products');
  assert.equal(result.itemListElement[1].item, 'https://example.com/products');
});
