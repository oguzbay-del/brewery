import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { auditBrandConsistency } from './audit-brand-consistency.mjs';

function createFixture() {
  return mkdtempSync(path.join(tmpdir(), 'brand-audit-'));
}

function writeText(root, relative, content) {
  const fullPath = path.join(root, relative);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, 'utf8');
}

function writeBuffer(root, relative, content) {
  const fullPath = path.join(root, relative);
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content);
}

function cleanup(t, root) {
  t.after(() => rmSync(root, { recursive: true, force: true }));
}

function codes(report) {
  return report.findings.map((finding) => finding.code);
}

test('collects positive evidence for web, iOS and marketing fixtures', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA</title>',
    '<meta name="theme-color" content="#0B2F26">',
    '<link rel="icon" href="/favicon.svg">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'));
  writeText(root, 'web/public/manifest.webmanifest', JSON.stringify({
    name: 'GRISTORA',
    short_name: 'GRISTORA',
    icons: [{ src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }));
  writeText(root, 'web/public/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  writeText(root, 'ios/Demleme/Info.plist', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    '<key>CFBundleDisplayName</key>',
    '<string>GRISTORA</string>',
    '</dict>',
    '</plist>',
  ].join('\n'));
  writeText(root, 'ios/Demleme/Assets.xcassets/AppIcon.appiconset/Contents.json', JSON.stringify({
    images: [{
      filename: 'Icon-App-1024x1024@1x.png',
      idiom: 'ios-marketing',
      scale: '1x',
      size: '1024x1024',
    }],
  }));
  writeBuffer(root, 'ios/Demleme/Assets.xcassets/AppIcon.appiconset/Icon-App-1024x1024@1x.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  writeText(root, 'marketing-site/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA - Brewing software</title>',
    '<meta property="og:title" content="GRISTORA - Brewing software">',
    '<meta property="og:site_name" content="GRISTORA">',
    '<meta property="og:image" content="/og-image.png">',
    '<link rel="icon" href="/favicon.svg">',
    '</head>',
    '<body>',
    '<img src="/logo.svg" alt="GRISTORA">',
    '</body>',
    '</html>',
  ].join('\n'));
  writeBuffer(root, 'marketing-site/public/og-image.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1]));
  writeText(root, 'marketing-site/public/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  writeText(root, 'marketing-site/public/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  const report = auditBrandConsistency({ root });

  assert.equal(report.summary.findingCount, 0);
  assert.equal(report.summary.warningCount, 0);
  assert.equal(report.summary.missingEvidence, 0);
  assert.deepEqual(report.surfaces.web.names, ['GRISTORA']);
  assert.deepEqual(report.surfaces.ios.names, ['GRISTORA']);
  assert.deepEqual(report.surfaces.marketing.names, ['GRISTORA']);

  const webTitle = report.sources
    .find((source) => source.path === 'web/index.html')
    .fields
    .find((field) => field.key === 'title');
  assert.equal(webTitle.role, 'name');
  assert.equal(webTitle.line, 4);

  const marketingTitle = report.sources
    .find((source) => source.path === 'marketing-site/index.html')
    .fields
    .find((field) => field.key === 'title');
  assert.equal(marketingTitle.role, 'title');

  const webAsset = report.assets.find((asset) => asset.path === 'web/public/favicon.svg');
  assert.ok(webAsset);
  assert.ok(webAsset.roles.includes('favicon'));
  assert.equal(webAsset.assetClass, 'product');
  assert.match(webAsset.sha256, /^[0-9a-f]{64}$/);

  const appIcon = report.assets.find((asset) => asset.path.endsWith('Icon-App-1024x1024@1x.png'));
  assert.ok(appIcon);
  assert.equal(appIcon.assetClass, 'product');
  assert.ok(appIcon.roles.includes('app-icon-image'));

  const marketingAsset = report.assets.find((asset) => asset.path === 'marketing-site/public/og-image.png');
  assert.ok(marketingAsset);
  assert.equal(marketingAsset.assetClass, 'marketing');
  assert.ok(marketingAsset.roles.includes('og-image'));

  const faviconComparison = report.comparisons.find((comparison) => comparison.role === 'favicon');
  assert.ok(faviconComparison);
  assert.equal(faviconComparison.assets.length, 2);
  assert.equal(new Set(faviconComparison.assets.map((asset) => asset.sha256)).size, 1);

  const manifestReference = report.references.find((reference) => (
    reference.key === 'link:manifest' && reference.source === 'web/index.html'
  ));
  assert.equal(manifestReference.status, 'found');
  assert.equal(manifestReference.path, 'web/public/manifest.webmanifest');
});

