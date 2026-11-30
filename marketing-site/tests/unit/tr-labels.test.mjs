// QA-30 (#548): Turkish stage & audience label coverage — test only, no source changes.
//
// The label maps live in src/data/features.tr.ts and are keyed by the stage /
// audience identifiers used by the feature list in src/data/features.ts.
//
// checks:
//   1. the feature list is a non-empty array and carries stages and audiences
//   2. the set of stages and the set of audiences used by features is not empty
//   3. every used stage / audience has a Turkish label
//   4. no label used by a feature is empty
//   5. no entry in a label map is empty
//   6. no label map entry is stale (each key is used by a feature)
//
// Needs native TypeScript type stripping: Node >= 22.6 with
// --experimental-strip-types, or Node >= 23.6 (enabled by default).
//
// Run from marketing-site/:
//   node --test tests/unit/tr-labels.test.mjs
//   NODE_OPTIONS=--experimental-strip-types node --test tests/unit/tr-labels.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';

import * as featuresModule from '../../src/data/features.ts';
import * as trModule from '../../src/data/features.tr.ts';

function pickExport(module, names, description) {
  for (const name of names) {
    if (module[name] !== undefined) {
      return module[name];
    }
  }
  throw new Error(
    `Could not find ${description}. Available exports: ${Object.keys(module).join(', ') || '(none)'}`,
  );
}

const features = pickExport(
  featuresModule,
  ['features', 'featureList', 'default'],
  'the feature list',
);

const stageLabelTr = pickExport(trModule, ['stageLabelTr'], 'stageLabelTr (Turkish stage labels)');
const audienceLabelTr = pickExport(
  trModule,
  ['audienceLabelTr'],
  'audienceLabelTr (Turkish audience labels)',
);

// A stage/audience entry may be a bare key or an object carrying the key.
function toKey(entry) {
  if (typeof entry === 'string') {
    return entry;
  }
  if (entry && typeof entry === 'object') {
    for (const field of ['id', 'key', 'slug', 'value']) {
      if (typeof entry[field] === 'string') {
        return entry[field];
      }
    }
  }
  return undefined;
}

// FeaturePage declares plural fields: stages: FeatureStage[], audiences: FeatureAudience[].
function collectKeys(items, field) {
  const keys = new Set();
  for (const item of items) {
    const value = item?.[field];
    if (value === undefined || value === null) {
      continue;
    }
    for (const entry of Array.isArray(value) ? value : [value]) {
      const key = toKey(entry);
      if (key !== undefined && key.length > 0) {
        keys.add(key);
      }
    }
  }
  return keys;
}

const stageKeys = collectKeys(features, 'stages');
const audienceKeys = collectKeys(features, 'audiences');

function sorted(values) {
  return [...values].sort();
}

test('feature list is non-empty and declares stages and audiences', () => {
  assert.ok(Array.isArray(features), 'features must be an array');
  assert.ok(features.length > 0, 'features must not be empty');
  assert.ok(stageKeys.size > 0, 'no stage found on any feature (field: stages)');
  assert.ok(audienceKeys.size > 0, 'no audience found on any feature (field: audiences)');
});

const labelMaps = [
  { field: 'stages', keys: stageKeys, labels: stageLabelTr, labelsName: 'stageLabelTr' },
  { field: 'audiences', keys: audienceKeys, labels: audienceLabelTr, labelsName: 'audienceLabelTr' },
];

for (const { field, keys, labels, labelsName } of labelMaps) {
  test(`${labelsName} is a label map`, () => {
    assert.ok(
      labels !== null && typeof labels === 'object' && !Array.isArray(labels),
      `${labelsName} must be an object keyed by ${field}`,
    );
    assert.ok(Object.keys(labels).length > 0, `${labelsName} must not be empty`);
  });

  test(`every ${field} value used in features has a Turkish label`, () => {
    assert.ok(keys.size > 0, `no ${field} value found in features; the check would be vacuous`);
    const missing = sorted([...keys].filter((key) => !(key in labels)));
    assert.deepEqual(missing, [], `missing ${field} labels in ${labelsName}: ${missing.join(', ')}`);
  });

  test(`no Turkish ${field} label used by a feature is empty`, () => {
    assert.ok(keys.size > 0, `no ${field} value found in features; the check would be vacuous`);
    const empty = sorted(
      [...keys].filter((key) => {
        const label = labels[key];
        return typeof label !== 'string' || label.trim() === '';
      }),
    );
    assert.deepEqual(empty, [], `empty ${field} labels in ${labelsName}: ${empty.join(', ')}`);
  });

  test(`no ${labelsName} entry is empty`, () => {
    const empty = sorted(
      Object.entries(labels)
        .filter(([, label]) => typeof label !== 'string' || label.trim() === '')
        .map(([key]) => key),
    );
    assert.deepEqual(empty, [], `empty entries in ${labelsName}: ${empty.join(', ')}`);
  });

  test(`no stale ${labelsName} entry (each label key is used by a feature)`, () => {
    const stale = sorted(Object.keys(labels).filter((key) => !keys.has(key)));
    assert.deepEqual(stale, [], `unused ${field} labels in ${labelsName}: ${stale.join(', ')}`);
  });
}
