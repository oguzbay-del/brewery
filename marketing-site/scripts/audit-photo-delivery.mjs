#!/usr/bin/env node
/**
 * Read-only audit of photo delivery in the built marketing site.
 *
 * Usage:
 *   node scripts/audit-photo-delivery.mjs [options]
 *
 * Options:
 *   --dist <dir>       Built site directory. Default: ./dist
 *   --output <file>    Write the JSON report to a file.
 *   --json             Print JSON only. JSON is already the default stdout output.
 *   --summary-only     Print the readable summary only.
 *   --strict           Exit with code 1 when the report has errors or warnings.
 *   --fail-on-findings Alias for --strict.
 *   --quiet            Do not print the readable summary.
 *   --help             Show this help.
 *
 * The default command prints JSON to stdout and the readable summary to stderr.
 * Findings are report-only unless --strict is given. A missing or unreadable dist
 * directory exits with code 2.
 *
 * The audit compares EN/TR photo placement by picture count and by normalized
 * generated source URLs. URL differences with equal counts are report-only
 * warnings: an intentional locale-specific image is a finding, not a defect.
 *
 * This script uses Node.js built-ins only. It does not change generated assets.
 */

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA = 'gristora.photo-delivery-audit/v1';
const CURATED_WIDTHS = [640, 896];
const CURATED_PHOTO_KEYS = new Set([
  'feature-fermentation-monitoring',
  'feature-equipment-calibration',
  'feature-planning-scheduling',
  'feature-inventory-costing',
  'feature-production-management',
  'feature-quality-laboratory',
  'feature-packaging-compliance',
  'feature-team-notifications',
  'feature-connected-devices',
  'feature-imports-exports-tools',
  'feature-platform-security-data',
  'feature-analytics-reports',
]);

const HELP_TEXT = `Usage:
  node scripts/audit-photo-delivery.mjs [options]

Options:
  --dist <dir>        Built site directory. Default: ./dist
  --output <file>     Write the JSON report to a file.
  --json              Print JSON only. JSON is already the default stdout output.
  --summary-only      Print the readable summary only.
  --strict            Exit with code 1 when the report has errors or warnings.
  --fail-on-findings  Alias for --strict.
  --quiet             Do not print the readable summary.
  --help              Show this help.

The default command prints JSON to stdout and the summary to stderr.
Findings are report-only unless --strict is given.`;

export class AuditInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuditInputError';
  }
}

