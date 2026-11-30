// QA-27: module <-> feature references in marketing-site/src/data must agree.
//
// Run from `marketing-site/`:
//   node --test tests/unit/modules.test.mjs
//
// The `.ts` data files are imported directly with explicit extensions, so this
// needs a Node version that strips TypeScript types on import (>= 22.18 or
// >= 23.6, where type stripping is on by default). No build step, no extra
// dependency.

import test from 'node:test';
import assert from 'node:assert/strict';

import * as modulesData from '../../src/data/modules.ts';
import * as featuresData from '../../src/data/features.ts';

/** First defined export among `keys`, tolerating named or default exports. */
function pickExport(namespace, keys) {
  for (const key of keys) {
    const value = namespace[key];
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

/** First defined property among `names` on an object entry (never on strings). */
function field(entry, names) {
  if (!entry || typeof entry !== 'object') {
    return undefined;
  }
  for (const name of names) {
    const value = entry[name];
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return undefined;
}

/** Normalises an array or a keyed record into an array of entries. */
function asEntries(value, label) {
  if (Array.isArray(value)) {
    return value;
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([key, entry]) =>
      entry && typeof entry === 'object' ? { id: key, ...entry } : { id: key, value: entry },
    );
  }
  return assert.fail(`${label} must be an array or a keyed object, got ${typeof value}`);
}

/** A feature reference may be a slug string or an object carrying a slug. */
function featureSlug(reference) {
  if (typeof reference === 'string') {
    return reference;
  }
  if (reference && typeof reference === 'object') {
    return reference.slug ?? reference.id ?? reference.key ?? reference.name;
  }
  return undefined;
}

/** A module reference may be an id string or an object carrying an id. */
function moduleId(reference) {
  if (typeof reference === 'string') {
    return reference;
  }
  if (reference && typeof reference === 'object') {
    return reference.id ?? reference.slug ?? reference.key ?? reference.name;
  }
  return undefined;
}

function listOf(value) {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

const modules = asEntries(
  pickExport(modulesData, ['modules', 'moduleList', 'default']),
  'modules',
);
const features = asEntries(
  pickExport(featuresData, ['features', 'featureList', 'default']),
  'features',
);

const modulesById = new Map();
for (const entry of modules) {
  const id = moduleId(entry);
  if (id !== undefined) {
    modulesById.set(id, entry);
  }
}

const featuresBySlug = new Map();
for (const entry of features) {
  const slug = featureSlug(entry);
  if (slug !== undefined) {
    featuresBySlug.set(slug, entry);
  }
}

function featureReferencesOf(moduleEntry) {
  return listOf(field(moduleEntry, ['features', 'featureSlugs', 'featureSlugsList']));
}

function moduleReferencesOf(featureEntry) {
  return listOf(field(featureEntry, ['modules', 'moduleIds', 'moduleId']));
}

test('src/data exposes non-empty, uniquely keyed modules and features', () => {
  assert.ok(modules.length > 0, 'no modules found in src/data/modules.ts');
  assert.ok(features.length > 0, 'no features found in src/data/features.ts');
  assert.equal(modulesById.size, modules.length, 'every module must have a unique id');
  assert.equal(featuresBySlug.size, features.length, 'every feature must have a unique slug');
});

test('every feature slug listed by a module exists in features', () => {
  for (const moduleEntry of modules) {
    const id = moduleId(moduleEntry);

    for (const reference of featureReferencesOf(moduleEntry)) {
      const slug = featureSlug(reference);

      assert.ok(slug, `module "${id}" has a feature reference without a slug`);
      assert.ok(
        featuresBySlug.has(slug),
        `module "${id}" references feature "${slug}", which does not exist in features`,
      );
    }
  }
});

test('every feature listed by a module lists that module back', () => {
  for (const moduleEntry of modules) {
    const id = moduleId(moduleEntry);

    for (const reference of featureReferencesOf(moduleEntry)) {
      const slug = featureSlug(reference);
      if (!featuresBySlug.has(slug)) {
        continue; // reported by the previous test
      }

      const feature = featuresBySlug.get(slug);
      const linkedModuleIds = moduleReferencesOf(feature).map(moduleId);

      assert.ok(
        linkedModuleIds.includes(id),
        `feature "${slug}" is listed by module "${id}" but does not list "${id}" in its modules`,
      );
    }
  }
});
