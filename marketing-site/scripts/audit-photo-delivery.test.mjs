import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { auditPhotoDelivery } from './audit-photo-delivery.mjs';

function createDist(t) {
  const dist = mkdtempSync(path.join(tmpdir(), 'photo-audit-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  return dist;
}

function writePage(dist, relativeFile, body) {
  const file = path.join(dist, relativeFile);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `<!doctype html><html><body>${body}</body></html>`);
}

function pictureFixture(options = {}) {
  const key = options.key ?? 'feature-custom';
  const avifWidths = options.avifWidths ?? [640, 960];
  const webpWidths = options.webpWidths ?? [640, 960];
  const fallbackWidths = options.fallbackWidths ?? [640, 960];
  const fallbackExtension = options.fallbackExtension ?? 'jpg';
  const alt = options.alt ?? 'A photo';
  const width = options.width ?? 960;
  const height = options.height ?? 640;
  const base = (options.base ?? '').replace(/\/$/, '');
  const prefix = `${base}/images/photos`;
  const urlFor = (imageWidth, extension) => `${prefix}/${key}-${imageWidth}.${extension}`;
  const srcsetFor = (widths, extension) => widths
    .map((imageWidth) => `${urlFor(imageWidth, extension)} ${imageWidth}w`)
    .join(', ');
  const fallbackUrls = fallbackWidths.map((imageWidth) => urlFor(imageWidth, fallbackExtension));
  const fallbackSrc = fallbackUrls[0];
  const urls = [
    ...avifWidths.map((imageWidth) => urlFor(imageWidth, 'avif')),
    ...webpWidths.map((imageWidth) => urlFor(imageWidth, 'webp')),
    ...fallbackUrls,
  ];

  return {
    html: `<picture class="page-photo">
  <source type="image/avif" srcset="${srcsetFor(avifWidths, 'avif')}" sizes="(min-width: 900px) 896px, 100vw">
  <source type="image/webp" srcset="${srcsetFor(webpWidths, 'webp')}" sizes="(min-width: 900px) 896px, 100vw">
  <img src="${fallbackSrc}" srcset="${srcsetFor(fallbackWidths, fallbackExtension)}" sizes="(min-width: 900px) 896px, 100vw" width="${width}" height="${height}" alt="${alt}" loading="lazy" fetchpriority="low">
</picture>`,
    urls: [...new Set(urls)],
  };
}

function writePhotoFiles(dist, urls) {
  for (const url of urls) {
    const pathname = url.startsWith('http') ? new URL(url).pathname : url.split(/[?#]/)[0];
    const marker = '/images/photos/';
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex === -1) {
      throw new Error(`Not a photo URL: ${url}`);
    }

    const relative = pathname.slice(markerIndex + 1);
    const file = path.join(dist, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, 'fixture');
  }
}

function issueCodes(report) {
  return new Set(report.issues.map((issue) => issue.code));
}

test('valid picture with a base path has no findings', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture({ base: '/gristora' });

  writePage(dist, 'index.html', picture.html);
  writePhotoFiles(dist, picture.urls);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.summary.pagesScanned, 1);
  assert.equal(report.summary.picturesScanned, 1);
  assert.equal(report.issues.length, 0);
  assert.equal(report.pages[0].pictures[0].photoKey, 'feature-custom');
});

test('missing generated file is reported', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture({ avifWidths: [640, 960] });

  writePage(dist, 'index.html', picture.html);
  writePhotoFiles(dist, picture.urls.filter((url) => !url.endsWith('-960.avif')));

  const report = auditPhotoDelivery({ distDir: dist });

  assert.ok(report.issues.some(
    (issue) => issue.code === 'missing_file' && issue.details.url.endsWith('-960.avif'),
  ));
});

test('malformed and duplicate srcset candidates are reported', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture();
  const html = picture.html.replace(
    /<source type="image\/avif"[^>]*>/,
    '<source type="image/avif" srcset="/images/photos/feature-custom-640.avif 640w, /images/photos/feature-custom-640.avif 640w, /images/photos/feature-custom-960.avif 960q" sizes="100vw">',
  );

  writePage(dist, 'index.html', html);
  writePhotoFiles(dist, picture.urls);

  const codes = issueCodes(auditPhotoDelivery({ distDir: dist }));

  assert.ok(codes.has('duplicate_candidate'));
  assert.ok(codes.has('malformed_candidate'));
});