export function auditPhotoDelivery(options = {}) {
  const distDir = path.resolve(options.distDir ?? path.join(process.cwd(), 'dist'));

  if (!existsSync(distDir)) {
    throw new AuditInputError(`The dist directory does not exist: ${distDir}`);
  }

  let distStat;
  try {
    distStat = statSync(distDir);
  } catch {
    throw new AuditInputError(`Cannot read the dist directory: ${distDir}`);
  }

  if (!distStat.isDirectory()) {
    throw new AuditInputError(`The dist path is not a directory: ${distDir}`);
  }

  const htmlFiles = listHtmlFiles(distDir);
  const pages = [];

  for (const file of htmlFiles) {
    const pageFile = toPosix(path.relative(distDir, file));
    let html;
    try {
      html = readFileSync(file, 'utf8');
    } catch {
      throw new AuditInputError(`Cannot read HTML file: ${pageFile}`);
    }
    pages.push(analyzePage(html, { pageFile, distDir }));
  }

  pages.sort((a, b) => a.file.localeCompare(b.file, 'en'));

  const pageIssues = pages.flatMap((page) => page.issues);
  const pictureIssues = pages.flatMap((page) => page.pictures.flatMap((picture) => picture.issues));
  const { comparisons: localeComparisons, checked: localePairsChecked } = compareLocales(pages);

  const parityIssues = [];
  for (const comparison of localeComparisons) {
    for (const difference of comparison.differences) {
      const countDiffers = difference.enCount !== difference.trCount;
      const urlDiffers = Boolean(difference.urlDifference);
      const context = {
        pagePath: comparison.page,
        locale: null,
        pictureIndex: null,
        photoKey: difference.photoKey,
      };

      if (countDiffers) {
        parityIssues.push(createIssue(
          context,
          'locale_parity',
          'warning',
          `Photo placement differs between locales on ${comparison.page}: ${difference.photoKey} (en=${difference.enCount}, tr=${difference.trCount}).`,
          difference,
        ));
      } else if (urlDiffers) {
        parityIssues.push(createIssue(
          context,
          'locale_candidate_mismatch',
          'warning',
          `Photo candidates differ between locales on ${comparison.page}: ${difference.photoKey} uses different generated URLs.`,
          difference,
        ));
      }
    }
  }

  const issues = [...pageIssues, ...pictureIssues, ...parityIssues];
  sortIssues(issues);

  const pictures = pages.flatMap((page) => page.pictures);
  const summary = {
    pagesScanned: pages.length,
    picturesScanned: pictures.length,
    curatedPictures: pictures.filter((picture) => CURATED_PHOTO_KEYS.has(picture.photoKey)).length,
    localePairsChecked,
    localeComparisons: localeComparisons.length,
    localeDifferences: localeComparisons.reduce(
      (total, comparison) => total + comparison.differences.length,
      0,
    ),
    localeCandidateMismatches: issues.filter(
      (issue) => issue.code === 'locale_candidate_mismatch',
    ).length,
    issues: issues.length,
    errors: issues.filter((issue) => issue.severity === 'error').length,
    warnings: issues.filter((issue) => issue.severity === 'warning').length,
    infos: issues.filter((issue) => issue.severity === 'info').length,
    missingFiles: issues.filter((issue) => issue.code === 'missing_file').length,
  };

  return {
    schema: SCHEMA,
    summary,
    pages,
    localeComparisons,
    issues,
  };
}

export function formatSummary(report) {
  const { summary } = report;
  const lines = [
    `Photo delivery audit: ${summary.pagesScanned} page(s), ${summary.picturesScanned} photo picture(s), ${summary.curatedPictures} curated.`,
    `Findings: ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.infos} info(s).`,
  ];

  if (summary.localePairsChecked > 0) {
    lines.push(`Locale pairs checked: ${summary.localePairsChecked}; pairs with differences: ${summary.localeComparisons}.`);
  }

  if (report.issues.length === 0) {
    lines.push('No findings.');
    return lines.join('\n');
  }

  lines.push('Issue details:');
  for (const issue of report.issues) {
    const where = issue.pictureIndex === null
      ? issue.page
      : `${issue.page} picture ${issue.pictureIndex}`;
    lines.push(`  ${issue.severity.toUpperCase()} ${where} [${issue.code}] ${issue.message}`);
  }

  return lines.join('\n');
}

function listHtmlFiles(root) {
  const files = [];

  function walk(dir) {
    const entries = readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, 'en'));

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        files.push(fullPath);
      }
    }
  }

  walk(root);
  return files;
}

function analyzePage(html, { pageFile, distDir }) {
  const { pagePath, locale } = pagePathInfo(pageFile);
  const pageIssues = [];
  const openPictures = (html.match(/<picture\b/gi) ?? []).length;
  const closePictures = (html.match(/<\/picture\s*>/gi) ?? []).length;

  if (openPictures !== closePictures) {
    pageIssues.push(createIssue(
      { pagePath, locale, pictureIndex: null, photoKey: null },
      'malformed_markup',
      'error',
      `The page has ${openPictures} <picture> opening tag(s) and ${closePictures} closing tag(s).`,
      { openPictures, closePictures },
    ));
  }

  const pictures = [];
  const pattern = /<picture\b[^>]*>([\s\S]*?)<\/picture>/gi;
  let match;
  let pictureIndex = 0;

  while ((match = pattern.exec(html)) !== null) {
    const picture = analyzePicture(match[1], {
      pagePath,
      locale,
      distDir,
      pictureIndex,
    });
    if (picture) pictures.push(picture);
    pictureIndex += 1;
  }

  return {
    file: pageFile,
    page: pagePath,
    locale,
    pictures,
    issues: pageIssues,
  };
}

