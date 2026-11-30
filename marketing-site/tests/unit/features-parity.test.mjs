import test from 'node:test';
import assert from 'node:assert';

import * as enModule from '../../src/data/features.ts';
import * as trModule from '../../src/data/features.tr.ts';

function resolveFeatureList(mod, label) {
  const candidates = [];

  if (Array.isArray(mod.default)) {
    candidates.push(mod.default);
  }

  if (Array.isArray(mod.features)) {
    candidates.push(mod.features);
  }

  if (Array.isArray(mod.featuresTr)) {
    candidates.push(mod.featuresTr);
  }

  for (const value of Object.values(mod)) {
    if (Array.isArray(value)) {
      candidates.push(value);
      continue;
    }

    if (value && typeof value === 'object') {
      if (Array.isArray(value.features)) {
        candidates.push(value.features);
      }

      if (Array.isArray(value.default)) {
        candidates.push(value.default);
      }

      if (Array.isArray(value.items)) {
        candidates.push(value.items);
      }
    }
  }

  assert.ok(
    candidates.length > 0,
    `${label}: expected an exported array of features`,
  );

  return candidates[0];
}

function getSlug(feature, label) {
  const slug = feature?.slug ?? feature?.id ?? feature?.key;

  assert.ok(
    typeof slug === 'string' && slug.length > 0,
    `${label}: every feature must have a non-empty slug`,
  );

  return slug;
}

function getSlugs(list, label) {
  return list.map((feature) => getSlug(feature, label));
}

function normalizeToken(value) {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }

  if (value && typeof value === 'object') {
    for (const key of ['id', 'key', 'slug', 'code', 'value', 'name', 'title']) {
      if (value[key] !== undefined && value[key] !== null) {
        return String(value[key]);
      }
    }

    return JSON.stringify(value);
  }

  return String(value);
}

function getTokenList(feature, key) {
  const value = feature?.[key];
  return Array.isArray(value) ? value.map(normalizeToken) : [];
}

function getSections(feature) {
  return Array.isArray(feature?.sections) ? feature.sections : [];
}

function getItemCount(section) {
  if (Array.isArray(section?.items)) {
    return section.items.length;
  }

  if (Array.isArray(section?.entries)) {
    return section.entries.length;
  }

  if (Array.isArray(section?.features)) {
    return section.features.length;
  }

  return 0;
}

const enFeatures = resolveFeatureList(enModule, 'features.ts');
const trFeatures = resolveFeatureList(trModule, 'features.tr.ts');

test('English and Turkish feature data export the same number of features', () => {
  assert.strictEqual(trFeatures.length, enFeatures.length);
});

test('English and Turkish feature data have the same slugs in the same order', () => {
  const enSlugs = getSlugs(enFeatures, 'features.ts');
  const trSlugs = getSlugs(trFeatures, 'features.tr.ts');

  assert.deepStrictEqual(trSlugs, enSlugs);
});

test('each feature slug has matching modules and stages in both locales', () => {
  for (let index = 0; index < enFeatures.length; index += 1) {
    const enFeature = enFeatures[index];
    const trFeature = trFeatures[index];
    const enSlug = getSlug(enFeature, 'features.ts');
    const trSlug = getSlug(trFeature, 'features.tr.ts');

    assert.strictEqual(
      trSlug,
      enSlug,
      `feature at index ${index} should have the same slug in both locales`,
    );

    assert.deepStrictEqual(
      getTokenList(trFeature, 'modules'),
      getTokenList(enFeature, 'modules'),
      `${enSlug}: modules should match between locales`,
    );

    assert.deepStrictEqual(
      getTokenList(trFeature, 'stages'),
      getTokenList(enFeature, 'stages'),
      `${enSlug}: stages should match between locales`,
    );
  }
});

test('each feature slug has matching section and item counts in both locales', () => {
  for (let index = 0; index < enFeatures.length; index += 1) {
    const enFeature = enFeatures[index];
    const trFeature = trFeatures[index];
    const enSlug = getSlug(enFeature, 'features.ts');
    const enSections = getSections(enFeature);
    const trSections = getSections(trFeature);

    assert.strictEqual(
      trSections.length,
      enSections.length,
      `${enSlug}: section count should match between locales`,
    );

    for (
      let sectionIndex = 0;
      sectionIndex < enSections.length;
      sectionIndex += 1
    ) {
      assert.strictEqual(
        getItemCount(trSections[sectionIndex]),
        getItemCount(enSections[sectionIndex]),
        `${enSlug}: item count should match in section ${sectionIndex}`,
      );
    }
  }
});
