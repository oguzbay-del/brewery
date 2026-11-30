#!/usr/bin/env node
/**
 * check-localized-links.mjs
 *
 * Read the local Astro build of the marketing site.
 * Check internal page targets, fragment targets and language switch targets.
 * Do not use the network. Do not write to the source tree.
 *
 * Usage:
 *   node marketing-site/scripts/check-localized-links.mjs
 *   node marketing-site/scripts/check-localized-links.mjs --build-dir marketing-site/dist
 *   node marketing-site/scripts/check-localized-links.mjs --base-path /site --json
 *
 * Exit code 0: no failure. Exit code 1: broken link. Exit code 2: usage or build error.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const INTERNAL_ORIGIN = 'https://internal.invalid';
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_BUILD_DIR = path.resolve(SCRIPT_DIR, '..', 'dist');

/** File types that are not a page. The check reports them separately. */
export const NON_PAGE_EXTENSIONS = new Set([
  '.avif',
  '.css',
  '.csv',
  '.eot',
  '.gif',
  '.gz',
  '.ico',
  '.jpeg',
  '.jpg',
  '.js',
  '.json',
  '.map',
  '.mjs',
  '.mp3',
  '.mp4',
  '.otf',
  '.pdf',
  '.png',
  '.svg',
  '.tar',
  '.tgz',
  '.ttf',
  '.txt',
  '.webm',
  '.webmanifest',
  '.webp',
  '.woff',
  '.woff2',
  '.xml',
  '.zip',
]);

const USAGE = [
  'Check the internal links of the marketing site build.',
  '',
  'Options:',
  '  --build-dir <dir>    Build output directory. Default: marketing-site/dist',
  '  --base-path <path>   Site base path, for example /site. Default: SITE_BASE_PATH or empty',
  '  --site-origin <url>  Treat this origin as internal. Repeat the option for more origins',
  '  --json               Print the result as JSON',
  '  -h, --help           Print this text',
  '',
  'Exit code 0: no failure. Exit code 1: broken link. Exit code 2: usage or build error.',
].join('\n');

const ANCHOR_PATTERN = /<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const LINK_PATTERN = /<link\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ID_PATTERN = /\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi;

/**
 * Compare two strings without a locale. A Turkish locale must not change the order.
 *
 * @param {string} left
 * @param {string} right
 * @returns {number}
 */
