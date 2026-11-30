import test from 'node:test';
import assert from 'node:assert/strict';

import { features } from '../../src/data/features.ts';
import { featurePhoto } from '../../src/data/photos.ts';

const slugOf = (feature) =>
  typeof feature === 'string' ? feature : (feature.slug ?? feature.id);

const slugs = features.map(slugOf);

test('featurePhoto is exported as a function', () => {
  assert.equal(typeof featurePhoto, 'function');
});

test('features list is not empty', () => {
  assert.ok(slugs.length > 0, 'expected at least one feature');
});

for (const slug of slugs) {
  test(`featurePhoto returns a non-empty key for "${slug}"`, () => {
    assert.equal(typeof slug, 'string');
    assert.ok(slug.trim().length > 0, 'feature slug must not be empty');

    const key = featurePhoto(slug);

    assert.equal(typeof key, 'string');
    assert.ok(key.trim().length > 0, `expected a photo key for "${slug}"`);
  });
}