test('reads the iOS name and app icon name from the Xcode project', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'ios/GRISTORA.xcodeproj/project.pbxproj', [
    '// !$*UTF8*$!',
    '{',
    '\tobjects = {',
    '\t\tABC123 = {',
    '\t\t\tbuildSettings = {',
    '\t\t\t\tASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;',
    '\t\t\t\tINFOPLIST_KEY_CFBundleDisplayName = GRISTORA;',
    '\t\t\t\tPRODUCT_BUNDLE_IDENTIFIER = app.gristora;',
    '\t\t\t};',
    '\t\t};',
    '\t};',
    '}',
  ].join('\n'));

  const report = auditBrandConsistency({ root });

  const project = report.sources.find((source) => source.path.endsWith('project.pbxproj'));
  assert.ok(project);
  const displayName = project.fields.find((field) => field.key === 'INFOPLIST_KEY_CFBundleDisplayName');
  assert.equal(displayName.value, 'GRISTORA');
  assert.equal(displayName.line, 7);
  assert.deepEqual(report.surfaces.ios.names, ['GRISTORA']);

  // The project names the icon set. The image files are still absent.
  assert.ok(report.missing.some((item) => item.surface === 'ios' && item.role === 'app-icon'));
  assert.ok(report.findings.some((finding) => (
    finding.code === 'EVIDENCE_MISSING'
    && finding.surface === 'ios'
    && finding.message.includes('app icon')
  )));
});

test('reports missing evidence and missing references honestly', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA</title>',
    '<link rel="icon" href="/missing.svg">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'));

  const report = auditBrandConsistency({ root });

  assert.deepEqual(report.surfaces.web.names, ['GRISTORA']);
  assert.ok(report.missing.some((item) => item.surface === 'web' && item.role === 'icon'));
  assert.ok(report.missing.some((item) => item.surface === 'ios' && item.role === 'name'));
  assert.ok(report.missing.some((item) => item.surface === 'marketing' && item.role === 'name'));
  assert.ok(report.missing.some((item) => item.surface === 'marketing' && item.role === 'title'));
  assert.ok(codes(report).includes('EVIDENCE_MISSING'));

  const missingReference = report.findings.find((finding) => finding.code === 'REFERENCE_MISSING');
  assert.ok(missingReference);
  assert.deepEqual(missingReference.sources, [{ path: 'web/index.html', line: 5 }]);
  assert.match(missingReference.message, /\/missing\.svg/);

  const record = report.references.find((reference) => reference.value === '/missing.svg');
  assert.equal(record.status, 'missing');
  assert.deepEqual(record.candidates, ['web/public/missing.svg', 'web/missing.svg', 'web/src/missing.svg']);
});