function analyzePicture(innerHtml, { pagePath, locale, distDir, pictureIndex }) {
  const sourceTags = [...innerHtml.matchAll(/<source\b[^>]*>/gi)].map((match) => match[0]);
  const imgMatch = innerHtml.match(/<img\b[^>]*>/i);
  const sources = sourceTags.map(parseSourceTag);

  for (const source of sources) {
    source.candidates = source.candidates.map((candidate) => decorateCandidate(distDir, candidate));
  }

  const fallback = imgMatch ? parseFallbackTag(imgMatch[0]) : null;
  if (fallback) {
    fallback.srcInfo = fallback.src
      ? decorateCandidate(distDir, {
        url: fallback.src,
        descriptor: '',
        width: null,
        density: null,
        malformed: false,
      })
      : null;
    fallback.candidates = fallback.srcsetCandidates.map(
      (candidate) => decorateCandidate(distDir, candidate),
    );
  }

  const sourceUrls = sources.flatMap(
    (source) => source.candidates.map((candidate) => candidate.url).filter(Boolean),
  );
  const fallbackUrls = fallback
    ? [fallback.src, ...fallback.candidates.map((candidate) => candidate.url)].filter(Boolean)
    : [];
  const photoUrls = unique([...sourceUrls, ...fallbackUrls].filter(isPhotoUrl));

  if (photoUrls.length === 0) {
    return null;
  }

  const photoKey = derivePhotoKey(photoUrls[0]);
  const issues = [];
  const addIssue = (code, severity, message, details = {}) => {
    issues.push(createIssue(
      { pagePath, locale, pictureIndex, photoKey },
      code,
      severity,
      message,
      details,
    ));
  };

  if (!fallback) {
    addIssue('missing_fallback', 'error', 'Photo picture has no <img> fallback.');
  }

  const seenSourceUrls = new Map();
  sources.forEach((source, sourceIndex) => {
    const typeLabel = source.type ?? '(missing type)';

    if (!source.srcset || !source.srcset.trim()) {
      addIssue('empty_srcset', 'error', `Source ${typeLabel} has no srcset.`, {
        sourceType: source.type,
      });
    }

    if (!source.type) {
      addIssue('missing_source_type', 'warning', 'Photo source has no type attribute.', {
        sourceIndex,
      });
    }

    const seenUrls = new Set();
    const seenDescriptors = new Set();

    for (const candidate of source.candidates) {
      if (!candidate.url) {
        addIssue('malformed_candidate', 'error', `Source ${typeLabel} has a candidate without a URL.`, {
          sourceType: source.type,
        });
        continue;
      }

      const malformedWidth = candidate.width !== null && candidate.width <= 0;
      const malformedDensity = candidate.density !== null && candidate.density <= 0;
      if (candidate.malformed || malformedWidth || malformedDensity) {
        addIssue(
          'malformed_candidate',
          'error',
          `Source ${typeLabel} has a malformed candidate: ${candidate.url} ${candidate.descriptor}`.trim(),
          {
            sourceType: source.type,
            url: candidate.url,
            descriptor: candidate.descriptor,
          },
        );
      }

      if (seenUrls.has(candidate.url)) {
        addIssue('duplicate_candidate', 'error', `Source ${typeLabel} repeats a candidate URL: ${candidate.url}`, {
          sourceType: source.type,
          url: candidate.url,
        });
      }
      seenUrls.add(candidate.url);

      if (candidate.descriptor) {
        if (seenDescriptors.has(candidate.descriptor)) {
          addIssue(
            'duplicate_candidate',
            'error',
            `Source ${typeLabel} repeats a candidate descriptor: ${candidate.descriptor}`,
            { sourceType: source.type, descriptor: candidate.descriptor },
          );
        }
        seenDescriptors.add(candidate.descriptor);
      }

      if (candidate.exists === false) {
        addIssue('missing_file', 'error', `Generated source file is missing: ${candidate.url}`, {
          url: candidate.url,
          file: candidate.file,
        });
      }

      if (seenSourceUrls.has(candidate.url) && seenSourceUrls.get(candidate.url) !== sourceIndex) {
        addIssue('duplicate_candidate', 'error', `A candidate URL is used by more than one source: ${candidate.url}`, {
          url: candidate.url,
          sourceType: source.type,
        });
      } else {
        seenSourceUrls.set(candidate.url, sourceIndex);
      }
    }
  });

  if (fallback) {
    if (!fallback.src && (!fallback.srcset || !fallback.srcset.trim())) {
      addIssue('missing_fallback', 'error', 'Photo fallback has no src or srcset.');
    }

    if (!fallback.alt || !fallback.alt.trim()) {
      addIssue('missing_alt', 'error', 'Photo fallback has no nonempty alt text.');
    }

    if (fallback.width === null || fallback.height === null) {
      addIssue('missing_dimensions', 'error', 'Photo fallback has no positive width and height.', {
        width: fallback.rawWidth,
        height: fallback.rawHeight,
      });
    }

    if (fallback.srcInfo && fallback.srcInfo.exists === false) {
      addIssue('missing_file', 'error', `Generated fallback file is missing: ${fallback.srcInfo.url}`, {
        url: fallback.srcInfo.url,
        file: fallback.srcInfo.file,
      });
    }

    const seenFallbackUrls = new Set();
    const seenFallbackDescriptors = new Set();

    for (const candidate of fallback.candidates) {
      if (!candidate.url) {
        addIssue('malformed_candidate', 'error', 'Photo fallback srcset has a candidate without a URL.');
        continue;
      }

      const malformedWidth = candidate.width !== null && candidate.width <= 0;
      const malformedDensity = candidate.density !== null && candidate.density <= 0;
      if (candidate.malformed || malformedWidth || malformedDensity) {
        addIssue(
          'malformed_candidate',
          'error',
          `Photo fallback srcset has a malformed candidate: ${candidate.url} ${candidate.descriptor}`.trim(),
          {
            url: candidate.url,
            descriptor: candidate.descriptor,
          },
        );
      }

      if (seenFallbackUrls.has(candidate.url)) {
        addIssue('duplicate_candidate', 'error', `Photo fallback srcset repeats a candidate URL: ${candidate.url}`, {
          url: candidate.url,
        });
      }
      seenFallbackUrls.add(candidate.url);

      if (candidate.descriptor) {
        if (seenFallbackDescriptors.has(candidate.descriptor)) {
          addIssue(
            'duplicate_candidate',
            'error',
            `Photo fallback srcset repeats a candidate descriptor: ${candidate.descriptor}`,
            { descriptor: candidate.descriptor },
          );
        }
        seenFallbackDescriptors.add(candidate.descriptor);
      }

      if (candidate.exists === false) {
        addIssue('missing_file', 'error', `Generated fallback source file is missing: ${candidate.url}`, {
          url: candidate.url,
          file: candidate.file,
        });
      }
    }
  }

  if (CURATED_PHOTO_KEYS.has(photoKey)) {
    const types = new Set(sources.map((source) => source.type).filter(Boolean));

    for (const expectedType of ['image/avif', 'image/webp']) {
      if (!types.has(expectedType)) {
        addIssue('missing_source_type', 'error', `Curated photo has no ${expectedType} source.`, {
          expectedType,
        });
        continue;
      }

      const widths = new Set();
      for (const source of sources) {
        if (source.type !== expectedType) continue;
        for (const candidate of source.candidates) {
          if (candidate.width !== null) widths.add(candidate.width);
        }
      }

      const missingWidths = CURATED_WIDTHS.filter((width) => !widths.has(width));
      if (missingWidths.length > 0) {
        addIssue(
          'curated_width_mismatch',
          'error',
          `Curated ${expectedType} source is missing width(s): ${missingWidths.join(', ')}.`,
          {
            expectedType,
            expectedWidths: CURATED_WIDTHS,
            foundWidths: [...widths].sort((a, b) => a - b),
          },
        );
      }
    }

    const curatedFallbackUrls = [];
    if (fallback?.src) curatedFallbackUrls.push(fallback.src);
    for (const candidate of fallback?.candidates ?? []) {
      if (candidate.url) curatedFallbackUrls.push(candidate.url);
    }

    if (curatedFallbackUrls.length === 0) {
      addIssue('missing_jpeg_fallback', 'error', 'Curated photo has no JPEG fallback.');
    } else {
      for (const url of curatedFallbackUrls) {
        const extension = fileExtension(url);
        if (extension !== 'jpg' && extension !== 'jpeg') {
          addIssue('missing_jpeg_fallback', 'error', `Curated photo fallback is not JPEG: ${url}`, {
            url,
            extension,
          });
        }
      }
    }
  }

  const reportFallback = fallback
    ? {
      src: fallback.src,
      srcFile: fallback.srcInfo?.file ?? null,
      srcExists: fallback.srcInfo?.exists ?? null,
      srcset: fallback.srcset,
      sizes: fallback.sizes,
      width: fallback.width,
      height: fallback.height,
      declaredWidth: fallback.rawWidth,
      declaredHeight: fallback.rawHeight,
      alt: fallback.alt,
      loading: fallback.loading,
      fetchpriority: fallback.fetchpriority,
      candidates: fallback.candidates,
    }
    : null;

  return {
    page: pagePath,
    locale,
    pictureIndex,
    photoKey,
    urls: photoUrls,
    sources,
    fallback: reportFallback,
    issues,
  };
}

