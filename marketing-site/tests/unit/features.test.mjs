import test from 'node:test';
import assert from 'node:assert/strict';

const dataModule = await import('../../src/data/features.ts');
const features = dataModule.features ?? dataModule.default;

const KEBAB_CASE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function labelFor(feature, index) {
  return typeof feature?.slug === 'string' && feature.slug.length > 0
    ? feature.slug
    : `features[${index}]`;
}

function assertNonEmptyString(value, label) {
  assert.equal(typeof value, 'string', `${label} must be a string`);
  assert.ok(value.trim().length > 0, `${label} must not be empty`);
}

test('features export is a non-empty array', () => {
  assert.ok(Array.isArray(features), 'features must be an array');
  assert.ok(features.length > 0, 'features must not be empty');
});

test('each feature is an object', () => {
  for (const [index, feature] of features.entries()) {
    assert.ok(
      feature !== null && typeof feature === 'object' && !Array.isArray(feature),
      `features[${index}] must be an object`,
    );
  }
});

test('feature slugs are unique and kebab-case', () => {
  const slugs = features.map((feature) => feature?.slug);

  assert.equal(new Set(slugs).size, slugs.length, 'feature slugs must be unique');

  for (const [index, slug] of slugs.entries()) {
    assert.equal(typeof slug, 'string', `features[${index}].slug must be a string`);
    assert.ok(slug.trim().length > 0, `features[${index}].slug must not be empty`);
    assert.match(slug, KEBAB_CASE, `features[${index}].slug must be kebab-case`);
  }
});

test('each feature has a non-empty title and summary', () => {
  for (const [index, feature] of features.entries()) {
    const label = labelFor(feature, index);

    assertNonEmptyString(feature?.title, `${label}.title`);
    assertNonEmptyString(feature?.summary, `${label}.summary`);
  }
});

test('each feature has non-empty audiences, stages and modules', () => {
  for (const [index, feature] of features.entries()) {
    const label = labelFor(feature, index);

    for (const field of ['audiences', 'stages', 'modules']) {
      const value = feature?.[field];

      assert.ok(Array.isArray(value), `${label}.${field} must be an array`);
      assert.ok(value.length > 0, `${label}.${field} must not be empty`);
    }
  }
});

test('each feature has sections, and every section has non-empty items', () => {
  for (const [index, feature] of features.entries()) {
    const label = labelFor(feature, index);

    assert.ok(Array.isArray(feature?.sections), `${label}.sections must be an array`);

    for (const [sectionIndex, section] of feature.sections.entries()) {
      const sectionLabel = `${label}.sections[${sectionIndex}]`;

      assert.ok(
        section !== null && typeof section === 'object' && !Array.isArray(section),
        `${sectionLabel} must be an object`,
      );
      assert.ok(Array.isArray(section.items), `${sectionLabel}.items must be an array`);
      assert.ok(section.items.length > 0, `${sectionLabel}.items must not be empty`);
    }
  }
});
