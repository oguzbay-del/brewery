import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { scanCss, scanTree } from './check-css.mjs';

const canonicalTokensPath = new URL('../../tasarim-sistemi/tokens.json', import.meta.url);

function makeFixture(t, prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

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

test('ignores inert content and token values but checks raw custom colors', () => {
  const css = `/* color: red; z-index: 99; overflow: hidden; */
#abc:hover {
  content: "color: red; overflow: hidden";
  background: url(data:image/svg+xml;foo=#abc) var(--surface);
  color: var(--color-red);
  background-image: linear-gradient(var(--a), var(--b));
  color: light-dark(var(--light), var(--dark));
  animation-name: red;
  --status-color: red;
  z-index: var(--z-sidebar-overlay) !important;
  overflow: auto;
}`;
  assert.deepEqual(scanCss(css), [{ line: 9, rule: 'raw color' }]);
});

test('checks fallbacks and token-derived values without treating a variable as an exception', () => {
  assert.deepEqual(
    scanCss(`.a {
    color: light-dark(var(--light), blue);
    z-index: var(--z-sidebar-overlay, 3);
    z-index: calc(var(--z-sidebar-overlay) + 1);
    overflow: var(--overflow, hidden);
  }`),
    [
      { line: 2, rule: 'raw color' },
      { line: 3, rule: 'raw z-index' },
      { line: 4, rule: 'raw z-index' },
      { line: 5, rule: 'overflow: hidden' },
    ],
  );
});

test('allows relative colors derived from a token and rejects raw sources and fallbacks', () => {
  assert.deepEqual(
    scanCss(`.a {
    border-color: rgb(from var(--label) r g b / 0);
    border-color: rgb(from red r g b / 0);
    border-color: rgb(from var(--label, #fff) r g b / 0);
  }`),
    [
      { line: 3, rule: 'raw color' },
      { line: 4, rule: 'raw color' },
    ],
  );
});

test('allows only a reasoned comment attached to one declaration', () => {
  const css = `.a {
  /* allowed: icon needs clipping */
  overflow: hidden;
  overflow: hidden; /* allowed: legacy clipping */
  background: blue;
  z-index: /* allowed: legacy layer */ 1;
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
  assert.deepEqual(scanCss('.a { overflow: hidden; /* allowed: first */ z-index: 3; }'), [
    { line: 1, rule: 'raw z-index' },
  ]);
  assert.deepEqual(scanCss('.a { /* allowed: reason */ overflow: hidden; }'), []);
  assert.deepEqual(scanCss('.a { /* allowed: reason */ color: red; }'), [
    { line: 1, rule: 'raw color' },
  ]);
});

test('counts CR and CRLF lines and associates exceptions across line endings', () => {
  assert.deepEqual(scanCss('.a {\r color: red;\r/* allowed: reason */\r\n overflow: hidden;\r}'), [
    { line: 2, rule: 'raw color' },
  ]);
});

test('accepts all canonical z tokens', () => {
  const tokenNames = JSON.parse(readFileSync(canonicalTokensPath, 'utf8')).z.tokens.map(
    (token) => token.name,
  );
  assert.equal(tokenNames.length, 8);
  const css = tokenNames
    .map((name, index) => `.token-${index} { z-index: var(--${name}) !important; }`)
    .join('\n');
  assert.deepEqual(scanCss(css), []);
});

test('rejects unknown z tokens and case mismatches', () => {
  assert.deepEqual(
    scanCss(`.a {
  z-index: var(--z-overlay);
  z-index: var(--Z-base);
  z-index: var(--z-Base);
}`),
    [
      { line: 2, rule: 'raw z-index' },
      { line: 3, rule: 'raw z-index' },
      { line: 4, rule: 'raw z-index' },
    ],
  );
});

test('limits a z-index exception to one declaration', () => {
  assert.deepEqual(
    scanCss(`.a {
  /* allowed: legacy overlay */
  z-index: var(--z-overlay);
  z-index: var(--z-overlay);
}`),
    [{ line: 4, rule: 'raw z-index' }],
  );
});

test('checks kit colors and excludes generated tokens and CSS outside src', (t) => {
  const root = makeFixture(t, '.css-policy-');
  for (const dir of ['src/kit/nested', 'src/styles', 'src/feature', 'other']) {
    mkdirSync(join(root, dir), { recursive: true });
  }
  for (const file of ['src/kit/nested/a.css', 'src/styles/tokens.css', 'other/a.css']) {
    writeFileSync(join(root, file), '.a { color: red; }');
  }
  writeFileSync(join(root, 'src/feature/a.css'), '.a {\n z-index: 3;\n}');
  writeFileSync(join(root, 'src/feature/a.txt'), '.a { color: red; }');
  writeFileSync(join(root, 'src/kit/nested/b.css'), '.a { z-index: 3; overflow: hidden; }');
  assert.deepEqual(scanTree(root), [
    { path: 'src/feature/a.css', line: 2, rule: 'raw z-index' },
    { path: 'src/kit/nested/a.css', line: 1, rule: 'raw color' },
  ]);
});

test('CLI reports paths and exits nonzero only when there are findings', (t) => {
  const root = makeFixture(t, '.css-policy-cli-');
  const webFixture = join(root, 'web');
  mkdirSync(join(webFixture, 'scripts'), { recursive: true });
  mkdirSync(join(webFixture, 'src'));
  mkdirSync(join(root, 'tasarim-sistemi'));
  copyFileSync(canonicalTokensPath, join(root, 'tasarim-sistemi/tokens.json'));
  const script = join(webFixture, 'scripts/check-css.mjs');
  const css = join(webFixture, 'src/example.css');
  copyFileSync(new URL('./check-css.mjs', import.meta.url), script);
  writeFileSync(css, '.a {\n color: red;\n}');
  const run = () => spawnSync(process.execPath, [script], { cwd: tmpdir(), encoding: 'utf8' });
  const failure = run();
  assert.equal(failure.status, 1);
  assert.match(failure.stdout, /web\/src\/example\.css:2: raw color/);
  writeFileSync(css, '.a { color: var(--color); }');
  const success = run();
  assert.equal(success.status, 0);
  assert.match(success.stdout, /0 CSS policy finding\(s\)/);
});

test('shell.css media widths equal the bp-sidebar and bp-inspector tokens', () => {
  const tokens = JSON.parse(readFileSync(canonicalTokensPath, 'utf8'));
  const value = (name) => tokens.layout.tokens.find((token) => token.name === name)?.value;
  const css = readFileSync(new URL('../src/shell/shell.css', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const widths = [...css.matchAll(/@media\s*\(min-width:\s*([\d.]+px)\)/g)].map((m) => m[1]);
  assert.deepEqual(widths, [value('bp-sidebar'), value('bp-inspector')]);
  assert.match(css, /minmax\(var\(--content-min\), 1fr\)/);
});
