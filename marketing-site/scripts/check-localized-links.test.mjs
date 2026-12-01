import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  canonicalPage,
  checkLinks,
  normalizeBasePath,
  parseHtmlDocument,
  runCheckCli,
} from './check-localized-links.mjs';

/**
 * Build one small HTML document for a fixture.
 *
 * @param {string} body
 * @param {string} [head]
 * @returns {string}
 */
function page(body, head = '') {
  return [
    '<!doctype html>',
    '<html lang="tr">',
    '<head>',
    '<meta charset="utf-8" />',
    head,
    '</head>',
    '<body>',
    body,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/**
 * Write a fixture site into a temporary directory.
 *
 * @param {import('node:test').TestContext} context
 * @param {Record<string, string>} files
 * @returns {string}
 */
function writeSite(context, files) {
  const directory = mkdtempSync(path.join(tmpdir(), 'gristora-links-'));
  const remove = () => rmSync(directory, { recursive: true, force: true });
  if (context && typeof context.after === 'function') context.after(remove);
  else process.on('exit', remove);

  for (const [relativePath, html] of Object.entries(files)) {
    const file = path.join(directory, relativePath);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, html, 'utf8');
  }
  return directory;
}

test('normalizes route keys and base paths', () => {
  assert.equal(canonicalPage('index.html'), '/');
  assert.equal(canonicalPage('/'), '/');
  assert.equal(canonicalPage('/index.html'), '/');
  assert.equal(canonicalPage('/about/'), '/about');
  assert.equal(canonicalPage('/about/index.html'), '/about');
  assert.equal(canonicalPage('/about.html'), '/about');
  assert.equal(canonicalPage('/about/?a=1#team'), '/about');
  assert.equal(normalizeBasePath(''), '');
  assert.equal(normalizeBasePath('/'), '');
  assert.equal(normalizeBasePath('site'), '/site');
  assert.equal(normalizeBasePath('/site/'), '/site');
  assert.equal(normalizeBasePath('https://gristora.example'), '');
  assert.equal(normalizeBasePath('https://gristora.example/site/'), '/site');
});

test('accepts valid internal links, fragments and language pairs', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      [
        '<h1 id="main">Ana sayfa</h1>',
        '<a href="/about/">Hakkımızda</a>',
        '<a href="about/">Hakkımızda (göreli)</a>',
        '<a href="#main">Yukarı</a>',
        '<a href="/about/#team">Ekip</a>',
        '<a href="/">Kök</a>',
        '<a href="/contact">İletişim</a>',
        '<a href="https://example.com/">Dış</a>',
        '<a href="mailto:info@gristora.example">E-posta</a>',
        '<a href="tel:+905551112233">Telefon</a>',
        '<a href="/fonts/app.woff2">Yazı tipi</a>',
        '<a href="//cdn.example.com/app.js">CDN</a>',
      ].join('\n'),
      '<link rel="alternate" hreflang="en" href="/en/" />',
    ),
    'about/index.html': page('<h2 id="team">Ekip</h2><h2 id="café">Kafe</h2>'),
    'contact/index.html': page('<h1>İletişim</h1>'),
    'en/index.html': page('<h1>Home</h1>', '<link rel="alternate" hreflang="tr" href="/" />'),
  });

  const result = checkLinks({ buildDir: directory });

  assert.deepEqual(result.failures, []);
  assert.equal(result.pageCount, 4);
  assert.deepEqual(result.routes, ['/', '/about', '/contact', '/en']);
  assert.equal(result.ignored.length, 5);

  const kinds = new Map(result.ignored.map((item) => [item.href, item.kind]));
  assert.equal(kinds.get('https://example.com/'), 'external');
  assert.equal(kinds.get('//cdn.example.com/app.js'), 'external');
  assert.equal(kinds.get('mailto:info@gristora.example'), 'ignored');
  assert.equal(kinds.get('tel:+905551112233'), 'ignored');
  assert.equal(kinds.get('/fonts/app.woff2'), 'resource');
});