function parseSourceTag(tag) {
  const attrs = parseAttributes(tag);
  const srcset = attrs.srcset ?? '';

  return {
    type: attrs.type ? attrs.type.toLowerCase() : null,
    media: attrs.media ?? null,
    srcset,
    sizes: attrs.sizes ?? null,
    candidates: parseSrcset(srcset),
  };
}

function parseFallbackTag(tag) {
  const attrs = parseAttributes(tag);
  const srcset = attrs.srcset ?? '';

  return {
    src: attrs.src ?? null,
    srcset,
    sizes: attrs.sizes ?? null,
    width: positiveInteger(attrs.width),
    rawWidth: attrs.width ?? null,
    height: positiveInteger(attrs.height),
    rawHeight: attrs.height ?? null,
    alt: typeof attrs.alt === 'string' ? attrs.alt : null,
    loading: attrs.loading ?? null,
    fetchpriority: attrs.fetchpriority ?? null,
    srcsetCandidates: parseSrcset(srcset),
  };
}

function parseAttributes(tag) {
  const attrs = {};
  const nameMatch = /^<\s*[a-zA-Z][\w:-]*/.exec(tag);
  const start = nameMatch ? nameMatch[0].length : 0;
  const body = tag.slice(start).replace(/\/?>\s*$/, '');
  const pattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;

  while ((match = pattern.exec(body)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[name] = decodeHtmlEntities(value);
  }

  return attrs;
}

function parseSrcset(value) {
  if (typeof value !== 'string' || value.trim() === '') return [];

  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const tokens = part.split(/\s+/);
      const url = tokens.shift() ?? '';
      const descriptors = tokens;
      let width = null;
      let density = null;
      let malformed = !url;

      for (const descriptor of descriptors) {
        const widthMatch = /^(\d+)w$/i.exec(descriptor);
        if (widthMatch) {
          if (width !== null) malformed = true;
          width = Number(widthMatch[1]);
          continue;
        }

        const densityMatch = /^(\d+(?:\.\d+)?)x$/i.exec(descriptor);
        if (densityMatch) {
          if (density !== null) malformed = true;
          density = Number(densityMatch[1]);
          continue;
        }

        malformed = true;
      }

      if (width !== null && density !== null) malformed = true;

      return {
        url,
        descriptor: descriptors.join(' '),
        width,
        density,
        malformed,
      };
    });
}

