#!/usr/bin/env node
/**
 * MQ-08A product screenshot source and responsive evidence collector.
 *
 * The collector is opt-in and report-only. It audits a local built site.
 * It does not change copy, images, catalogue data, dependencies or CI.
 *
 * The caller supplies the local base URL and a temporary output directory.
 * The collector writes screenshots, findings.json, observations.json and
 * summary.txt under that output directory only.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_VIEWPORTS = '320,390,768,1024,1440';
const DEFAULT_FOCUS_KEYS = 'tk,qa,lt,inv,fe,hw';
const DEFAULT_MAX_PAGES = '80';
const DEFAULT_TIMEOUT = '20000';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const PLATFORM_WORDS = /\b(iPad|iPhone|Mac|macOS|Windows|Android|Web|browser|Apple Watch)\b/;

function usage() {
  return [
    'MQ-08A product screenshot QA collector',
    '',
    'Required:',
    '  --base-url <url>       Local built-site URL. Host must be localhost or loopback.',
    '  --out <dir>            Caller-selected output directory for temporary evidence.',
    '',
    'Optional:',
    '  --routes <list>        Comma-separated same-origin routes. Discovery is skipped.',
    '  --viewports <list>     Comma-separated widths. Default: ' + DEFAULT_VIEWPORTS,
    '  --focus-keys <list>    Comma-separated keys marked as focus. Default: ' + DEFAULT_FOCUS_KEYS,
    '  --max-pages <n>        Discovery page limit. Default: ' + DEFAULT_MAX_PAGES,
    '  --timeout <ms>         Navigation timeout. Default: ' + DEFAULT_TIMEOUT,
    '  --strict               Exit 1 when an error finding exists.',
    '  --help                 Show this help.',
    '',
    'The collector is report-only by default. It does not change site copy, images or CI.',
    'It does not install a browser. When Playwright or Chromium is missing, it exits with an error.',
  ].join('\n');
}

function parseArgs(argv) {
  const opts = {
    viewports: DEFAULT_VIEWPORTS,
    focusKeys: DEFAULT_FOCUS_KEYS,
    maxPages: DEFAULT_MAX_PAGES,
    timeout: DEFAULT_TIMEOUT,
    strict: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      i += 1;
      return argv[i];
    };
    switch (arg) {
      case '--base-url': opts.baseUrl = next(); break;
      case '--out': opts.out = next(); break;
      case '--routes': opts.routes = next(); break;
      case '--viewports': opts.viewports = next(); break;
      case '--focus-keys': opts.focusKeys = next(); break;
      case '--max-pages': opts.maxPages = next(); break;
      case '--timeout': opts.timeout = next(); break;
      case '--strict': opts.strict = true; break;
      case '--help': opts.help = true; break;
      default: throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function assertLocalBaseUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('--base-url is not a valid URL.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('--base-url must use http: or https:.');
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error(`--base-url host ${url.hostname} is not local. Use localhost or a loopback address.`);
  }
  return url;
}

function parseNumberList(value, label) {
  const parts = String(value).split(',').map((part) => part.trim()).filter(Boolean);
  const numbers = [];
  for (const part of parts) {
    const number = Number(part);
    if (!Number.isFinite(number) || number <= 0) {
      throw new Error(`${label} contains a value that is not a positive number: ${part}`);
    }
    numbers.push(Math.round(number));
  }
  return numbers;
}

function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '') || 'root';
}

function routeSlug(pathname) {
  const cleaned = String(pathname || '/').replace(/\/+/g, '-').replace(/^-+|-+$/g, '');
  return slugify(cleaned || 'root');
}

function compareFindings(a, b) {
  const rank = { error: 0, warn: 1, info: 2 };
  const aRank = rank[a.severity] ?? 9;
  const bRank = rank[b.severity] ?? 9;
  if (aRank !== bRank) return aRank - bRank;
  return String(a.key || '').localeCompare(String(b.key || ''))
    || String(a.category).localeCompare(String(b.category))
    || String(a.route || '').localeCompare(String(b.route || ''))
    || String(a.lang || '').localeCompare(String(b.lang || ''))
    || String(a.message).localeCompare(String(b.message))
    || String(a.viewport ?? '').localeCompare(String(b.viewport ?? ''));
}

function compareObservations(a, b) {
  return String(a.lang).localeCompare(String(b.lang))
    || String(a.route).localeCompare(String(b.route))
    || a.viewport - b.viewport
    || String(a.key).localeCompare(String(b.key));
}

class FindingSet {
  constructor() {
    this.map = new Map();
  }

  add(finding) {
    const item = {
      severity: finding.severity || 'info',
      category: finding.category,
      message: finding.message,
      route: finding.route || null,
      lang: finding.lang || null,
      key: finding.key || null,
      geometric: Boolean(finding.geometric),
      viewport: finding.geometric ? (finding.viewport ?? null) : null,
      viewports: [],
      evidence: finding.evidence || null,
    };
    if (finding.viewport != null) item.viewports.push(finding.viewport);
    const signature = [
      item.category,
      item.route,
      item.lang,
      item.key,
      item.message,
      item.geometric ? item.viewport : '',
    ].join('\u0000');
    const previous = this.map.get(signature);
    if (previous) {
      for (const viewport of item.viewports) {
        if (!previous.viewports.includes(viewport)) previous.viewports.push(viewport);
      }
      previous.viewports.sort((x, y) => x - y);
      return;
    }
    item.viewports.sort((x, y) => x - y);
    this.map.set(signature, item);
  }

  list() {
    return Array.from(this.map.values()).sort(compareFindings);
  }
}

async function loadPlaywright() {
  const names = ['playwright', 'playwright-core', '@playwright/test'];
  const failures = [];
  for (const name of names) {
    try {
      const module = await import(name);
      const chromium = module.chromium || (module.default && module.default.chromium);
      if (chromium) return { name, chromium };
      failures.push(`${name}: no chromium export`);
    } catch (error) {
      failures.push(`${name}: ${error.code || error.message}`);
    }
  }
  return { error: failures.join('; ') };
}

function extractFigure(figure) {
  const link = figure.querySelector('a');
  const image = figure.querySelector('img');
  const strong = figure.querySelector('figcaption strong');
  const paragraph = figure.querySelector('figcaption p');
  const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim();
  const toAbsolute = (value) => {
    try { return new URL(value, document.baseURI).href; } catch { return null; }
  };

  const srcAttr = image ? image.getAttribute('src') : null;
  const hrefAttr = link ? link.getAttribute('href') : null;
  const srcAbsolute = srcAttr ? toAbsolute(srcAttr) : null;
  const hrefAbsolute = hrefAttr ? toAbsolute(hrefAttr) : null;
  const rect = image ? image.getBoundingClientRect() : null;
  const style = image ? getComputedStyle(image) : null;

  const natural = image
    ? { width: image.naturalWidth, height: image.naturalHeight }
    : { width: 0, height: 0 };
  const declaredWidth = image && image.getAttribute('width') ? Number(image.getAttribute('width')) : null;
  const declaredHeight = image && image.getAttribute('height') ? Number(image.getAttribute('height')) : null;

  const clipChain = [];
  if (image) {
    let element = image.parentElement;
    let depth = 0;
    while (element && element !== document.documentElement && depth < 24) {
      const computed = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const borderLeft = parseFloat(computed.borderLeftWidth) || 0;
      const borderRight = parseFloat(computed.borderRightWidth) || 0;
      const borderTop = parseFloat(computed.borderTopWidth) || 0;
      const borderBottom = parseFloat(computed.borderBottomWidth) || 0;
      const clipPath = computed.clipPath && computed.clipPath !== 'none' ? computed.clipPath : null;
      const clips = computed.overflowX !== 'visible'
        || computed.overflowY !== 'visible'
        || Boolean(clipPath);
      if (clips) {
        clipChain.push({
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className : '',
          overflowX: computed.overflowX,
          overflowY: computed.overflowY,
          clipPath,
          paddingBox: {
            left: box.left + borderLeft,
            top: box.top + borderTop,
            right: box.right - borderRight,
            bottom: box.bottom - borderBottom,
          },
          borderBox: {
            left: box.left,
            top: box.top,
            right: box.right,
            bottom: box.bottom,
            width: box.width,
            height: box.height,
          },
        });
      }
      element = element.parentElement;
      depth += 1;
    }
  }

  let clipped = false;
  let clipDelta = null;
  if (rect && clipChain.length) {
    const clip = clipChain[0].paddingBox;
    const left = Math.max(0, clip.left - rect.left);
    const right = Math.max(0, rect.right - clip.right);
    const top = Math.max(0, clip.top - rect.top);
    const bottom = Math.max(0, rect.bottom - clip.bottom);
    if (left > 0.5 || right > 0.5 || top > 0.5 || bottom > 0.5) {
      clipped = true;
      clipDelta = { left, right, top, bottom };
    }
  }

  const ariaLabel = link ? link.getAttribute('aria-label') : null;
  const linkText = link ? normalize(link.innerText || link.textContent || '') : '';
  const fileName = srcAttr
    ? (srcAttr.split('?')[0].split('#')[0].split('/').pop() || '')
    : '';

  return {
    key: fileName ? fileName.replace(/\.[a-z0-9]+$/i, '') : null,
    srcAttr,
    hrefAttr,
    srcAbsolute,
    hrefAbsolute,
    alt: image ? (image.getAttribute('alt') || '') : null,
    loading: image ? (image.getAttribute('loading') || '') : null,
    decoding: image ? (image.getAttribute('decoding') || '') : null,
    complete: image ? Boolean(image.complete) : false,
    natural,
    declared: { width: declaredWidth, height: declaredHeight },
    rendered: rect
      ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height }
      : null,
    style: style
      ? { objectFit: style.objectFit, objectPosition: style.objectPosition, width: style.width, height: style.height, maxWidth: style.maxWidth }
      : null,
    title: strong ? normalize(strong.textContent) : null,
    caption: paragraph ? normalize(paragraph.textContent) : null,
    linkAriaLabel: ariaLabel,
    linkText,
    clipChain,
    clipped,
    clipDelta,
  };
}

function auditFigure({ data, route, lang, viewport, findings, titleIndex, dimensionIndex }) {
  const add = (severity, category, message, extra = {}) => {
    findings.add({
      severity,
      category,
      message,
      route: route.pathname,
      lang,
      key: data.key || null,
      viewport,
      ...extra,
    });
  };

  if (!data.key) add('error', 'label_missing', 'The image source does not resolve to a product key.');
  if (!data.complete || !data.natural.width || !data.natural.height) {
    add('error', 'image_decode_failed', 'The image did not load or decode.');
  }
  if (data.hrefAbsolute !== data.srcAbsolute) {
    add('error', 'link_mismatch', `The full-size link (${data.hrefAbsolute || 'missing'}) does not match the image source (${data.srcAbsolute || 'missing'}).`);
  }
  if (!data.title) add('error', 'label_missing', 'The visible concept title is missing.');
  if (!data.alt) add('error', 'label_missing', 'The image alt text is missing.');
  else if (data.title && data.alt !== data.title) {
    add('warn', 'label_inconsistent', `Alt text differs from the visible title: alt="${data.alt}", title="${data.title}".`);
  }
  if (!data.caption) add('warn', 'caption_missing', 'The visible concept caption is missing.');

  const accessibleName = (data.linkAriaLabel || '').trim() || (data.linkText || '').trim();
  if (!accessibleName) {
    add('error', 'link_name_missing', 'The full-size link has no accessible name.');
  } else if (data.title && !accessibleName.toLowerCase().includes(data.title.toLowerCase())) {
    add('warn', 'link_name_missing', `The link accessible name does not contain the visible title: "${accessibleName}".`);
  }

  if (data.declared.width && data.declared.height && data.natural.width && data.natural.height) {
    if (data.declared.width !== data.natural.width || data.declared.height !== data.natural.height) {
      add('warn', 'declared_dimension_mismatch', `Declared ${data.declared.width}x${data.declared.height} differs from decoded source ${data.natural.width}x${data.natural.height}.`, {
        evidence: { declared: data.declared, natural: data.natural },
      });
    }
    if (data.key) {
      const dimensions = `${data.declared.width}x${data.declared.height}`;
      if (!dimensionIndex.has(data.key)) dimensionIndex.set(data.key, new Set());
      dimensionIndex.get(data.key).add(dimensions);
    }
  }

  const text = [data.title, data.caption, data.alt].filter(Boolean).join(' ');
  if (PLATFORM_WORDS.test(text)) {
    add('info', 'platform_wording_unverified', 'The copy names a platform. Verify the platform claim against the current product scope.');
  }

  if (data.clipped && data.clipDelta) {
    const first = data.clipChain && data.clipChain[0];
    const intentional = Boolean(first && /screen-crop/.test(first.className) && viewport <= 600);
    const delta = data.clipDelta;
    const where = first
      ? `${first.tag}.${first.className || '(no class)'} (${first.overflowX}/${first.overflowY})`
      : 'an ancestor';
    const message = `Image is clipped by ${where}; clip delta left=${delta.left.toFixed(1)} right=${delta.right.toFixed(1)} top=${delta.top.toFixed(1)} bottom=${delta.bottom.toFixed(1)}.`;
    add(intentional ? 'info' : 'warn', 'css_clip', intentional
      ? `${message} This is the intentional mobile screen crop. Compare the screenshot with the source image.`
      : message, {
      geometric: true,
      evidence: { clipDelta: delta, clipChain: data.clipChain },
    });
  }

  if (data.rendered && data.natural.width && data.rendered.width > data.natural.width + 0.5) {
    add('info', 'source_upscale', `The rendered width ${data.rendered.width.toFixed(1)}px is larger than the source width ${data.natural.width}px. The browser upscales the source.`, {
      geometric: true,
    });
  }

  if (data.key && data.title) {
    const composite = `${data.key}\u0000${lang}`;
    if (!titleIndex.has(composite)) titleIndex.set(composite, new Set());
    titleIndex.get(composite).add(data.title);
  }
}

async function discoverRoutes({ page, baseUrl, origin, maxPages, timeout, findings }) {
  const queue = [];
  const seen = new Set();
  const push = (href) => {
    try {
      const url = new URL(href, baseUrl);
      if (url.origin !== origin) return;
      url.hash = '';
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
      if (/\.(png|jpe?g|webp|gif|svg|ico|pdf|zip|mp4|webm|woff2?|ttf|otf|css|js|json|xml|txt)$/i.test(url.pathname)) return;
      if (seen.has(url.href)) return;
      seen.add(url.href);
      queue.push(url.href);
    } catch {
      /* Ignore values that do not resolve to a URL. */
    }
  };

  push(baseUrl);

  if (typeof fetch === 'function') {
    const sitemapNames = ['sitemap-index.xml', 'sitemap.xml', 'sitemap-0.xml', 'sitemap-index-0.xml'];
    for (const name of sitemapNames) {
      try {
        const sitemapUrl = new URL(name, baseUrl);
        if (sitemapUrl.origin !== origin) continue;
        const response = await fetch(sitemapUrl.href, {
          redirect: 'follow',
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(timeout)
            : undefined,
        });
        if (!response.ok) continue;
        const text = await response.text();
        for (const match of text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) push(match[1]);
      } catch {
        /* A missing sitemap is not an error. */
      }
    }
  }

  const routes = new Map();
  let visited = 0;
  while (queue.length && visited < maxPages) {
    const url = queue.shift();
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout });
    } catch (error) {
      findings.add({
        severity: 'warn',
        category: 'route_unreachable',
        message: `Discovery navigation failed: ${error.message}`,
        route: new URL(url).pathname,
        evidence: { url },
      });
      continue;
    }
    if (!response || !response.ok()) continue;
    const contentType = response.headers()['content-type'] || '';
    if (!contentType.includes('text/html')) continue;
    visited += 1;
    const info = await page.evaluate(() => ({
      lang: (document.documentElement.lang || '').trim().toLowerCase(),
      hasScreens: Boolean(document.querySelector('#product-screens')),
      hrefs: Array.from(document.querySelectorAll('a[href]')).map((anchor) => anchor.href),
    })).catch(() => null);
    if (!info) continue;
    const pathname = new URL(page.url()).pathname;
    routes.set(pathname, {
      url: page.url(),
      pathname,
      lang: info.lang || '',
      hasScreens: info.hasScreens,
    });
    for (const href of info.hrefs) push(href);
  }

  return Array.from(routes.values())
    .filter((route) => route.hasScreens)
    .sort((left, right) => left.pathname.localeCompare(right.pathname));
}