test('reports differing names and marketing title mismatches', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/public/manifest.webmanifest', JSON.stringify({
    name: 'GRISTORA',
    short_name: 'GRISTORA',
  }));
  writeText(root, 'ios/Demleme/Info.plist', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    '<key>CFBundleDisplayName</key>',
    '<string>DEMLEME</string>',
    '</dict>',
    '</plist>',
  ].join('\n'));
  writeText(root, 'marketing-site/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA</title>',
    '<meta property="og:title" content="GRISTORA Brewing">',
    '<meta property="og:site_name" content="GRISTORA">',
    '<meta property="og:image" content="/og-image.png">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'));
  writeBuffer(root, 'marketing-site/public/og-image.png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  const report = auditBrandConsistency({ root });

  const nameMismatch = report.findings.find((finding) => finding.code === 'NAME_MISMATCH');
  assert.ok(nameMismatch);
  assert.equal(nameMismatch.severity, 'warning');
  assert.match(nameMismatch.message, /GRISTORA/);
  assert.match(nameMismatch.message, /DEMLEME/);
  assert.ok(nameMismatch.sources.some((source) => source.path === 'ios/Demleme/Info.plist'));

  const titleMismatch = report.findings.find((finding) => finding.code === 'MARKETING_TITLE_OG_MISMATCH');
  assert.ok(titleMismatch);
  assert.match(titleMismatch.message, /GRISTORA Brewing/);
});

test('reports differing asset hashes as evidence only', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/index.html', '<!doctype html><html><head><title>GRISTORA</title><link rel="icon" href="/favicon.svg"></head></html>');
  writeText(root, 'web/public/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  writeText(root, 'marketing-site/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA</title>',
    '<meta property="og:title" content="GRISTORA">',
    '<meta property="og:site_name" content="GRISTORA">',
    '<meta property="og:image" content="/og-image.png">',
    '<link rel="icon" href="/favicon.svg">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'));
  writeText(root, 'marketing-site/public/favicon.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>');
  writeText(root, 'marketing-site/public/og-image.png', 'not a real png');

  const report = auditBrandConsistency({ root });

  const differs = report.findings.filter((finding) => finding.code === 'ASSET_HASH_DIFFERS');
  assert.equal(differs.length, 1);
  assert.equal(differs[0].severity, 'info');
  assert.match(differs[0].message, /does not show a wrong logo/);

  const comparison = report.comparisons.find((item) => item.role === 'favicon');
  assert.equal(new Set(comparison.assets.map((asset) => asset.sha256)).size, 2);
  assert.match(comparison.note, /Different bytes do not prove a wrong logo/);
});

test('rejects references outside the allowed surface paths', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/index.html', [
    '<!doctype html>',
    '<html>',
    '<head>',
    '<title>GRISTORA</title>',
    '<link rel="icon" href="../ios/Demleme/Info.plist">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'));
  writeText(root, 'ios/Demleme/Info.plist', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    '<key>CFBundleDisplayName</key>',
    '<string>GRISTORA</string>',
    '</dict>',
    '</plist>',
  ].join('\n'));

  const report = auditBrandConsistency({ root });

  const invalid = report.findings.find((finding) => finding.code === 'REFERENCE_INVALID');
  assert.ok(invalid);
  assert.equal(invalid.surface, 'web');
  assert.deepEqual(invalid.sources, [{ path: 'web/index.html', line: 5 }]);
  assert.ok(!report.findings.some((finding) => finding.code === 'REFERENCE_MISSING'));
  assert.ok(!report.assets.some((asset) => asset.path === 'ios/Demleme/Info.plist'));
});

test('produces the same report for the same fixture', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/index.html', '<!doctype html><html><head><title>GRISTORA</title></head></html>');
  writeText(root, 'ios/Demleme/Info.plist', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    '<key>CFBundleDisplayName</key>',
    '<string>GRISTORA</string>',
    '</dict>',
    '</plist>',
  ].join('\n'));

  const first = JSON.stringify(auditBrandConsistency({ root }));
  const second = JSON.stringify(auditBrandConsistency({ root }));
  assert.equal(first, second);
});

test('reports an unparsable manifest without failing the run', (t) => {
  const root = createFixture();
  cleanup(t, root);

  writeText(root, 'web/public/manifest.webmanifest', '{ "name": ');

  const report = auditBrandConsistency({ root });

  const parseError = report.findings.find((finding) => finding.code === 'JSON_PARSE_ERROR');
  assert.ok(parseError);
  assert.equal(parseError.sources[0].path, 'web/public/manifest.webmanifest');
  assert.equal(report.sources.find((source) => source.path === 'web/public/manifest.webmanifest').parseError.length > 0, true);
});
