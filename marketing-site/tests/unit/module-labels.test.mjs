// QA-28: module label parity test (en / tr).
// Run from `marketing-site/`:
//   node --test tests/unit/module-labels.test.mjs
//
// Imports use explicit `.ts` extensions and rely on Node's built-in
// TypeScript type stripping (Node >= 22.18 / >= 23.6 for bare `node --test`).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as en from '../../src/data/modules.ts';
import * as tr from '../../src/data/modules.tr.ts';

/**
 * Resolve an export from a module namespace, also looking at a `default`
 * re-export (e.g. `export default { modules, moduleLabels }`).
 */
function pick(namespace, name) {
  if (namespace != null && name in namespace) {
    return namespace[name];
  }
  const fallback = namespace?.default;
  if (fallback != null && typeof fallback === 'object' && name in fallback) {
    return fallback[name];
  }
  return undefined;
}

function resolveModules() {
  const modules = pick(en, 'modules');
  if (Array.isArray(modules)) return modules;
  const nested = modules?.modules;
  if (Array.isArray(nested)) return nested;
  return modules;
}

/** Module ids, in the order the `modules` array declares them. */
function idsOf(modules) {
  assert.ok(Array.isArray(modules), '`modules` export must be an array');
  return modules.map((entry, index) => {
    if (typeof entry === 'string') return entry;
    if (entry != null && typeof entry === 'object' && 'id' in entry) {
      return entry.id;
    }
    assert.fail(`modules[${index}] has no id`);
  });
}

function assertLabels(labels, label) {
  assert.ok(
    labels != null && typeof labels === 'object',
    `\`${label}\` export must be an object (or array) of labels`,
  );
}

/** Keys of a label map (or indices, if labels are given as an array). */
function keysOf(labels) {
  return Array.isArray(labels)
    ? labels.map((_, index) => index)
    : Object.keys(labels);
}

function valuesOf(labels) {
  return Array.isArray(labels)
    ? labels.slice()
    : Object.keys(labels).map((key) => labels[key]);
}

const moduleIds = idsOf(resolveModules());
const moduleLabels = pick(en, 'moduleLabels');
const moduleLabelsTr = pick(tr, 'moduleLabelsTr');

test('module labels: exports are present', () => {
  assert.ok(
    moduleIds.length > 0,
    '`modules` must declare at least one module id',
  );
  assertLabels(moduleLabels, 'moduleLabels');
  assertLabels(moduleLabelsTr, 'moduleLabelsTr');
});

test('module labels: en keys match module ids in order', () => {
  assert.deepEqual(
    keysOf(moduleLabels),
    moduleIds,
    '`moduleLabels` keys must match the module ids, in the same order',
  );
});

test('module labels: tr keys match module ids in order', () => {
  assert.deepEqual(
    keysOf(moduleLabelsTr),
    moduleIds,
    '`moduleLabelsTr` keys must match the module ids, in the same order',
  );
});

test('module labels: en and tr have identical key order', () => {
  assert.deepEqual(
    keysOf(moduleLabelsTr),
    keysOf(moduleLabels),
    '`moduleLabelsTr` must have the same keys in the same order as `moduleLabels`',
  );
});

test('module labels: no label is empty', () => {
  for (const [name, labels] of [
    ['moduleLabels', moduleLabels],
    ['moduleLabelsTr', moduleLabelsTr],
  ]) {
    const entries = Array.isArray(labels)
      ? labels.map((value, index) => [index, value])
      : Object.entries(labels);

    for (const [key, value] of entries) {
      assert.equal(
        typeof value,
        'string',
        `${name}["${key}"] must be a string`,
      );
      assert.notEqual(
        value.trim(),
        '',
        `${name}["${key}"] must not be empty`,
      );
    }
  }
});
