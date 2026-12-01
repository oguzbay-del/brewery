import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanCss, scanTree } from './check-css.mjs';

test('reports raw colors, z-index and hidden overflow at the declaration line', () => {
  const css = `@media (min-width: 20px) {
  .a:hover {
    color: #abc;
    background: linear-gradient(red, rgb(0 0 0));
    border: 1px solid var(--border, #12345678);
    z-index: 4 !important;
    overflow: auto hidden;
    overflow-x: hidden;
    fill: oklch(50% 0.1 40)
  }
}`;
  assert.deepEqual(scanCss(css), [
    { line: 3, rule: 'raw color' },
    { line: 4, rule: 'raw color' },
    { line: 5, rule: 'raw color' },
    { line: 6, rule: 'raw z-index' },
    { line: 7, rule: 'overflow: hidden' },
    { line: 8, rule: 'overflow: hidden' },
    { line: 9, rule: 'raw color' },
  ]);
});

test('ignores comments, strings, selectors, URLs and token values', () => {
  const css = `/* color: red; z-index: 99; overflow: hidden; */
#abc:hover {
  content: "color: red; overflow: hidden";
  background: url(data:image/svg+xml;foo=#abc) var(--surface);
  color: var(--color-red);
  background-image: linear-gradient(var(--a), var(--b));
  color: light-dark(var(--light), var(--dark));
  animation-name: red;
  z-index: var(--z-overlay) !important;
  overflow: auto;
}`;
  assert.deepEqual(scanCss(css), []);
});

test('checks fallbacks and token-derived values without treating a variable as an exception', () => {
  assert.deepEqual(scanCss(`.a {
    color: light-dark(var(--light), blue);
    z-index: var(--z-overlay, 3);
    z-index: calc(var(--z-overlay) + 1);
    overflow: var(--overflow, hidden);
  }`), [
    { line: 2, rule: 'raw color' },
    { line: 3, rule: 'raw z-index' },
    { line: 4, rule: 'raw z-index' },
    { line: 5, rule: 'overflow: hidden' },
  ]);
});

test('allows only a reasoned comment attached to one declaration', () => {
  const css = `.a {
  /* allowed: icon needs clipping */
  overflow: hidden;
  color: red; /* allowed: legacy contrast */
  background: blue;
  border: /* allowed: legacy border */ 1px solid #fff;
  /* allowed: */
  z-index: 2;
  /* allowed:   */
  color: black;
  /* unrelated */
  overflow: hidden;
}`;
  assert.deepEqual(scanCss(css), [
    { line: 5, rule: 'raw color' },
    { line: 8, rule: 'raw z-index' },
    { line: 10, rule: 'raw color' },
    { line: 12, rule: 'overflow: hidden' },
  ]);
});

test('does not allow a trailing exception to suppress the next declaration', () => {
  assert.deepEqual(scanCss('.a { color: red; /* allowed: first */ background: blue; }'), [
    { line: 1, rule: 'raw color' },
  ]);
  assert.deepEqual(scanCss('.a { /* allowed: reason */ color: red; }'), []);
});

test('finds CSS only under src and excludes the kit and generated token file', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'css-policy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ['src/kit/nested', 'src/styles', 'src/feature', 'other']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const file of ['src/kit/nested/a.css', 'src/styles/tokens.css', 'other/a.css']) {
    writeFileSync(join(root, file), '.a { color: red; }');
  }
  writeFileSync(join(root, 'src/feature/a.css'), '.a {\n z-index: 3;\n}');
  writeFileSync(join(root, 'src/feature/a.txt'), '.a { color: red; }');
  assert.deepEqual(scanTree(root), [{ path: 'src/feature/a.css', line: 2, rule: 'raw z-index' }]);
});