test('ignores comments and raw-text content but keeps real elements', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      [
        '<!-- <a href="/missing-comment/">fake</a><i id="comment-id"></i><a name="comment-name"></a>',
        '<script> --><a href="/site/about/#visible">real</a>',
        '<ScRiPt data-value=">">const x = "<!-- <a href=\'/missing-script/\'>";',
        'const y = "<i id=\'script-id\'></i><a name=\'script-name\'></a>";</sCrIpT>',
        '<style>.x { content: "<a href=\'/missing-style/\'><i id=\'style-id\'></i><a name=\'style-name\'></a>"; }</style>',
        '<a href="/site/about/#legacy">legacy</a>',
      ].join('\n'),
      [
        '<!-- <link rel="alternate" hreflang="en" href="/missing-comment/" /> -->',
        '<script>const link = \'<link rel="alternate" hreflang="en" href="/missing-script/">\';</script>',
        '<link rel="alternate" hreflang="en" href="/site/en/" />',
      ].join('\n'),
    ),
    'about/index.html': page('<h1 id="visible">Visible</h1><a name="legacy"></a>'),
    'en/index.html': page('', '<link rel="alternate" hreflang="tr" href="/site/" />'),
  });

  const result = checkLinks({ buildDir: directory, basePath: '/site' });
  assert.deepEqual(result.failures, []);
  const document = parseHtmlDocument(readFileSync(path.join(directory, 'index.html'), 'utf8'));
  assert.deepEqual([...document.ids], []);
  assert.deepEqual(document.anchors.map((anchor) => anchor.get('href')), [
    '/site/about/#visible',
    '/site/about/#legacy',
  ]);
  assert.equal(document.alternates.length, 1);
});

test('does not accept fragment targets in comments or raw-text content', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      ['comment-id', 'comment-name', 'script-id', 'script-name', 'style-id', 'style-name']
        .map((id) => `<a href="/about/#${id}">${id}</a>`)
        .join('\n'),
    ),
    'about/index.html': page([
      '<!-- <i id="comment-id"></i><a name="comment-name"></a> -->',
      '<script>"<i id=\'script-id\'></i><a name=\'script-name\'></a>"</script>',
      '<style>/* <i id="style-id"></i><a name="style-name"></a> */</style>',
    ].join('\n')),
  });

  const result = checkLinks({ buildDir: directory });
  assert.deepEqual(result.failures.map((failure) => failure.fragment), [
    'comment-id', 'comment-name', 'script-id', 'script-name', 'style-id', 'style-name',
  ]);
  assert.ok(result.failures.every((failure) => failure.code === 'missing-fragment'));
  assert.deepEqual(checkLinks({ buildDir: directory }).failures, result.failures);
  assert.equal(runCheckCli(['--build-dir', directory], { stdout: () => {}, stderr: () => {} }), 1);
});

test('does not accept a language switch in non-rendered content as reciprocal', (t) => {
  const directory = writeSite(t, {
    'index.html': page('', '<link rel="alternate" hreflang="en" href="/en/" />'),
    'en/index.html': page([
      '<!-- <a href="/" hreflang="tr">Turkish</a> -->',
      '<script>"<a href=\'/\' hreflang=\'tr\'>Turkish</a>"</script>',
      '<style>/* <a href="/" hreflang="tr">Turkish</a> */</style>',
    ].join('\n')),
  });

  const result = checkLinks({ buildDir: directory });
  assert.deepEqual(result.failures.map((failure) => failure.code), ['language-switch-mismatch']);
  assert.equal(result.failures[0].target, '/en');
});

