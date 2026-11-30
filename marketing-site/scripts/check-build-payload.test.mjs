import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, describe } from 'node:test';

import {
  PAYLOAD_TYPES,
  UsageError,
  evaluateBudgets,
  formatReport,
  inventory,
  main,
  parseArgs,
} from './check-build-payload.mjs';

const temporaryDirectories = [];

function makeBuildTree(entries) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'payload-inventory-'));
  temporaryDirectories.push(root);
  for (const [relativePath, contents] of Object.entries(entries)) {
    const target = path.join(root, relativePath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, contents);
  }
  return root;
}

function captureIo() {
  const stdout = [];
  const stderr = [];
  return {
    io: {
      stdout: { write: (chunk) => stdout.push(String(chunk)) },
      stderr: { write: (chunk) => stderr.push(String(chunk)) },
    },
    stdout: () => stdout.join(''),
    stderr: () => stderr.join(''),
  };
}

after(() => {
  for (const directory of temporaryDirectories) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('PAYLOAD_TYPES', () => {
  test('lists the three counted types and cannot be mutated', () => {
    assert.deepEqual([...PAYLOAD_TYPES], ['html', 'css', 'js']);
    assert.ok(Object.isFrozen(PAYLOAD_TYPES));
  });
});

describe('inventory', () => {
  test('counts html, css and js bytes and keeps totals consistent', () => {
    const root = makeBuildTree({
      'index.html': '<h1>gristora</h1>',
      'nested/about.htm': '<p>about</p>',
      'styles/site.css': 'body{color:#111}',
      'scripts/app.mjs': 'export const value = 1;',
      'scripts/legacy.cjs': 'module.exports = 1;',
    });

    const result = inventory(root);

    assert.deepEqual(
      result.files.map((file) => file.path),
      ['index.html', 'nested/about.htm', 'scripts/app.mjs', 'scripts/legacy.cjs', 'styles/site.css'],
    );
    assert.deepEqual(
      result.files.map((file) => file.type),
      ['html', 'html', 'js', 'js', 'css'],
    );
    assert.equal(result.totals.html.files, 2);
    assert.equal(result.totals.js.files, 2);
    assert.equal(result.totals.css.files, 1);
    assert.equal(result.totals.payload.files, 5);

    for (const file of result.files) {
      assert.equal(file.raw, fs.statSync(path.join(root, file.path)).size);
      assert.ok(file.gzip > 0);
    }

    const expectedRaw = result.files.reduce((sum, file) => sum + file.raw, 0);
    assert.equal(result.totals.payload.raw, expectedRaw);
    assert.equal(
      result.totals.payload.raw,
      result.totals.html.raw + result.totals.css.raw + result.totals.js.raw,
    );
    assert.equal(
      result.totals.payload.gzip,
      result.totals.html.gzip + result.totals.css.gzip + result.totals.js.gzip,
    );
  });

  test('counts images, fonts, source maps and other files but excludes them from totals', () => {
    const root = makeBuildTree({
      'index.html': '<h1>gristora</h1>',
      'images/hero.webp': 'not-really-an-image',
      'images/logo.svg': '<svg></svg>',
      'fonts/inter.woff2': 'font-bytes',
      'scripts/app.js.map': '{"version":3}',
      'notes.txt': 'ignored',
      'scripts/app.js': 'console.log(1);',
    });

    const result = inventory(root);

    assert.deepEqual(result.excluded, { images: 2, fonts: 1, sourceMaps: 1, other: 1 });
    assert.deepEqual(
      result.files.map((file) => file.path),
      ['index.html', 'scripts/app.js'],
    );
    assert.equal(result.totals.payload.files, 2);
    assert.equal(result.totals.payload.raw, result.files[0].raw + result.files[1].raw);
  });

  test('lists the largest files by raw bytes and honours the top limit', () => {
    const root = makeBuildTree({
      'a.js': 'x'.repeat(10),
      'b.js': 'x'.repeat(40),
      'c.js': 'x'.repeat(20),
      'd.css': 'x'.repeat(30),
    });

    const limited = inventory(root, { top: 2 });
    assert.deepEqual(
      limited.largest.map((file) => [file.path, file.raw]),
      [
        ['b.js', 40],
        ['d.css', 30],
      ],
    );

    const unlimited = inventory(root, { top: 10 });
    assert.deepEqual(
      unlimited.largest.map((file) => file.path),
      ['b.js', 'd.css', 'c.js', 'a.js'],
    );
  });

  test('breaks raw byte ties by path', () => {
    const root = makeBuildTree({ 'z.js': 'xx', 'a.js': 'yy' });

    assert.deepEqual(
      inventory(root).largest.map((file) => file.path),
      ['a.js', 'z.js'],
    );
  });

  test('returns empty totals for a build directory without payload files', () => {
    const root = makeBuildTree({ 'readme.txt': 'nothing here' });

    const result = inventory(root);

    assert.deepEqual(result.files, []);
    assert.deepEqual(result.largest, []);
    assert.deepEqual(result.totals.payload, { files: 0, raw: 0, gzip: 0 });
    assert.deepEqual(result.excluded, { images: 0, fonts: 0, sourceMaps: 0, other: 1 });
  });

  test('skips a symlink that resolves outside the build directory', () => {
    const outside = makeBuildTree({ 'secret.js': 'x'.repeat(5) });
    const root = makeBuildTree({ 'index.html': '<h1>gristora</h1>' });
    fs.symlinkSync(path.join(outside, 'secret.js'), path.join(root, 'linked.js'));

    const result = inventory(root);

    assert.deepEqual(
      result.files.map((file) => file.path),
      ['index.html'],
    );
    assert.deepEqual(result.skipped, [{ path: 'linked.js', reason: 'outside-symlink' }]);
  });

  test('skips a broken symlink instead of failing', () => {
    const root = makeBuildTree({ 'index.html': '<h1>gristora</h1>' });
    fs.symlinkSync(path.join(root, 'missing-target.js'), path.join(root, 'dangling.js'));

    const result = inventory(root);

    assert.deepEqual(result.skipped, [{ path: 'dangling.js', reason: 'broken-symlink' }]);
    assert.equal(result.totals.payload.files, 1);
  });

  test('counts a symlink that stays inside the build directory', () => {
    const root = makeBuildTree({ 'scripts/app.js': 'x'.repeat(12) });
    fs.symlinkSync(path.join(root, 'scripts/app.js'), path.join(root, 'alias.js'));

    const result = inventory(root);

    assert.deepEqual(
      result.files.map((file) => [file.path, file.raw]),
      [
        ['alias.js', 12],
        ['scripts/app.js', 12],
      ],
    );
    assert.deepEqual(result.skipped, []);
  });

  test('rejects a missing build directory and a file path', () => {
    const root = makeBuildTree({ 'index.html': '<h1>gristora</h1>' });

    assert.throws(() => inventory(path.join(root, 'does-not-exist')), /cannot read build directory/);
    assert.throws(() => inventory(path.join(root, 'index.html')), /build path is not a directory/);
  });

  test('rejects an invalid top value', () => {
    const root = makeBuildTree({ 'index.html': '<h1>gristora</h1>' });

    assert.throws(() => inventory(root, { top: 0 }), UsageError);
    assert.throws(() => inventory(root, { top: -1 }), UsageError);
    assert.throws(() => inventory(root, { top: 1.5 }), UsageError);
  });

  test('reports the same gzip size for the same content', () => {
    const root = makeBuildTree({ 'app.js': 'export const value = 1;'.repeat(20) });

    const first = inventory(root).files[0];
    const second = inventory(root).files[0];

    assert.equal(first.raw, second.raw);
    assert.equal(first.gzip, second.gzip);
    assert.ok(first.gzip < first.raw);
  });
});

describe('parseArgs', () => {
  test('applies documented defaults', () => {
    const options = parseArgs(['dist']);

    assert.deepEqual(options, {
      buildDir: 'dist',
      json: false,
      help: false,
      top: 10,
      budgets: { js: null, css: null, total: null },
    });
  });

  test('accepts separated and inline option values', () => {
    const separated = parseArgs([
      'dist',
      '--top',
      '3',
      '--budget-js',
      '1000',
      '--budget-css',
      '2000',
      '--budget-total',
      '3000',
    ]);
    assert.equal(separated.top, 3);
    assert.deepEqual(separated.budgets, { js: 1000, css: 2000, total: 3000 });

    const inline = parseArgs([
      'dist',
      '--top=4',
      '--budget-js=10',
      '--budget-css=20',
      '--budget-total=30',
      '--json',
    ]);
    assert.equal(inline.top, 4);
    assert.equal(inline.json, true);
    assert.deepEqual(inline.budgets, { js: 10, css: 20, total: 30 });
  });

  test('returns help without requiring a build directory', () => {
    assert.equal(parseArgs(['--help']).help, true);
    assert.equal(parseArgs(['-h']).help, true);
    assert.equal(parseArgs(['--help', 'dist']).help, true);
  });

  test('requires exactly one build directory', () => {
    assert.throws(() => parseArgs([]), /Missing build directory\./);
    assert.throws(() => parseArgs(['one', 'two']), /Expected one build directory, got 2\./);
  });

  test('rejects unknown options', () => {
    assert.throws(() => parseArgs(['dist', '--nope']), /Unknown option: --nope\./);
  });

  test('rejects missing and invalid option values', () => {
    assert.throws(() => parseArgs(['dist', '--top']), /Missing value for --top\./);
    assert.throws(() => parseArgs(['dist', '--top=']), /Missing value for --top\./);
    assert.throws(() => parseArgs(['dist', '--budget-js']), /Missing value for --budget-js\./);
    assert.throws(() => parseArgs(['dist', '--top=0']), /Invalid value for --top/);
    assert.throws(() => parseArgs(['dist', '--top=-2']), /Invalid value for --top/);
    assert.throws(() => parseArgs(['dist', '--top=1.5']), /Invalid value for --top/);
    assert.throws(() => parseArgs(['dist', '--budget-js=10kb']), /Invalid value for --budget-js/);
    assert.throws(() => parseArgs(['dist', '--budget-total=-5']), /Invalid value for --budget-total/);
  });
});

describe('evaluateBudgets', () => {
  const result = {
    totals: {
      html: { files: 1, raw: 100, gzip: 50 },
      css: { files: 1, raw: 200, gzip: 60 },
      js: { files: 1, raw: 300, gzip: 70 },
      payload: { files: 3, raw: 600, gzip: 180 },
    },
  };

  test('reports nothing when no limits are supplied', () => {
    assert.deepEqual(evaluateBudgets(result), { checks: [], exceeded: false });
    assert.deepEqual(evaluateBudgets(result, { js: null, css: null, total: null }), {
      checks: [],
      exceeded: false,
    });
  });

  test('checks each supplied limit against the matching total', () => {
    const { checks, exceeded } = evaluateBudgets(result, { js: 500, css: 100, total: 1000 });

    assert.deepEqual(checks, [
      { name: 'js', limit: 500, actual: 300, passed: true },
      { name: 'css', limit: 100, actual: 200, passed: false },
      { name: 'total', limit: 1000, actual: 600, passed: true },
    ]);
    assert.equal(exceeded, true);
  });

  test('treats a limit equal to the actual size as passing', () => {
    const { checks, exceeded } = evaluateBudgets(result, { js: 300, total: 600 });

    assert.equal(checks.every((check) => check.passed), true);
    assert.equal(exceeded, false);
  });

  test('skips unsupplied limits while keeping supplied ones', () => {
    const { checks } = evaluateBudgets(result, { css: 1 });

    assert.deepEqual(checks, [{ name: 'css', limit: 1, actual: 200, passed: false }]);
  });
});

describe('formatReport', () => {
  test('prints totals, largest files, excluded counts and the report-only verdict', () => {
    const html = '<h1>gristora</h1>';
    const css = 'body{color:#111}';
    const js = 'x'.repeat(64);
    const root = makeBuildTree({
      'index.html': html,
      'styles/site.css': css,
      'scripts/app.js': js,
      'images/hero.png': 'png',
    });

    const report = formatReport(inventory(root, { top: 1 }));
    const raw = (text) => Buffer.byteLength(text);

    assert.match(report, /^Build payload inventory: /);
    assert.match(report, /Scope: HTML, CSS and JS only\./);
    assert.match(report, new RegExp(`html\\s+1 file\\s+${raw(html)} B raw\\s+\\d+ B gzip`));
    assert.match(report, new RegExp(`css\\s+1 file\\s+${raw(css)} B raw\\s+\\d+ B gzip`));
    assert.match(report, new RegExp(`js\\s+1 file\\s+${raw(js)} B raw\\s+\\d+ B gzip`));
    assert.match(
      report,
      new RegExp(`total\\s+3 files\\s+${raw(html) + raw(css) + raw(js)} B raw\\s+\\d+ B gzip`),
    );
    assert.match(report, /Largest payload files by raw bytes \(top 1\):/);
    assert.match(report, / {2}1\. scripts\/app\.js \(js\): 64 B raw, \d+ B gzip/);
    assert.match(
      report,
      /Excluded from totals: 1 images, 0 fonts, 0 source maps, 0 other files\./,
    );
    assert.match(report, /Skipped entries: none\./);
    assert.match(report, /Budgets: report only, no limits supplied\./);
    assert.match(report, /Result: pass\.$/);
  });

  test('says when there are no payload files', () => {
    const root = makeBuildTree({ 'readme.txt': 'x' });

    assert.match(formatReport(inventory(root)), /Largest payload files: none\./);
    assert.match(formatReport(inventory(root)), /Result: pass\./);
  });

  test('uses the singular "file" for a single file type', () => {
    const root = makeBuildTree({ 'index.html': '<h1>x</h1>' });

    assert.match(formatReport(inventory(root)), /html\s+1 file\b/);
  });

  test('lists skipped entries with their reason', () => {
    const outside = makeBuildTree({ 'secret.js': 'x' });
    const root = makeBuildTree({ 'index.html': '<h1>x</h1>' });
    fs.symlinkSync(path.join(outside, 'secret.js'), path.join(root, 'linked.js'));

    const report = formatReport(inventory(root));

    assert.match(report, /Skipped entries \(1\):/);
    assert.match(report, / {2}linked\.js \(outside-symlink\)/);
  });

  test('prints passing budget lines and a pass verdict', () => {
    const root = makeBuildTree({ 'scripts/app.js': 'x'.repeat(10) });
    const result = inventory(root);
    const { checks } = evaluateBudgets(result, { js: 10, total: 10 });

    const report = formatReport(result, checks);

    assert.match(report, /Budgets \(raw bytes\):/);
    assert.match(report, / {2}js: 10 B <= 10 B limit \(pass\)/);
    assert.match(report, / {2}total: 10 B <= 10 B limit \(pass\)/);
    assert.match(report, /Result: pass\.$/);
  });

  test('prints failing budget lines and an exceeded verdict', () => {
    const root = makeBuildTree({ 'scripts/app.js': 'x'.repeat(10) });
    const result = inventory(root);
    const { checks } = evaluateBudgets(result, { js: 9 });

    const report = formatReport(result, checks);

    assert.match(report, / {2}js: 10 B > 9 B limit \(fail\)/);
    assert.match(report, /Result: budget exceeded\.$/);
  });

  test('groups thousands of bytes for readability', () => {
    const root = makeBuildTree({ 'scripts/big.js': 'x'.repeat(2000) });

    assert.match(formatReport(inventory(root)), /2,000 B raw/);
  });
});

describe('main', () => {
  test('prints usage and exits 0 for --help', () => {
    const output = captureIo();

    const code = main(['--help'], output.io);

    assert.equal(code, 0);
    assert.match(output.stdout(), /^Usage: node marketing-site\/scripts\/check-build-payload\.mjs/);
    assert.match(output.stdout(), /Exit codes: 0 = report only or all budgets pass, 1 = a budget failed, 2 = usage error\./);
    assert.equal(output.stderr(), '');
  });

  test('prints the message plus usage and exits 2 on a usage error', () => {
    const output = captureIo();

    const code = main(['--nope'], output.io);

    assert.equal(code, 2);
    assert.equal(output.stdout(), '');
    assert.match(output.stderr(), /^Unknown option: --nope\.\n\nUsage: /);
  });

  test('exits 2 when the build directory is missing', () => {
    const output = captureIo();

    assert.equal(main([], output.io), 2);
    assert.match(output.stderr(), /^Missing build directory\./);
    assert.equal(output.stdout(), '');
  });

  test('exits 2 when the build directory cannot be read', () => {
    const root = makeBuildTree({ 'index.html': '<h1>x</h1>' });
    const output = captureIo();

    const code = main([path.join(root, 'does-not-exist')], output.io);

    assert.equal(code, 2);
    assert.match(output.stderr(), /cannot read build directory/);
  });

  test('prints the text report and exits 0 without budgets', () => {
    const root = makeBuildTree({ 'index.html': '<h1>gristora</h1>' });
    const output = captureIo();

    const code = main([root], output.io);

    assert.equal(code, 0);
    assert.match(output.stdout(), /Result: pass\./);
    assert.equal(output.stderr(), '');
  });

  test('prints parseable JSON with budget checks and exits 0 when within limits', () => {
    const root = makeBuildTree({ 'scripts/app.js': 'x'.repeat(10) });
    const output = captureIo();

    const code = main([root, '--json', '--top=1', '--budget-js=100'], output.io);

    assert.equal(code, 0);
    assert.equal(output.stderr(), '');
    const payload = JSON.parse(output.stdout());
    assert.equal(payload.buildDir, root);
    assert.equal(payload.largest.length, 1);
    assert.deepEqual(payload.budgets, [{ name: 'js', limit: 100, actual: 10, passed: true }]);
    assert.equal(payload.totals.payload.raw, 10);
  });

  test('exits 1 when a budget is exceeded and still prints the report', () => {
    const root = makeBuildTree({ 'scripts/app.js': 'x'.repeat(10) });
    const output = captureIo();

    const code = main([root, '--budget-js=5'], output.io);

    assert.equal(code, 1);
    assert.match(output.stdout(), /Result: budget exceeded\./);
    assert.equal(output.stderr(), '');
  });

  test('exits 1 when the total budget is exceeded through the JSON path', () => {
    const root = makeBuildTree({
      'index.html': 'x'.repeat(10),
      'styles/site.css': 'x'.repeat(10),
      'scripts/app.js': 'x'.repeat(10),
    });
    const output = captureIo();

    const code = main([root, '--json', '--budget-total=29'], output.io);

    assert.equal(code, 1);
    assert.equal(output.stderr(), '');
    const payload = JSON.parse(output.stdout());
    assert.deepEqual(payload.budgets, [{ name: 'total', limit: 29, actual: 30, passed: false }]);
  });

  test('exits 0 when the total budget exactly matches the payload', () => {
    const root = makeBuildTree({
      'index.html': 'x'.repeat(10),
      'styles/site.css': 'x'.repeat(10),
      'scripts/app.js': 'x'.repeat(10),
    });
    const output = captureIo();

    assert.equal(main([root, '--budget-total=30'], output.io), 0);
    assert.match(output.stdout(), /Result: pass\./);
  });
});
