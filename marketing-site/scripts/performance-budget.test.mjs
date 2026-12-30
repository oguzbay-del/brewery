import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUDGETS, classifyFile, collectFiles, evaluateBudget } from './performance-budget.mjs';

test('classifyFile maps supported asset types', () => {
  assert.equal(classifyFile('index.html'), 'html');
  assert.equal(classifyFile('legacy/INDEX.HTM'), 'html');
  assert.equal(classifyFile('assets/site.CSS'), 'css');
  assert.equal(classifyFile('assets/reveal.js'), 'js');
  assert.equal(classifyFile('scripts/build.mjs'), 'js');
  assert.equal(classifyFile('images/hero.webp'), 'image');
  assert.equal(classifyFile('icons/mash.svg'), 'image');
  assert.equal(classifyFile('fonts/inter.woff2'), 'font');
  assert.equal(classifyFile('robots.txt'), 'other');
  assert.equal(classifyFile('LICENSE'), 'other');
});

test('collectFiles reports paths relative to the root directory', async () => {
  const root = await mkdtemp(join(tmpdir(), 'perf-budget-'));

  try {
    await mkdir(join(root, 'assets'), { recursive: true });
    await writeFile(join(root, 'index.html'), '<!doctype html>');
    await writeFile(join(root, 'assets', 'site.css'), 'body{}');

    const files = await collectFiles(root);
    const paths = files.map((file) => file.path).sort();

    assert.deepEqual(paths, ['assets/site.css', 'index.html']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('evaluateBudget accepts files within limits', () => {
  const result = evaluateBudget([
    { path: 'index.html', bytes: 1000 },
    { path: 'site.css', bytes: 2000 },
    { path: 'hero.webp', bytes: 3000 },
  ]);

  assert.equal(result.ok, true);
  assert.equal(result.violations.length, 0);
  assert.equal(result.totalBytes, 6000);
  assert.equal(result.totals.html, 1000);
  assert.equal(result.totals.css, 2000);
  assert.equal(result.totals.image, 3000);
});

test('evaluateBudget accepts a file at exactly its limit', () => {
  const result = evaluateBudget([
    { path: 'edge.js', bytes: BUDGETS.maxFileBytes.js },
    { path: 'edge.png', bytes: BUDGETS.maxFileBytes.image },
  ]);

  assert.equal(result.ok, true);
  assert.equal(result.violations.length, 0);
});

test('evaluateBudget accepts a total at exactly its limit', () => {
  const files = Array.from({ length: 40 }, (_, index) => ({
    path: `blob-${index}.bin`,
    bytes: BUDGETS.maxFileBytes.other,
  }));

  assert.equal(evaluateBudget(files).ok, true);
});

test('evaluateBudget reports a file that exceeds its limit', () => {
  const result = evaluateBudget([
    { path: 'too-large.js', bytes: BUDGETS.maxFileBytes.js + 1 },
  ]);

  assert.equal(result.ok, false);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].type, 'file');
  assert.equal(result.violations[0].path, 'too-large.js');
});

test('evaluateBudget reports total dist overflow', () => {
  const files = Array.from({ length: 41 }, (_, index) => ({
    path: `blob-${index}.bin`,
    bytes: BUDGETS.maxFileBytes.other,
  }));

  const result = evaluateBudget(files);

  assert.equal(result.ok, false);
  assert.ok(result.violations.some((item) => item.type === 'total'));
});