test('does not read markup in attributes or unclosed comments and raw-text elements', () => {
  const document = parseHtmlDocument(
    '<div title="<!-- <a href=\'/fake\'> <i id=\'fake\'> -->" id="real"></div>' +
      '<script id="script-element">"<a href=\'/fake-script\'>"',
  );
  assert.deepEqual([...document.ids], ['real', 'script-element']);
  assert.deepEqual(document.anchors, []);
  assert.deepEqual([...parseHtmlDocument('<style id="style-element"></style>').ids], [
    'style-element',
  ]);
  assert.deepEqual(parseHtmlDocument('<!-- <a href="/fake"><i id="fake">').anchors, []);
  assert.deepEqual([...parseHtmlDocument('<!-- <i id="fake">').ids], []);
  assert.deepEqual(parseHtmlDocument('<style><a href="/fake">').anchors, []);
  assert.deepEqual(
    parseHtmlDocument('<script></scripture><a href="/fake"></script><a href="/real"></a>')
      .anchors.map((anchor) => anchor.get('href')),
    ['/real'],
  );
  assert.deepEqual(
    parseHtmlDocument(
      '<script></script data-value="><a href=\'/fake-script\'>"><a href="/real-script"></a>' +
        '<style></style data-value="><a href=\'/fake-style\'>"><a href="/real-style"></a>',
    )
      .anchors.map((anchor) => anchor.get('href')),
    ['/real-script', '/real-style'],
  );
});

test('reports a missing page target', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/missing/">Eksik</a>'),
  });

  const result = checkLinks({ buildDir: directory });

  assert.equal(result.failures.length, 1);
  const [failure] = result.failures;
  assert.equal(failure.code, 'missing-target');
  assert.equal(failure.source, '/');
  assert.equal(failure.href, '/missing/');
  assert.equal(failure.target, '/missing');
});

test('reports a missing fragment target', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/about/#nope">Eksik çapa</a>'),
    'about/index.html': page('<h2 id="team">Ekip</h2>'),
  });

  const result = checkLinks({ buildDir: directory });

  assert.equal(result.failures.length, 1);
  const [failure] = result.failures;
  assert.equal(failure.code, 'missing-fragment');
  assert.equal(failure.source, '/');
  assert.equal(failure.target, '/about');
  assert.equal(failure.fragment, 'nope');
});

test('decodes a percent-encoded fragment', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/about/#caf%C3%A9">Kafe</a>'),
    'about/index.html': page('<h2 id="café">Kafe</h2>'),
  });

  assert.deepEqual(checkLinks({ buildDir: directory }).failures, []);
});

test('resolves relative links against the document directory', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="team/">Takım</a>'),
    'team/index.html': page(
      ['<a href="../about/">Hakkımızda</a>', '<a href="./">Takım</a>', '<a href="member/">Üye</a>'].join(
        '\n',
      ),
    ),
    'team/member/index.html': page('<h1>Üye</h1>'),
    'about/index.html': page('<h1>Hakkımızda</h1>'),
  });

  assert.deepEqual(checkLinks({ buildDir: directory }).failures, []);
});

test('reports a language switch mismatch', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<h1>Ana sayfa</h1>', '<link rel="alternate" hreflang="en" href="/en/" />'),
    'en/index.html': page('<h1>Home</h1>'),
  });

  const result = checkLinks({ buildDir: directory });

  assert.equal(result.failures.length, 1);
  const [failure] = result.failures;
  assert.equal(failure.code, 'language-switch-mismatch');
  assert.equal(failure.source, '/');
  assert.equal(failure.target, '/en');
  assert.equal(failure.lang, 'en');
});

test('reports a language switch without a target page', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<h1>Ana sayfa</h1>', '<link rel="alternate" hreflang="en" href="/en-gb/" />'),
  });

  const result = checkLinks({ buildDir: directory });

  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].code, 'language-switch-missing-target');
  assert.equal(result.failures[0].target, '/en-gb');
});

test('checks a language switch on an anchor and does not need a translation for every route', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/en/" hreflang="en">English</a>'),
    'en/index.html': page('<a href="/" hreflang="tr">Türkçe</a>'),
    'contact/index.html': page('<h1>İletişim</h1>'),
  });

  assert.deepEqual(checkLinks({ buildDir: directory }).failures, []);
});

test('ignores an x-default alternate link', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      '<h1>Ana sayfa</h1>',
      [
        '<link rel="alternate" hreflang="en" href="/en/" />',
        '<link rel="alternate" hreflang="x-default" href="/en/" />',
      ].join('\n'),
    ),
    'en/index.html': page('<h1>Home</h1>', '<link rel="alternate" hreflang="tr" href="/" />'),
  });

  assert.deepEqual(checkLinks({ buildDir: directory }).failures, []);
});

