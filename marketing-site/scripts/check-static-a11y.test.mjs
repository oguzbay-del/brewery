import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkDocument, runCli } from './check-static-a11y.mjs';

const VALID_EN = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>GRISTORA</title>
  </head>
  <body>
    <main>
      <h1>Brew better</h1>
      <img src="/kettle.png" alt="A kettle on a table">
      <a href="/recipes">Recipes</a>
      <a href="/start" aria-label="Start a brew"><svg aria-hidden="true"><path d="M0 0h4"></path></svg></a>
      <a href="/help"><svg><title>Help</title><path d="M0 0h4"></path></svg></a>
      <button type="button">Start</button>
    </main>
  </body>
</html>
`;

function rulesFor(html, expectedLang = 'en') {
  const result = checkDocument('fixture.html', html, { expectedLang });
  return result.issues.map((issue) => issue.rule);
}

function runQuiet(argv, options) {
  let output = '';
  const merged = {
    ...options,
    write: (text) => {
      output += text;
    },
    writeError: (text) => {
      output += text;
    },
  };
  const code = runCli(argv, merged);
  return { code, output };
}

test('a valid document has no finding', () => {
  const result = checkDocument('index.html', VALID_EN, { expectedLang: 'en' });
  assert.deepEqual(result.issues, []);
  assert.ok(result.passed > 0);
});

test('a missing lang attribute is a failure', () => {
  const html = VALID_EN.replace(' lang="en"', '');
  assert.ok(rulesFor(html).includes('html-lang-missing'));
});

test('a lang attribute for the wrong locale is a failure', () => {
  assert.ok(rulesFor(VALID_EN, 'tr').includes('html-lang-mismatch'));
});

test('a missing document title is a failure', () => {
  const html = VALID_EN.replace('<title>GRISTORA</title>', '');
  assert.ok(rulesFor(html).includes('document-title-missing'));
});

test('an empty document title is a failure', () => {
  const html = VALID_EN.replace('<title>GRISTORA</title>', '<title>   </title>');
  assert.ok(rulesFor(html).includes('document-title-missing'));
});

test('a duplicate id is a failure', () => {
  const html = VALID_EN.replace(
    '</main>',
    '<p id="note">A</p><p id="note">B</p></main>',
  );
  assert.ok(rulesFor(html).includes('duplicate-id'));
});

test('an empty alt attribute is decorative and passes', () => {
  const html = VALID_EN.replace('alt="A kettle on a table"', 'alt=""');
  assert.ok(!rulesFor(html).includes('img-alt-missing'));
});

test('a missing alt attribute is a failure', () => {
  const html = VALID_EN.replace('alt="A kettle on a table"', '');
  assert.ok(rulesFor(html).includes('img-alt-missing'));
});

test('an aria-label gives a name to an icon-only link', () => {
  const html = VALID_EN.replace(
    'aria-label="Start a brew"',
    'aria-hidden="false" aria-label="Start"',
  );
  assert.ok(!rulesFor(html).includes('control-name-missing'));
});

test('an icon-only link with a hidden svg has no name', () => {
  const html = VALID_EN.replace(
    '<a href="/recipes">Recipes</a>',
    '<a href="/recipes"><svg aria-hidden="true"><path d="M0 0h4"></path></svg></a>',
  );
  assert.ok(rulesFor(html).includes('control-name-missing'));
});

test('an empty button has no name', () => {
  const html = VALID_EN.replace(
    '<button type="button">Start</button>',
    '<button type="button"></button>',
  );
  assert.ok(rulesFor(html).includes('control-name-missing'));
});

test('a link with a decorative image and an image label has a name', () => {
  const html = VALID_EN.replace(
    '<a href="/recipes">Recipes</a>',
    '<a href="/recipes"><img src="/logo.svg" alt="" aria-label="GRISTORA"></a>',
  );
  assert.ok(!rulesFor(html).includes('control-name-missing'));
});

test('a link with a visible styled span is an uncertain case, not a failure', () => {
  const html = VALID_EN.replace(
    '<a href="/recipes">Recipes</a>',
    '<a href="/recipes"><span class="icon"></span></a>',
  );
  const result = checkDocument('fixture.html', html, { expectedLang: 'en' });
  const uncertain = result.issues.filter((issue) => issue.rule === 'control-name-uncertain');
  assert.equal(uncertain.length, 1);
  assert.equal(uncertain[0].severity, 'uncertain');
  assert.ok(!result.issues.some((issue) => issue.severity === 'fail'));
});

test('a missing main landmark is a failure', () => {
  const html = VALID_EN.replace('<main>', '<div>').replace('</main>', '</div>');
  assert.ok(rulesFor(html).includes('main-landmark-missing'));
});

test('script, style and comment content is ignored', () => {
  const html = VALID_EN.replace(
    '</main>',
    '<script>const template = `<img src="/x.png">`;</script>'
      + '<style>.a{content:"<img>"}</style>'
      + '<!-- <img src="/y.png"> -->'
      + '</main>',
  );
  assert.deepEqual(checkDocument('fixture.html', html, { expectedLang: 'en' }).issues, []);
});

test('the cli uses the locale folder and returns exit status 0 and 1', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'gristora-a11y-'));
  t.after(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  mkdirSync(path.join(directory, 'dist', 'tr'), { recursive: true });
  writeFileSync(path.join(directory, 'dist', 'index.html'), VALID_EN);
  writeFileSync(
    path.join(directory, 'dist', 'tr', 'index.html'),
    VALID_EN.replace('lang="en"', 'lang="tr"'),
  );

  let result = runQuiet(['dist', '--root', 'dist'], { cwd: directory });
  assert.equal(result.code, 0, result.output);

  writeFileSync(
    path.join(directory, 'dist', 'tr', 'broken.html'),
    VALID_EN.replace('lang="en"', 'lang="tr"').replace('alt="A kettle on a table"', ''),
  );

  result = runQuiet(['dist', '--root', 'dist'], { cwd: directory });
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /img-alt-missing/);
  assert.match(result.output, /tr\/broken\.html/);
});

test('the cli reports a locale mismatch from the folder name', (t) => {
  const directory = mkdtempSync(path.join(tmpdir(), 'gristora-a11y-'));
  t.after(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  mkdirSync(path.join(directory, 'dist', 'tr'), { recursive: true });
  writeFileSync(path.join(directory, 'dist', 'tr', 'index.html'), VALID_EN);

  const result = runQuiet(['dist', '--root', 'dist'], { cwd: directory });
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /html-lang-mismatch/);
});

test('a missing input is a usage error', () => {
  const result = runQuiet(['does-not-exist'], { cwd: tmpdir() });
  assert.equal(result.code, 2);
  assert.match(result.output, /input not found/);
});

test('an unknown option is a usage error', () => {
  const result = runQuiet(['--nope'], {});
  assert.equal(result.code, 2);
  assert.match(result.output, /unknown option/);
});

test('--help returns exit status 0', () => {
  const result = runQuiet(['--help'], {});
  assert.equal(result.code, 0);
  assert.match(result.output, /check-static-a11y\.mjs/);
});