async function auditRoutes({ browser, origin, baseUrl, routes, viewports, focusKeys, outDir, timeout, findings }) {
  const observations = [];
  const titleIndex = new Map();
  const dimensionIndex = new Map();

  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);

    const blockedOrigins = new Set();
    await page.route('**/*', (route) => {
      let requestUrl;
      try {
        requestUrl = new URL(route.request().url());
      } catch {
        return route.abort();
      }
      if (requestUrl.protocol === 'data:' || requestUrl.protocol === 'blob:') return route.continue();
      if (requestUrl.origin !== origin) {
        blockedOrigins.add(requestUrl.origin);
        return route.abort();
      }
      return route.continue();
    });

    for (const route of routes) {
      try {
        await page.goto(route.url, { waitUntil: 'load', timeout });
      } catch (error) {
        findings.add({
          severity: 'warn',
          category: 'route_unreachable',
          message: `Audit navigation failed at ${viewport}px: ${error.message}`,
          route: route.pathname,
          lang: route.lang || null,
          viewport,
        });
        continue;
      }

      const language = (await page.evaluate(() => (document.documentElement.lang || '').trim().toLowerCase()).catch(() => ''))
        || route.lang
        || 'und';

      const sectionCount = await page.locator('#product-screens').count().catch(() => 0);
      if (!sectionCount) continue;

      await page.evaluate(async () => {
        const images = Array.from(document.querySelectorAll('#product-screens img'));
        await Promise.all(images.map(async (image) => {
          try {
            if (typeof image.decode === 'function') await image.decode();
          } catch {
            /* A failed decode is recorded from naturalWidth later. */
          }
        }));
      }).catch(() => {});

      const languageDir = slugify(language || 'und');
      const routeDir = routeSlug(route.pathname);
      const shotDir = path.join(outDir, 'screens', languageDir, String(viewport), routeDir);
      await fs.mkdir(shotDir, { recursive: true });

      const contactPath = path.join(shotDir, 'contact.png');
      try {
        await page.locator('#product-screens').screenshot({ path: contactPath });
      } catch (error) {
        findings.add({
          severity: 'warn',
          category: 'screenshot_failed',
          message: `Contact screenshot failed: ${error.message}`,
          route: route.pathname,
          lang: language,
          viewport,
          geometric: true,
        });
      }

      let handles = [];
      try {
        handles = await page.locator('#product-screens figure').elementHandles();
      } catch {
        handles = [];
      }

      for (const handle of handles) {
        let data;
        try {
          data = await handle.evaluate(extractFigure);
        } catch (error) {
          findings.add({
            severity: 'warn',
            category: 'figure_extract_failed',
            message: `Figure extraction failed: ${error.message}`,
            route: route.pathname,
            lang: language,
            viewport,
            geometric: true,
          });
          continue;
        }
        if (!data) continue;

        const key = data.key || 'unknown';
        const shotPath = path.join(shotDir, `${slugify(key)}.png`);
        try {
          await handle.screenshot({ path: shotPath });
        } catch (error) {
          findings.add({
            severity: 'warn',
            category: 'screenshot_failed',
            message: `Figure screenshot failed: ${error.message}`,
            route: route.pathname,
            lang: language,
            key,
            viewport,
            geometric: true,
          });
        }

        auditFigure({
          data,
          route,
          lang: language,
          viewport,
          findings,
          titleIndex,
          dimensionIndex,
        });

        observations.push({
          route: route.pathname,
          lang: language,
          viewport,
          key,
          focus: focusKeys.includes(key),
          title: data.title,
          caption: data.caption,
          alt: data.alt,
          src: data.srcAbsolute,
          href: data.hrefAbsolute,
          natural: data.natural,
          declared: data.declared,
          rendered: data.rendered,
          clipped: data.clipped,
          clipDelta: data.clipDelta,
          clipChain: data.clipChain,
          screenshot: path.relative(outDir, shotPath),
        });
      }
    }

    for (const blocked of Array.from(blockedOrigins).sort()) {
      findings.add({
        severity: 'info',
        category: 'cross_origin_blocked',
        message: `Blocked a cross-origin request to ${blocked}. The collector audits local pages only.`,
      });
    }

    await context.close();
  }

  for (const [key, dimensions] of dimensionIndex.entries()) {
    if (dimensions.size > 1) {
      findings.add({
        severity: 'error',
        category: 'dimension_inconsistent_across_langs',
        key,
        message: `The declared dimensions differ across pages: ${Array.from(dimensions).sort().join(', ')}.`,
      });
    }
  }

  for (const [composite, titles] of titleIndex.entries()) {
    if (titles.size > 1) {
      const [key, lang] = composite.split('\u0000');
      findings.add({
        severity: 'warn',
        category: 'label_inconsistent_across_pages',
        key,
        lang,
        message: `Titles differ across pages: ${Array.from(titles).sort().join(' | ')}.`,
      });
    }
  }

  return observations;
}