test('supports a site base path in the build output', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      [
        '<a href="/site/about/">Hakkımızda</a>',
        '<a href="/about/">Kısa yol</a>',
        '<a href="/site/">Kök</a>',
      ].join('\n'),
    ),
    'about/index.html': page('<h1 id="team">Ekip</h1><a href="/site/">Kök</a>'),
  });

  assert.deepEqual(checkLinks({ buildDir: directory, basePath: '/site' }).failures, []);
});

test('supports a build that nests the pages under the base path', (t) => {
  const directory = writeSite(t, {
    'site/index.html': page('<a href="/site/about/">Hakkımızda</a>'),
    'site/about/index.html': page('<a href="/site/">Kök</a>'),
  });

  const result = checkLinks({ buildDir: directory, basePath: '/site' });

  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.routes, ['/', '/about']);
});

test('reports the failures in a deterministic order', (t) => {
  const directory = writeSite(t, {
    'index.html': page(
      ['<a href="/b/">b</a>', '<a href="/a/">a</a>', '<a href="/a/#nope">a</a>'].join('\n'),
    ),
    'z/index.html': page('<a href="/missing-z/">z</a>'),
    'a/index.html': page('<a href="/missing-a/">a</a>'),
  });

  const first = checkLinks({ buildDir: directory });
  const second = checkLinks({ buildDir: directory });

  assert.deepEqual(first.failures, second.failures);
  assert.equal(first.failures.length, 4);

  const sources = first.failures.map((item) => item.source);
  assert.deepEqual(sources, [...sources].sort());
  assert.deepEqual(
    first.failures.map((item) => item.code),
    ['missing-fragment', 'missing-target', 'missing-target', 'missing-target'],
  );
});

test('does not change the build output', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/missing/">Eksik</a>'),
  });
  const file = path.join(directory, 'index.html');
  const before = readFileSync(file, 'utf8');

  checkLinks({ buildDir: directory });

  assert.equal(readFileSync(file, 'utf8'), before);
});

test('the CLI returns 0 when every link is valid', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/about/">Hakkımızda</a>'),
    'about/index.html': page('<h1>Hakkımızda</h1>'),
  });
  const lines = [];

  const code = runCheckCli(['--build-dir', directory], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });

  assert.equal(code, 0);
  assert.ok(lines.some((line) => line.startsWith('Pages: 2. Failures: 0.')));
});

test('the CLI returns 1 when a link is broken', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/missing/">Eksik</a>'),
  });
  const lines = [];

  const code = runCheckCli(['--build-dir', directory], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });

  assert.equal(code, 1);
  assert.ok(lines.some((line) => line.startsWith('FAIL missing-target source=/ href=/missing/')));
});

test('the CLI returns 2 when the build directory does not exist', (t) => {
  const directory = writeSite(t, {});
  const lines = [];

  const code = runCheckCli([`--build-dir=${path.join(directory, 'missing')}`], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });

  assert.equal(code, 2);
  assert.ok(lines.some((line) => line.startsWith('Build directory not found:')));
});

test('the CLI returns 2 for an unknown option', () => {
  const lines = [];

  const code = runCheckCli(['--unknown'], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });

  assert.equal(code, 2);
  assert.ok(lines.some((line) => line.startsWith('Unknown option: --unknown')));
});

test('the CLI prints JSON on request', (t) => {
  const directory = writeSite(t, {
    'index.html': page('<a href="/missing/">Eksik</a>'),
  });
  const lines = [];

  const code = runCheckCli(['--build-dir', directory, '--json'], {
    stdout: (line) => lines.push(line),
    stderr: (line) => lines.push(line),
  });

  assert.equal(code, 1);
  const payload = JSON.parse(lines.join('\n'));
  assert.equal(payload.pageCount, 1);
  assert.equal(payload.failures.length, 1);
  assert.equal(payload.failures[0].code, 'missing-target');
});