function decorateCandidate(distDir, candidate) {
  const resolved = resolvePhotoFile(distDir, candidate.url);

  return {
    url: candidate.url,
    descriptor: candidate.descriptor ?? '',
    width: candidate.width ?? null,
    density: candidate.density ?? null,
    malformed: Boolean(candidate.malformed),
    file: resolved?.relative ?? null,
    exists: resolved?.exists ?? null,
  };
}

function photoPathname(url) {
  if (typeof url !== 'string') return null;
  const value = url.trim();

  if (!value || /^(?:data|blob|mailto|tel|#)/i.test(value)) return null;

  let pathname;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    if (!/^https?:\/\//i.test(value)) return null;
    try {
      pathname = new URL(value).pathname;
    } catch {
      return null;
    }
  } else if (value.startsWith('//')) {
    try {
      pathname = new URL(`https:${value}`).pathname;
    } catch {
      return null;
    }
  } else {
    pathname = value.split(/[?#]/)[0];
  }

  const normalized = pathname.replace(/\\/g, '/');
  if (!/(^|\/)images\/photos\//i.test(normalized)) return null;
  return normalized;
}

function isPhotoUrl(url) {
  return photoPathname(url) !== null;
}

function resolvePhotoFile(distDir, url) {
  const pathname = photoPathname(url);
  if (!pathname) return null;

  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }

  const normalized = decoded.replace(/\\/g, '/');
  const lower = normalized.toLowerCase();
  const marker = '/images/photos/';
  const markerIndex = lower.indexOf(marker);
  let suffix = null;

  if (markerIndex !== -1) {
    suffix = normalized.slice(markerIndex + 1);
  } else if (lower.startsWith('images/photos/')) {
    suffix = normalized;
  }

  if (!suffix) return null;

  const relative = path.posix.normalize(suffix).replace(/^\.\//, '');
  if (!relative.startsWith('images/photos/')) return null;

  const absolute = path.resolve(distDir, relative);
  const relToDist = path.relative(distDir, absolute);

  if (relToDist.startsWith('..') || path.isAbsolute(relToDist)) return null;

  let isFile = false;
  try {
    isFile = statSync(absolute).isFile();
  } catch {
    isFile = false;
  }

  return {
    relative: toPosix(relToDist),
    absolute,
    exists: isFile,
  };
}

function derivePhotoKey(url) {
  const pathname = photoPathname(url) ?? String(url).split(/[?#]/)[0];
  let base = pathname.slice(pathname.lastIndexOf('/') + 1);

  try {
    base = decodeURIComponent(base);
  } catch {
    // Keep the encoded name when it is not valid percent-encoding.
  }

  base = base.replace(/\.[a-z0-9]+$/i, '');
  base = base.replace(/@\d+(?:\.\d+)?x$/i, '');
  base = base.replace(/[-_]\d{2,4}w?$/i, '');
  base = base.replace(/[-_](?:jpg|jpeg|webp|avif)$/i, '');

  return base.toLowerCase();
}

function fileExtension(url) {
  const pathname = photoPathname(url) ?? String(url).split(/[?#]/)[0];
  const base = pathname.slice(pathname.lastIndexOf('/') + 1);
  const dot = base.lastIndexOf('.');
  return dot === -1 ? '' : base.slice(dot + 1).toLowerCase();
}

function positiveInteger(value) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const number = Number.parseInt(text, 10);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function safeFromCodePoint(code) {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  return String.fromCodePoint(code);
}

function decodeHtmlEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeFromCodePoint(Number.parseInt(hex, 16)) || _)
    .replace(/&#(\d+);/g, (_, decimal) => safeFromCodePoint(Number.parseInt(decimal, 10)) || _)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function pagePathInfo(relativeFile) {
  const posix = toPosix(relativeFile);
  let withoutIndex = posix.replace(/\/index\.html?$/i, '');

  if (withoutIndex === posix) {
    withoutIndex = posix.replace(/\.html?$/i, '');
  }

  if (withoutIndex === 'index') withoutIndex = '';

  const segments = withoutIndex.split('/').filter(Boolean);
  let locale = 'en';

  if (segments[0] === 'tr') {
    locale = 'tr';
    segments.shift();
  } else if (segments[0] === 'en') {
    locale = 'en';
    segments.shift();
  }

  return {
    pagePath: `/${segments.join('/')}`,
    locale,
  };
}

function compareLocales(pages) {
  const groups = new Map();

  for (const page of pages) {
    if (!groups.has(page.page)) groups.set(page.page, {});
    groups.get(page.page)[page.locale] = page;
  }

  let checked = 0;
  const comparisons = [];
  const entries = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], 'en'));

  for (const [pagePath, group] of entries) {
    if (!group.en || !group.tr) continue;
    checked += 1;

    const enPhotos = collectPhotoUsage(group.en);
    const trPhotos = collectPhotoUsage(group.tr);
    const keys = new Set([...enPhotos.keys(), ...trPhotos.keys()]);
    const differences = [];

    for (const photoKey of [...keys].sort((a, b) => a.localeCompare(b, 'en'))) {
      const en = enPhotos.get(photoKey) ?? { count: 0, urls: [] };
      const tr = trPhotos.get(photoKey) ?? { count: 0, urls: [] };
      const countDiffers = en.count !== tr.count;
      const urlDifference = !sameUrls(en.urls, tr.urls);

      if (!countDiffers && !urlDifference) continue;

      differences.push({
        photoKey,
        enCount: en.count,
        trCount: tr.count,
        urlDifference,
        enUrls: urlsForKey(group.en, photoKey),
        trUrls: urlsForKey(group.tr, photoKey),
        enNormalizedUrls: en.urls,
        trNormalizedUrls: tr.urls,
      });
    }

    if (differences.length > 0) {
      comparisons.push({
        page: pagePath,
        enFile: group.en.file,
        trFile: group.tr.file,
        differences,
      });
    }
  }

  return { comparisons, checked };
}

function collectPhotoUsage(page) {
  const usage = new Map();

  for (const picture of page.pictures) {
    const key = picture.photoKey || picture.urls[0] || '(unknown)';
    if (!usage.has(key)) usage.set(key, { count: 0, urls: new Set() });
    const entry = usage.get(key);
    entry.count += 1;

    for (const url of picture.urls) {
      const normalized = normalizedPhotoUrl(url);
      if (normalized) entry.urls.add(normalized);
    }
  }

  const result = new Map();
  for (const [key, entry] of usage) {
    result.set(key, {
      count: entry.count,
      urls: [...entry.urls].sort((a, b) => a.localeCompare(b, 'en')),
    });
  }

  return result;
}

function normalizedPhotoUrl(url) {
  const pathname = photoPathname(url);
  if (!pathname) return null;

  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    decoded = pathname;
  }

  const normalized = decoded.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  const lower = normalized.toLowerCase();
  const marker = 'images/photos/';
  const markerIndex = lower.indexOf(marker);

  if (markerIndex === -1) return normalized;
  return normalized.slice(markerIndex);
}

function sameUrls(a, b) {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

function urlsForKey(page, photoKey) {
  const urls = new Set();

  for (const picture of page.pictures) {
    const key = picture.photoKey || picture.urls[0] || '(unknown)';
    if (key !== photoKey) continue;
    for (const url of picture.urls) urls.add(url);
  }

  return [...urls].sort((a, b) => a.localeCompare(b, 'en'));
}

function createIssue(context, code, severity, message, details = {}) {
  return {
    code,
    severity,
    page: context.pagePath,
    locale: context.locale,
    pictureIndex: context.pictureIndex ?? null,
    photoKey: context.photoKey ?? null,
    message,
    details,
  };
}

function sortIssues(issues) {
  issues.sort((a, b) => {
    const byPage = String(a.page ?? '').localeCompare(String(b.page ?? ''), 'en');
    if (byPage !== 0) return byPage;

    const byLocale = String(a.locale ?? '').localeCompare(String(b.locale ?? ''), 'en');
    if (byLocale !== 0) return byLocale;

    const byPicture = (a.pictureIndex ?? -1) - (b.pictureIndex ?? -1);
    if (byPicture !== 0) return byPicture;

    const byCode = a.code.localeCompare(b.code, 'en');
    if (byCode !== 0) return byCode;

    return a.message.localeCompare(b.message, 'en');
  });
}

function unique(values) {
  return [...new Set(values)];
}

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function parseArgs(argv) {
  const args = {
    dist: path.resolve(process.cwd(), 'dist'),
    output: null,
    strict: false,
    jsonOnly: false,
    summaryOnly: false,
    quiet: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--help' || arg === '-h') {
      args.help = true;
      continue;
    }

    if (arg === '--dist') {
      args.dist = path.resolve(readArgValue(argv, ++index, '--dist'));
      continue;
    }

    if (arg.startsWith('--dist=')) {
      args.dist = path.resolve(readArgValueFromEquals(arg, '--dist'));
      continue;
    }

    if (arg === '--output') {
      args.output = path.resolve(readArgValue(argv, ++index, '--output'));
      continue;
    }

    if (arg.startsWith('--output=')) {
      args.output = path.resolve(readArgValueFromEquals(arg, '--output'));
      continue;
    }

    if (arg === '--strict' || arg === '--fail-on-findings') {
      args.strict = true;
      continue;
    }

    if (arg === '--json' || arg === '--json-only') {
      args.jsonOnly = true;
      continue;
    }

    if (arg === '--summary-only') {
      args.summaryOnly = true;
      continue;
    }

    if (arg === '--quiet') {
      args.quiet = true;
      continue;
    }

    throw new AuditInputError(`Unknown argument: ${arg}`);
  }

  return args;
}

function readArgValue(argv, index, name) {
  const value = argv[index];
  if (!value || value.startsWith('--')) {
    throw new AuditInputError(`Missing value for ${name}.`);
  }
  return value;
}

function readArgValueFromEquals(arg, name) {
  const value = arg.slice(`${name}=`.length);
  if (!value) {
    throw new AuditInputError(`Missing value for ${name}.`);
  }
  return value;
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);

  if (args.help) {
    process.stdout.write(`${HELP_TEXT}\n`);
    return;
  }

  const report = auditPhotoDelivery({ distDir: args.dist });
  const json = `${JSON.stringify(report, null, 2)}\n`;

  if (args.output) {
    writeFileSync(args.output, json, 'utf8');
    if (!args.quiet && !args.jsonOnly) {
      const summary = `${formatSummary(report)}\n`;
      if (args.summaryOnly) {
        process.stdout.write(summary);
      } else {
        process.stderr.write(summary);
      }
    }
  } else if (args.summaryOnly) {
    process.stdout.write(`${formatSummary(report)}\n`);
  } else {
    process.stdout.write(json);
    if (!args.quiet && !args.jsonOnly) {
      process.stderr.write(`${formatSummary(report)}\n`);
    }
  }

  if (
    args.strict
    && report.issues.some((issue) => issue.severity === 'error' || issue.severity === 'warning')
  ) {
    process.exitCode = 1;
  }
}

const invokedFile = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedFile === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    if (error instanceof AuditInputError) {
      process.stderr.write(`Audit input error: ${error.message}\n`);
    } else {
      process.stderr.write(`${error?.stack ?? error}\n`);
    }
    process.exitCode = 2;
  }
}
