// Node built-in fixture tests for audit-css-tokens.mjs.
// These tests do not touch the network and do not change CSS sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  auditDirectory,
  auditSources,
  collectCssFiles,
  findVarReferences,
  isPathWithin,
  parseCss,
  renderSummary,
} from './audit-css-tokens.mjs';

function auditCss(text, file = 'fixture.css') {
  return auditSources({ sources: [{ file, text }] });
}

test('parses declarations with file and line evidence', () => {
  const css = [':root {', '  --ink: #0B2F26;', '  --paper: #F7F6F3;', '}'].join('\n');
  const decls = parseCss(css, 'x.css');
  assert.equal(decls.length, 2);
  assert.equal(decls[0].property, '--ink');
  assert.equal(decls[0].value, '#0B2F26');
  assert.equal(decls[0].line, 2);
  assert.equal(decls[0].context, ':root');
  assert.deepEqual(decls[0].atRules, []);
  assert.deepEqual(decls[0].selectors, [':root']);
  assert.equal(decls[1].line, 3);
});

test('ignores comment and string content when finding declarations', () => {
  const css = [
    '/* --fake: 1; */',
    ':root {',
    '  --real: "a;{b}c:d";',
    '  content: "/* not a comment */";',
    '}',
  ].join('\n');
  const decls = parseCss(css, 'x.css');
  assert.deepEqual(
    decls.map((d) => d.property),
    ['--real', 'content'],
  );
  assert.equal(decls[0].value, '"a;{b}c:d"');
});

test('finds nested var() fallbacks', () => {
  const refs = findVarReferences('var(--one, var(--two, #abcdef))');
  assert.equal(refs.length, 2);
  assert.deepEqual(
    refs.map((r) => r.name),
    ['--one', '--two'],
  );
  assert.ok(refs.every((r) => r.hasFallback));
  assert.equal(refs[0].fallback, 'var(--two, #abcdef)');
  assert.equal(refs[1].fallback, '#abcdef');
});

test('flags colors inside var() fallbacks', () => {
  const report = auditCss('.a { color: var(--one, var(--two, #abcdef)); }');
  assert.equal(report.literalColors.length, 1);
  assert.equal(report.literalColors[0].color, '#abcdef');
  assert.equal(report.literalColors[0].inVarFallback, true);
  assert.equal(report.counts.undefinedReferences, 2);
  assert.deepEqual(
    report.undefinedReferences.map((r) => r.name).sort(),
    ['--one', '--two'],
  );
});

test('reports only references with no declaration in scan', () => {
  const css = ':root { --known: 1; }\n.a { color: var(--known); border-color: var(--missing); }';
  const report = auditCss(css);
  assert.equal(report.counts.references, 2);
  assert.deepEqual(
    report.undefinedReferences.map((r) => r.name),
    ['--missing'],
  );
  assert.equal(report.undefinedReferences[0].line, 2);
});

test('classifies multi-context declarations as override candidates, not errors', () => {
  const css = [
    ':root { --surface: #fff; }',
    '@media (prefers-color-scheme: dark) {',
    '  :root { --surface: #111; }',
    '}',
  ].join('\n');
  const report = auditCss(css);
  assert.equal(report.repeatedDeclarations.length, 1);
  const entry = report.repeatedDeclarations[0];
  assert.equal(entry.name, '--surface');
  assert.equal(entry.classification, 'override-candidates');
  assert.equal(entry.contexts.length, 2);
  assert.deepEqual(
    entry.contexts.map((c) => c.label),
    [':root', '@media (prefers-color-scheme: dark) \u203a :root'],
  );
});

test('classifies same-context repeats separately', () => {
  const report = auditCss(':root { --x: 1; --x: 2; }');
  assert.equal(report.repeatedDeclarations.length, 1);
  assert.equal(report.repeatedDeclarations[0].classification, 'same-context-duplicate');
});

test('counts hex literals with valid lengths only', () => {
  const report = auditCss('.a { color: #fff; outline-color: #ffffff80; border-color: #fffffff; }');
  assert.deepEqual(
    report.literalColors.map((c) => c.color),
    ['#fff', '#ffffff80'],
  );
});

