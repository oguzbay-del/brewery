import test from 'node:test';
import assert from 'node:assert/strict';

import * as photosData from '../../src/data/photos.ts';

const defaultExport = photosData.default;
const photos =
  photosData.photos ??
  photosData.photoAltTexts ??
  (defaultExport && !Array.isArray(defaultExport)
    ? defaultExport.photos ?? defaultExport.photoAltTexts
    : defaultExport);
const featurePhoto =
  photosData.featurePhoto ??
  (defaultExport && typeof defaultExport === 'object'
    ? defaultExport.featurePhoto
    : undefined);

function entriesOf(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') return Object.values(data);
  return [];
}

function altOf(entry, lang) {
  if (entry && typeof entry === 'object') {
    if (entry.alt && typeof entry.alt === 'object' && lang in entry.alt) {
      return entry.alt[lang];
    }
    if (lang in entry) {
      return entry[lang];
    }
  }
  return undefined;
}

test('every photo has a non-empty en and tr alt text ending with a full stop', () => {
  const entries = entriesOf(photos);
  assert.ok(entries.length > 0, 'expected at least one photo');

  for (const entry of entries) {
    const label = entry?.slug ?? entry?.id ?? '<unknown>';
    for (const lang of ['en', 'tr']) {
      const text = altOf(entry, lang);
      assert.equal(
        typeof text,
        'string',
        `photo ${label} should have a ${lang} alt text`
      );

      const trimmed = text.trim();
      assert.ok(
        trimmed.length > 0,
        `photo ${label} ${lang} alt text should not be empty`
      );
      assert.ok(
        trimmed.endsWith('.'),
        `photo ${label} ${lang} alt text should end with a full stop`
      );
    }
  }
});

test('featurePhoto returns the feature slug for a known photo', () => {
  assert.equal(featurePhoto('recipe-design'), 'feature-recipe-design');
});

test('featurePhoto returns undefined for an unknown slug', () => {
  assert.equal(featurePhoto('unknown-slug'), undefined);
});
