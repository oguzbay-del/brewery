import test from 'node:test';
import assert from 'node:assert/strict';

import * as productScreenData from '../../src/data/productScreens.ts';
import * as featureData from '../../src/data/features.ts';

function pickExport(moduleNamespace, candidates, description) {
  for (const name of candidates) {
    if (Object.prototype.hasOwnProperty.call(moduleNamespace, name)) {
      return moduleNamespace[name];
    }
  }

  const available = Object.keys(moduleNamespace).join(', ') || '(none)';
  throw new Error(
    `Could not find ${description} export. Available exports: ${available}`
  );
}

const screens = pickExport(
  productScreenData,
  ['screens', 'productScreens', 'PRODUCT_SCREENS'],
  'screens'
);

const placements = pickExport(
  productScreenData,
  ['placements', 'productScreenPlacements', 'PRODUCT_SCREEN_PLACEMENTS'],
  'placements'
);

const features = pickExport(
  featureData,
  ['features', 'FEATURES', 'featureList', 'featureData', 'default'],
  'features'
);

function getFeatureSlugs(value) {
  if (Array.isArray(value)) {
    return new Set(
      value.map((feature, index) => {
        if (typeof feature === 'string') {
          return feature;
        }

        const slug =
          feature && (feature.slug ?? feature.id ?? feature.key ?? feature.name);

        assert.equal(
          typeof slug,
          'string',
          `Feature at index ${index} does not expose a string slug`
        );

        return slug;
      })
    );
  }

  if (value && typeof value === 'object') {
    return new Set(Object.keys(value));
  }

  assert.fail('features must be an array or object');
}

test('every placement is a non-empty array of known screen keys', () => {
  assert.ok(
    placements && typeof placements === 'object' && !Array.isArray(placements),
    'placements must be an object'
  );
  assert.ok(
    screens && typeof screens === 'object' && !Array.isArray(screens),
    'screens must be an object'
  );

  const screenKeys = new Set(Object.keys(screens));
  assert.ok(screenKeys.size > 0, 'screens must contain at least one screen');

  for (const [placementKey, screenKeysForPlacement] of Object.entries(placements)) {
    assert.ok(
      Array.isArray(screenKeysForPlacement),
      `Placement "${placementKey}" must be an array of screen keys`
    );
    assert.ok(
      screenKeysForPlacement.length > 0,
      `Placement "${placementKey}" must contain at least one screen key`
    );

    for (const [index, screenKey] of screenKeysForPlacement.entries()) {
      assert.equal(
        typeof screenKey,
        'string',
        `Placement "${placementKey}"[${index}] must be a screen key string`
      );
      assert.ok(
        screenKeys.has(screenKey),
        `Placement "${placementKey}" points to unknown screen "${screenKey}"`
      );
    }
  }
});

test('every features/<slug> placement key refers to a real feature slug', () => {
  assert.ok(
    placements && typeof placements === 'object' && !Array.isArray(placements),
    'placements must be an object'
  );

  const featureSlugs = getFeatureSlugs(features);

  for (const placementKey of Object.keys(placements)) {
    if (!placementKey.startsWith('features/')) {
      continue;
    }

    const slug = placementKey.slice('features/'.length);

    assert.ok(slug.length > 0, `Placement "${placementKey}" has an empty slug`);
    assert.ok(
      featureSlugs.has(slug),
      `Placement "${placementKey}" refers to unknown feature slug "${slug}"`
    );
  }
});

test('every screen has two tr and two en strings plus positive dimensions', () => {
  assert.ok(
    screens && typeof screens === 'object' && !Array.isArray(screens),
    'screens must be an object'
  );

  for (const [screenKey, screen] of Object.entries(screens)) {
    assert.ok(
      screen && typeof screen === 'object',
      `Screen "${screenKey}" must be an object`
    );

    for (const locale of ['tr', 'en']) {
      const strings = screen[locale];

      assert.ok(
        Array.isArray(strings),
        `Screen "${screenKey}" must have a "${locale}" array`
      );
      assert.equal(
        strings.length,
        2,
        `Screen "${screenKey}" must have exactly two "${locale}" strings`
      );

      for (const [index, value] of strings.entries()) {
        assert.equal(
          typeof value,
          'string',
          `Screen "${screenKey}" ${locale}[${index}] must be a string`
        );
      }
    }

    for (const dimension of ['width', 'height']) {
      const value = screen[dimension];

      assert.equal(
        typeof value,
        'number',
        `Screen "${screenKey}" must have a numeric "${dimension}"`
      );
      assert.ok(
        Number.isFinite(value) && value > 0,
        `Screen "${screenKey}" must have a positive "${dimension}"`
      );
    }
  }
});