test('missing alt text is reported', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture({ alt: '' });

  writePage(dist, 'index.html', picture.html);
  writePhotoFiles(dist, picture.urls);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.ok(report.issues.some((issue) => issue.code === 'missing_alt'));
});

test('locale parity differences are reported', (t) => {
  const dist = createDist(t);
  const one = pictureFixture({ key: 'feature-one' });
  const two = pictureFixture({ key: 'feature-two' });

  writePage(dist, 'index.html', one.html);
  writePage(dist, 'tr/index.html', `${one.html}${two.html}`);
  writePhotoFiles(dist, [...new Set([...one.urls, ...two.urls])]);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.localeComparisons.length, 1);

  const difference = report.localeComparisons[0].differences
    .find((item) => item.photoKey === 'feature-two');

  assert.ok(difference);
  assert.equal(difference.enCount, 0);
  assert.equal(difference.trCount, 1);
  assert.ok(report.issues.some(
    (issue) => issue.code === 'locale_parity' && issue.details.photoKey === 'feature-two',
  ));
});

test('locale candidate differences are reported when counts match', (t) => {
  const dist = createDist(t);
  const en = pictureFixture({
    key: 'feature-custom',
    avifWidths: [640, 960],
    webpWidths: [640, 960],
    fallbackWidths: [640, 960],
  });
  const tr = pictureFixture({
    key: 'feature-custom',
    avifWidths: [640, 896],
    webpWidths: [640, 896],
    fallbackWidths: [640, 896],
  });

  writePage(dist, 'index.html', en.html);
  writePage(dist, 'tr/index.html', tr.html);
  writePhotoFiles(dist, [...new Set([...en.urls, ...tr.urls])]);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.localeComparisons.length, 1);

  const difference = report.localeComparisons[0].differences
    .find((item) => item.photoKey === 'feature-custom');

  assert.ok(difference);
  assert.equal(difference.enCount, 1);
  assert.equal(difference.trCount, 1);
  assert.equal(difference.urlDifference, true);

  const mismatch = report.issues.find(
    (issue) => issue.code === 'locale_candidate_mismatch'
      && issue.details.photoKey === 'feature-custom',
  );

  assert.ok(mismatch);
  assert.equal(mismatch.severity, 'warning');
  assert.equal(report.summary.localeCandidateMismatches, 1);
});

test('locale pages with identical candidates and counts have no findings', (t) => {
  const dist = createDist(t);
  const en = pictureFixture({ key: 'feature-custom', base: '/gristora' });
  const tr = pictureFixture({ key: 'feature-custom', base: '/gristora' });

  writePage(dist, 'index.html', en.html);
  writePage(dist, 'tr/index.html', tr.html);
  writePhotoFiles(dist, en.urls);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.localeComparisons.length, 0);
  assert.equal(report.issues.length, 0);
});

test('curated photo uses AVIF, WebP and JPEG fallback', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture({
    key: 'feature-fermentation-monitoring',
    avifWidths: [640, 896],
    webpWidths: [640, 896],
    fallbackWidths: [640, 896],
  });

  writePage(dist, 'index.html', picture.html);
  writePhotoFiles(dist, picture.urls);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.summary.curatedPictures, 1);
  assert.equal(report.issues.length, 0);
});

test('curated photo reports a non-JPEG fallback', (t) => {
  const dist = createDist(t);
  const picture = pictureFixture({
    key: 'feature-fermentation-monitoring',
    avifWidths: [640, 896],
    webpWidths: [640, 896],
    fallbackExtension: 'avif',
    fallbackWidths: [640, 896],
  });

  writePage(dist, 'index.html', picture.html);
  writePhotoFiles(dist, picture.urls);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.ok(report.issues.some((issue) => issue.code === 'missing_jpeg_fallback'));
});

test('unrelated images are ignored', (t) => {
  const dist = createDist(t);

  writePage(dist, 'index.html', `
    <img src="/images/logo.svg" alt="Logo" width="32" height="32">
    <picture>
      <source type="image/avif" srcset="/_astro/hero-640.avif 640w">
      <img src="/_astro/hero-640.jpg" alt="Hero" width="640" height="480">
    </picture>
    <img src="/images/photos-not/team.jpg" alt="Team" width="640" height="480">
  `);

  const report = auditPhotoDelivery({ distDir: dist });

  assert.equal(report.summary.picturesScanned, 0);
  assert.equal(report.issues.length, 0);
});