test('does not count colors inside url() or strings', () => {
  const report = auditCss('.a { fill: url(#fff); background: url("data:x#ffffff"); content: "#fff"; }');
  assert.equal(report.literalColors.length, 0);
});

test('counts color function literals', () => {
  const report = auditCss('.a { color: rgb(1 2 3); background: oklch(0.5 0.1 20); }');
  assert.deepEqual(
    report.literalColors.map((c) => c.color),
    ['rgb(1 2 3)', 'oklch(0.5 0.1 20)'],
  );
  assert.deepEqual(
    report.literalColors.map((c) => c.kind),
    ['function', 'function'],
  );
});

test('does not count named colors (documented limitation)', () => {
  const report = auditCss('.a { color: red; background: transparent; }');
  assert.equal(report.literalColors.length, 0);
});

test('produces deterministic JSON', () => {
  const css = [
    ':root { --a: 1; }',
    '.a { color: var(--a, #fff); }',
    '@media (min-width: 1px) { :root { --a: 2; } }',
  ].join('\n');
  assert.equal(JSON.stringify(auditCss(css)), JSON.stringify(auditCss(css)));
});

test('tracks the line of a multi-line value', () => {
  const css = ['.a {', '  background:', '    #fff;', '}'].join('\n');
  const report = auditCss(css);
  assert.equal(report.literalColors.length, 1);
  assert.equal(report.literalColors[0].line, 3);
});

test('collects only .css files inside the root', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'css-token-audit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'styles'));
  fs.writeFileSync(path.join(root, 'styles', 'a.css'), ':root { --a: 1; }');
  fs.writeFileSync(path.join(root, 'styles', 'b.txt'), 'ignore');

  const real = fs.realpathSync(root);
  const files = collectCssFiles(real);
  assert.equal(files.length, 1);
  assert.ok(files[0].endsWith(`${path.sep}a.css`));

  const report = auditDirectory(root);
  assert.equal(report.counts.files, 1);
  assert.ok(report.files[0].endsWith('styles/a.css'));
  assert.equal(report.counts.customPropertyDeclarations, 1);
});

test('terminates on a directory symlink cycle and collects unique files', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'css-token-cycle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'styles'));
  fs.writeFileSync(path.join(root, 'styles', 'a.css'), ':root { --a: 1; }');

  const real = fs.realpathSync(root);
  const linkDir = path.join(real, 'styles', 'loop');
  try {
    fs.symlinkSync(real, linkDir, 'dir');
  } catch {
    t.skip('directory symlinks are not permitted on this platform');
    return;
  }

  // A directory symlink points to its own ancestor inside the root. The walk
  // must terminate and report the real .css file once.
  const files = collectCssFiles(real);
  assert.equal(files.length, 1);
  assert.ok(files[0].endsWith(`${path.sep}a.css`));

  const report = auditDirectory(root);
  assert.equal(report.counts.files, 1);
  assert.equal(report.counts.customPropertyDeclarations, 1);

  // A file symlink to the same real file must not duplicate the entry.
  const linkFile = path.join(real, 'styles', 'a-link.css');
  try {
    fs.symlinkSync(path.join(real, 'styles', 'a.css'), linkFile, 'file');
  } catch {
    t.skip('file symlinks are not permitted on this platform');
    return;
  }
  const deduped = collectCssFiles(real);
  assert.equal(deduped.length, 1);
  assert.ok(deduped[0].endsWith(`${path.sep}a.css`));
});

test('blocks paths outside the root', () => {
  const root = path.resolve('/tmp/root');
  assert.equal(isPathWithin(root, path.join(root, 'a.css')), true);
  assert.equal(isPathWithin(root, path.resolve('/tmp/root2/a.css')), false);
  assert.equal(isPathWithin(root, path.resolve('/tmp/a.css')), false);
});

test('summary states that it is report only', () => {
  const report = auditCss(':root { --a: #fff; }');
  const summary = renderSummary(report);
  assert.match(summary, /report only/);
  assert.match(summary, /does not prove the browser cascade/);
  assert.match(summary, /literal colors: 1/);
});