function buildSummary({ baseUrl, viewports, routes, observations, findings }) {
  const counts = { error: 0, warn: 0, info: 0 };
  for (const finding of findings) {
    counts[finding.severity] = (counts[finding.severity] || 0) + 1;
  }

  const lines = [];
  lines.push('MQ-08A product screenshot QA collector');
  lines.push(`Base URL: ${baseUrl}`);
  lines.push(`Viewports: ${viewports.join(', ')}`);
  lines.push(`Routes audited: ${routes.length}`);
  lines.push(`Figure observations: ${observations.length}`);
  lines.push(`Findings: ${counts.error} error, ${counts.warn} warn, ${counts.info} info`);
  lines.push('');

  const limit = 40;
  for (const finding of findings.slice(0, limit)) {
    const where = [
      finding.lang,
      finding.route,
      finding.key ? `key=${finding.key}` : '',
      finding.geometric && finding.viewport != null ? `vw=${finding.viewport}` : '',
      !finding.geometric && finding.viewports.length ? `vws=${finding.viewports.join(',')}` : '',
    ].filter(Boolean).join(' ');
    lines.push(`- [${finding.severity}] ${finding.category}${where ? ` (${where})` : ''}: ${finding.message}`);
  }
  if (findings.length > limit) lines.push(`... and ${findings.length - limit} more.`);
  lines.push('');
  lines.push('Full data: findings.json and observations.json in the output directory.');

  return { counts, text: lines.join('\n') };
}