function compareText(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/**
 * Decode the HTML entities that can occur in an attribute value.
 *
 * @param {string} value
 * @returns {string}
 */
function decodeEntities(value) {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&#0*39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, '\u00a0')
    .replace(/&#0*38;/g, '&')
    .replace(/&amp;/gi, '&');
}

/**
 * Parse an attribute string into a map. The first occurrence of a name wins.
 *
 * @param {string} source
 * @returns {Map<string, string>}
 */
function parseAttributes(source) {
  const attributes = new Map();
  const pattern = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match = pattern.exec(source);
  while (match !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    if (!attributes.has(name)) attributes.set(name, decodeEntities(value));
    match = pattern.exec(source);
  }
  return attributes;
}

/**
 * Collect the fragment targets of a document.
 *
 * @param {string} html
 * @returns {Set<string>}
 */
function collectFragmentIds(html) {
  const ids = new Set();
  for (const match of html.matchAll(ID_PATTERN)) {
    const value = match[1] ?? match[2] ?? match[3] ?? '';
    if (value !== '') ids.add(decodeEntities(value));
  }
  for (const match of html.matchAll(ANCHOR_PATTERN)) {
    const attributes = parseAttributes(match[1]);
    const name = attributes.get('name');
    if (name !== undefined && name !== '') ids.add(name);
  }
  return ids;
}

/**
 * Read one HTML document. Return the fragment targets, the anchors and the alternates.
 *
 * @param {string} html
 * @returns {{ ids: Set<string>, anchors: Map<string, string>[], alternates: Map<string, string>[] }}
 */
export function parseHtmlDocument(html) {
  const source = String(html ?? '');
  const ids = collectFragmentIds(source);
  const anchors = [];
  const alternates = [];

  for (const match of source.matchAll(ANCHOR_PATTERN)) {
    anchors.push(parseAttributes(match[1]));
  }

  for (const match of source.matchAll(LINK_PATTERN)) {
    const attributes = parseAttributes(match[1]);
    const rel = (attributes.get('rel') ?? '').toLowerCase();
    if (rel.split(/\s+/).includes('alternate')) alternates.push(attributes);
  }

  return { ids, anchors, alternates };
}

/**
 * Normalize a site base path. Return an empty string for the site root.
 *
 * @param {string} value
 * @returns {string}
 */
export function normalizeBasePath(value) {
  let base = String(value ?? '').trim();
  if (base === '') return '';

  const absolute = /^https?:\/\/[^/]+(\/.*)?$/i.exec(base);
  if (absolute !== null) base = absolute[1] ?? '';

  base = base.replace(/\/{2,}/g, '/');
  if (base === '' || base === '/') return '';
  if (!base.startsWith('/')) base = `/${base}`;
  while (base.length > 1 && base.endsWith('/')) base = base.slice(0, -1);
  return base === '/' ? '' : base;
}

/**
 * Remove the site base path from a site path.
 *
 * @param {string} value
 * @param {string} basePath
 * @returns {string}
 */
export function stripBasePath(value, basePath) {
  const base = normalizeBasePath(basePath);
  const text = String(value ?? '');
  if (base === '') return text;
  if (text === base) return '/';
  if (text.startsWith(`${base}/`)) return text.slice(base.length);
  return text;
}

/**
 * Make one route key.
 *
 * The key ignores the query, the fragment, "index.html", "index.htm" and a trailing slash.
 * The leading slash is added before the index file is removed. This keeps the root page key
 * at "/" for every input form: "/", "", "index.html", "/index.html" and "/index.htm".
 *
 * @param {string} value
 * @returns {string}
 */
export function canonicalPage(value) {
  let result = String(value ?? '');
  const cut = result.search(/[?#]/);
  if (cut !== -1) result = result.slice(0, cut);

  result = result.replace(/\/{2,}/g, '/');
  if (!result.startsWith('/')) result = `/${result}`;

  const lower = result.toLowerCase();
  if (lower.endsWith('/index.html')) result = `${result.slice(0, -'/index.html'.length)}/`;
  else if (lower.endsWith('/index.htm')) result = `${result.slice(0, -'/index.htm'.length)}/`;
  else if (lower.endsWith('.html')) result = result.slice(0, -'.html'.length);
  else if (lower.endsWith('.htm')) result = result.slice(0, -'.htm'.length);

  result = result.replace(/\/+$/, '');
  return result === '' ? '/' : result;
}

/**
 * @param {string} value
 * @returns {string}
 */
function toPosix(value) {
  return value.split(path.sep).join('/');
}

/**
 * Map a file name in the build directory to a URL path.
 *
 * @param {string} relativePath
 * @returns {string}
 */
function toUrlPath(relativePath) {
  const relative = toPosix(relativePath);
  if (relative === 'index.html') return '/';
  if (relative.endsWith('/index.html')) return `/${relative.slice(0, -'index.html'.length)}`;
  if (relative.endsWith('.html')) return `/${relative.slice(0, -'.html'.length)}`;
  return `/${relative}`;
}

/**
 * Decode the percent escapes of each path segment.
 *
 * @param {string} pathname
 * @returns {string}
 */
function decodePath(pathname) {
  return pathname
    .split('/')
    .map((segment) => {
      if (segment === '' || !segment.includes('%')) return segment;
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join('/');
}

/**
 * @param {Iterable<string>} values
 * @returns {Set<string>}
 */
function normalizeOrigins(values) {
  const origins = new Set();
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text === '') continue;
    try {
      origins.add(new URL(text).origin);
    } catch {
      // Ignore a value that is not a URL.
    }
  }
  return origins;
}

/**
 * Classify one href.
 *
 * The result kind is one of: "skip", "invalid", "ignored", "external", "resource", "internal".
 *
 * @param {string} href
 * @param {{ sourceBase?: string, basePath?: string, siteOrigins?: Set<string> | string[] }} [context]
 * @returns {{ kind: string, raw: string, target?: string, fragment?: string | null, url?: string, reason?: string }}
 */
export function classifyHref(href, context = {}) {
  const raw = String(href ?? '').trim();
  const basePath = normalizeBasePath(context.basePath ?? '');
  const sourceBase = context.sourceBase ?? '/';
  const siteOrigins =
    context.siteOrigins instanceof Set ? context.siteOrigins : new Set(context.siteOrigins ?? []);

  if (raw === '') return { kind: 'skip', raw };

  const decoded = decodeEntities(raw).trim();
  if (decoded === '' || decoded === '#') return { kind: 'skip', raw };

  let parsed;
  try {
    parsed = new URL(decoded, `${INTERNAL_ORIGIN}${sourceBase}`);
  } catch {
    return { kind: 'invalid', raw, reason: 'the URL cannot be parsed' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { kind: 'ignored', raw, reason: `protocol ${parsed.protocol}` };
  }

  if (parsed.origin !== INTERNAL_ORIGIN && !siteOrigins.has(parsed.origin)) {
    return { kind: 'external', raw, url: parsed.href };
  }

  const pathname = stripBasePath(decodePath(parsed.pathname), basePath);
  const target = canonicalPage(pathname);

  const lastSegment = pathname.split('/').filter((segment) => segment !== '').pop() ?? '';
  const dotIndex = lastSegment.lastIndexOf('.');
  const extension = dotIndex > 0 ? lastSegment.slice(dotIndex).toLowerCase() : '';
  if (extension !== '' && NON_PAGE_EXTENSIONS.has(extension)) {
    return { kind: 'resource', raw, target, reason: `file type ${extension}` };
  }

  let fragment = null;
  if (parsed.hash.length > 1) {
    const value = parsed.hash.slice(1);
    let fragmentValue = value;
    try {
      fragmentValue = decodeURIComponent(value);
    } catch {
      fragmentValue = value;
    }
    fragmentValue = decodeEntities(fragmentValue);
    if (fragmentValue !== '' && !fragmentValue.startsWith(':~:')) fragment = fragmentValue;
  }

  return { kind: 'internal', raw, target, fragment };
}

/**
 * @param {string} root
 * @returns {string[]}
 */
function listHtmlFiles(root) {
  const files = [];
  const visit = (directory) => {
    const entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
      compareText(left.name, right.name),
    );
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) files.push(full);
    }
  };
  visit(root);
  return files;
}

/**
 * @param {{ lang: string, href: string, target: string }[]} switches
 * @param {Set<string>} seen
 * @param {{ lang: string, href: string, target: string }} entry
 */
function addSwitch(switches, seen, entry) {
  const key = `${entry.lang}|${entry.target}`;
  if (seen.has(key)) return;
  seen.add(key);
  switches.push(entry);
}

/**
 * Read the build directory and index every page.
 *
 * @param {{ buildDir?: string, basePath?: string, siteOrigins?: Iterable<string> }} [options]
 * @returns {{
 *   buildDir: string,
 *   basePath: string,
 *   pages: Map<string, {
 *     key: string,
 *     file: string,
 *     relativePath: string,
 *     resolveBase: string,
 *     ids: Set<string>,
 *     links: ReturnType<typeof classifyHref>[],
 *     switches: { lang: string, href: string, target: string }[]
 *   }>
 * }}
 */
export function loadSite(options = {}) {
  const buildDir = path.resolve(options.buildDir ?? DEFAULT_BUILD_DIR);
  const basePath = normalizeBasePath(options.basePath ?? '');
  const siteOrigins = normalizeOrigins(options.siteOrigins ?? []);
  const files = listHtmlFiles(buildDir);

  if (files.length === 0) {
    throw new Error(`No HTML file in the build directory: ${buildDir}`);
  }

  const pages = new Map();

  for (const file of files) {
    const relativePath = toPosix(path.relative(buildDir, file));
    const key = canonicalPage(stripBasePath(toUrlPath(relativePath), basePath));

    if (pages.has(key)) {
      const first = pages.get(key).relativePath;
      throw new Error(`Two files map to route ${key}: ${first} and ${relativePath}`);
    }

    const document = parseHtmlDocument(readFileSync(file, 'utf8'));
    const directory = toPosix(path.dirname(relativePath));
    const resolveBase = directory === '' || directory === '.' ? '/' : `/${directory}/`;
    const context = { basePath, sourceBase: resolveBase, siteOrigins };

    const links = [];
    const switches = [];
    const seenSwitches = new Set();

    for (const attributes of document.anchors) {
      const href = attributes.get('href');
      if (href === undefined) continue;

      const resolved = classifyHref(href, context);
      if (resolved.kind === 'skip') continue;

      const languageValue = attributes.get('hreflang') ?? attributes.get('data-language-switch');
      if (languageValue !== undefined) {
        if (resolved.kind !== 'internal') continue;
        addSwitch(switches, seenSwitches, {
          lang: languageValue.trim().toLowerCase(),
          href: resolved.raw,
          target: resolved.target,
        });
        continue;
      }

      links.push(resolved);
    }

    for (const attributes of document.alternates) {
      const href = attributes.get('href');
      const hreflang = (attributes.get('hreflang') ?? '').trim().toLowerCase();
      if (href === undefined || hreflang === '' || hreflang === 'x-default') continue;

      const resolved = classifyHref(href, context);
      if (resolved.kind !== 'internal') continue;

      addSwitch(switches, seenSwitches, {
        lang: hreflang,
        href: resolved.raw,
        target: resolved.target,
      });
    }

    pages.set(key, { key, file, relativePath, resolveBase, ids: document.ids, links, switches });
  }

  return { buildDir, basePath, pages };
}

/**
 * Compare two failure records.
 *
 * The order is stable and free of a locale. The order is source route, failure code, href,
 * target, fragment and language. Records that share a source route and a code need the
 * extra keys, or the order changes between two runs.
 *
 * @param {{ source: string, code: string, href: string, target?: string, fragment?: string | null, lang?: string }} left
 * @param {{ source: string, code: string, href: string, target?: string, fragment?: string | null, lang?: string }} right
 * @returns {number}
 */
function compareFailures(left, right) {
  return (
    compareText(left.source, right.source) ||
    compareText(left.code, right.code) ||
    compareText(left.href, right.href) ||
    compareText(left.target ?? '', right.target ?? '') ||
    compareText(left.fragment ?? '', right.fragment ?? '') ||
    compareText(left.lang ?? '', right.lang ?? '')
  );
}

/**
 * Compare two ignored records.
 *
 * @param {{ source: string, href: string, kind: string }} left
 * @param {{ source: string, href: string, kind: string }} right
 * @returns {number}
 */
function compareIgnored(left, right) {
  return (
    compareText(left.source, right.source) ||
    compareText(left.href, right.href) ||
    compareText(left.kind, right.kind)
  );
}

/**
 * Check every page of a loaded site.
 *
 * @param {ReturnType<typeof loadSite>} site
 * @returns {{ failures: object[], ignored: object[] }}
 */
export function evaluateSite(site) {
  const failures = [];
  const ignored = [];
  const ordered = [...site.pages.values()].sort((left, right) => compareText(left.key, right.key));

  for (const page of ordered) {
    for (const link of page.links) {
      if (link.kind !== 'internal') {
        ignored.push({
          source: page.key,
          href: link.raw,
          kind: link.kind,
          reason: link.reason ?? link.url ?? '',
        });
        continue;
      }

      const target = site.pages.get(link.target);
      if (target === undefined) {
        failures.push({ code: 'missing-target', source: page.key, href: link.raw, target: link.target });
        continue;
      }

      if (link.fragment === null || link.fragment === undefined || link.fragment === 'top') continue;
      if (!target.ids.has(link.fragment)) {
        failures.push({
          code: 'missing-fragment',
          source: page.key,
          href: link.raw,
          target: link.target,
          fragment: link.fragment,
        });
      }
    }

    for (const entry of page.switches) {
      const target = site.pages.get(entry.target);
      if (target === undefined) {
        failures.push({
          code: 'language-switch-missing-target',
          source: page.key,
          href: entry.href,
          target: entry.target,
          lang: entry.lang,
        });
        continue;
      }

      if (entry.target === page.key) continue;

      const reciprocal = target.switches.some((candidate) => candidate.target === page.key);
      if (!reciprocal) {
        failures.push({
          code: 'language-switch-mismatch',
          source: page.key,
          href: entry.href,
          target: entry.target,
          lang: entry.lang,
        });
      }
    }
  }

  failures.sort(compareFailures);
  ignored.sort(compareIgnored);
  return { failures, ignored };
}

/**
 * Read a build directory and return the full check result.
 *
 * @param {{ buildDir?: string, basePath?: string, siteOrigins?: Iterable<string> }} [options]
 * @returns {{
 *   buildDir: string,
 *   basePath: string,
 *   pageCount: number,
 *   routes: string[],
 *   failures: object[],
 *   ignored: object[]
 * }}
 */
export function checkLinks(options = {}) {
  const site = loadSite(options);
  const { failures, ignored } = evaluateSite(site);
  return {
    buildDir: site.buildDir,
    basePath: site.basePath,
    pageCount: site.pages.size,
    routes: [...site.pages.keys()].sort(compareText),
    failures,
    ignored,
  };
}

/**
 * Run the command. Return the exit code. The caller writes the code to process.exitCode.
 *
 * @param {string[]} [argv]
 * @param {{ stdout?: (line: string) => void, stderr?: (line: string) => void }} [io]
 * @returns {number}
 */
export function runCheckCli(argv = process.argv.slice(2), io = {}) {
  const stdout = io.stdout ?? ((line) => process.stdout.write(`${line}\n`));
  const stderr = io.stderr ?? ((line) => process.stderr.write(`${line}\n`));

  let buildDir = DEFAULT_BUILD_DIR;
  let basePath = process.env.SITE_BASE_PATH ?? '';
  const siteOrigins = [];
  let json = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '') continue;

    const separator = argument.indexOf('=');
    const name = separator === -1 ? argument : argument.slice(0, separator);
    const inline = separator === -1 ? undefined : argument.slice(separator + 1);

    if (name === '-h' || name === '--help') {
      for (const line of USAGE.split('\n')) stdout(line);
      return 0;
    }
    if (name === '--json') {
      json = true;
      continue;
    }

    const value = () => {
      if (inline !== undefined) return inline;
      index += 1;
      const next = argv[index];
      if (next === undefined) throw new Error(`The option ${name} needs a value`);
      return next;
    };

    try {
      if (name === '--build-dir') buildDir = path.resolve(process.cwd(), value());
      else if (name === '--base-path') basePath = value();
      else if (name === '--site-origin') siteOrigins.push(value());
      else {
        stderr(`Unknown option: ${argument}`);
        for (const line of USAGE.split('\n')) stderr(line);
        return 2;
      }
    } catch (error) {
      stderr(error.message);
      return 2;
    }
  }

  let isDirectory = false;
  try {
    isDirectory = statSync(buildDir).isDirectory();
  } catch {
    isDirectory = false;
  }
  if (!isDirectory) {
    stderr(`Build directory not found: ${buildDir}`);
    stderr('Build the marketing site first. Example: npm --prefix marketing-site run build');
    return 2;
  }

  let result;
  try {
    result = checkLinks({ buildDir, basePath, siteOrigins });
  } catch (error) {
    stderr(`The link check failed: ${error.message}`);
    return 2;
  }

  if (json) {
    stdout(JSON.stringify(result, null, 2));
    return result.failures.length === 0 ? 0 : 1;
  }

  for (const failure of result.failures) {
    const fragment =
      failure.fragment === undefined || failure.fragment === null ? '' : ` fragment=${failure.fragment}`;
    stdout(
      `FAIL ${failure.code} source=${failure.source} href=${failure.href} target=${failure.target}${fragment}`,
    );
  }
  for (const item of result.ignored) {
    stdout(`SKIP ${item.kind} source=${item.source} href=${item.href}`);
  }
  stdout(`Pages: ${result.pageCount}. Failures: ${result.failures.length}. Ignored: ${result.ignored.length}.`);
  return result.failures.length === 0 ? 0 : 1;
}

const invokedDirectly = (() => {
  if (typeof process.argv[1] !== 'string') return false;
  try {
    return path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  process.exitCode = runCheckCli();
}