async function writeOutput({ outDir, baseUrl, viewports, focusKeys, routes, observations, findings }) {
  const sortedObservations = observations.slice().sort(compareObservations);
  const summary = buildSummary({
    baseUrl,
    viewports,
    routes,
    observations: sortedObservations,
    findings,
  });

  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'findings.json'), JSON.stringify({
    tool: 'mq-08a',
    schemaVersion: 1,
    baseUrl,
    viewports,
    focusKeys,
    routes: routes.map((route) => ({ pathname: route.pathname, lang: route.lang || null })),
    summary: summary.counts,
    findings,
  }, null, 2));
  await fs.writeFile(path.join(outDir, 'observations.json'), JSON.stringify({
    schemaVersion: 1,
    viewports,
    observations: sortedObservations,
  }, null, 2));
  await fs.writeFile(path.join(outDir, 'summary.txt'), summary.text);

  return summary;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(usage());
    return 64;
  }

  if (opts.help) {
    console.log(usage());
    return 0;
  }
  if (!opts.baseUrl) {
    console.error('Missing --base-url.');
    console.error(usage());
    return 64;
  }
  if (!opts.out) {
    console.error('Missing --out.');
    console.error(usage());
    return 64;
  }

  let baseUrlObject;
  try {
    baseUrlObject = assertLocalBaseUrl(opts.baseUrl);
  } catch (error) {
    console.error(error.message);
    return 64;
  }

  const baseUrl = baseUrlObject.href;
  const origin = baseUrlObject.origin;
  const outDir = path.resolve(process.cwd(), opts.out);

  let viewports;
  try {
    viewports = parseNumberList(opts.viewports, '--viewports');
  } catch (error) {
    console.error(error.message);
    return 64;
  }
  if (!viewports.length) {
    console.error('--viewports is empty.');
    return 64;
  }

  const focusKeys = String(opts.focusKeys).split(',').map((part) => part.trim()).filter(Boolean);
  const maxPages = Number.parseInt(opts.maxPages, 10);
  const timeout = Number.parseInt(opts.timeout, 10);
  if (!Number.isFinite(maxPages) || maxPages < 1) {
    console.error('--max-pages must be a positive integer.');
    return 64;
  }
  if (!Number.isFinite(timeout) || timeout < 1000) {
    console.error('--timeout must be an integer of at least 1000 milliseconds.');
    return 64;
  }

  const playwright = await loadPlaywright();
  if (playwright.error) {
    console.error('Playwright is not available. ' + playwright.error);
    console.error('The collector cannot run without a browser. It does not install a browser.');
    return 2;
  }

  let browser;
  try {
    browser = await playwright.chromium.launch({ headless: true });
  } catch (error) {
    console.error('Cannot launch Chromium. Is the browser installed?');
    console.error(error.message);
    return 3;
  }

  const findings = new FindingSet();

  try {
    let routes;
    if (opts.routes) {
      routes = [];
      for (const part of String(opts.routes).split(',').map((value) => value.trim()).filter(Boolean)) {
        let url;
        try {
          url = new URL(part, baseUrl);
        } catch {
          console.error(`--routes contains an invalid route: ${part}`);
          return 64;
        }
        if (url.origin !== origin) {
          console.error(`--routes contains a route on another origin: ${part}`);
          return 64;
        }
        routes.push({ url: url.href, pathname: url.pathname, lang: '', hasScreens: true });
      }
      routes.sort((left, right) => left.pathname.localeCompare(right.pathname));
    } else {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await page.route('**/*', (route) => {
        try {
          const requestUrl = new URL(route.request().url());
          if (requestUrl.protocol === 'data:' || requestUrl.protocol === 'blob:') return route.continue();
          if (requestUrl.origin !== origin) return route.abort();
        } catch {
          return route.abort();
        }
        return route.continue();
      });
      routes = await discoverRoutes({ page, baseUrl, origin, maxPages, timeout, findings });
      await context.close();
    }

    if (!routes.length) {
      console.error('No route with #product-screens was found. Check --base-url and the built site.');
      return 4;
    }

    const observations = await auditRoutes({
      browser,
      origin,
      baseUrl,
      routes,
      viewports,
      focusKeys,
      outDir,
      timeout,
      findings,
    });

    const summary = await writeOutput({
      outDir,
      baseUrl,
      viewports,
      focusKeys,
      routes,
      observations,
      findings: findings.list(),
    });

    console.log(summary.text);

    if (opts.strict && summary.counts.error > 0) return 1;
    return 0;
  } finally {
    await browser.close().catch(() => {});
  }
}

main().then((code) => {
  process.exitCode = code;
}).catch((error) => {
  console.error(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
