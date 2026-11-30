#!/usr/bin/env node
// Static accessibility regression check for the GRISTORA marketing site.
// Read static HTML only. Report failures and uncertain cases.
// This check does not replace axe or a manual review.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_ELEMENTS = new Set(['script', 'style']);

const KNOWN_LOCALES = [
  'ar',
  'de',
  'en',
  'es',
  'fr',
  'it',
  'ja',
  'ko',
  'nl',
  'pl',
  'pt',
  'ru',
  'tr',
  'zh',
];

const LANG_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{1,8})*$/;

const NAMEABLE_CONTROLS = new Set(['a', 'button']);

const ENTITIES = new Map([
  ['amp', '&'],
  ['apos', "'"],
  ['gt', '>'],
  ['lt', '<'],
  ['nbsp', '\u00a0'],
  ['quot', '"'],
]);

const HELP_TEXT = `check-static-a11y.mjs - static accessibility regression check for marketing HTML.

Usage:
  node marketing-site/scripts/check-static-a11y.mjs [options] [path...]

Options:
  --root <dir>        Base directory for expected-locale detection. Default: the input directory.
  --default-lang <l>  Expected lang for a file outside a locale folder. Default: en.
  --expect-lang <l>   Expected lang for all files. Use this value instead of the path rule.
  --json              Write a JSON report.
  --verbose           Print files with no finding.
  --help              Show this text.

Rules that make a failure:
  html-lang-missing, html-lang-invalid, html-lang-mismatch, document-title-missing,
  duplicate-id, img-alt-missing, control-name-missing, main-landmark-missing.

Rules with uncertain evidence (reported, never a failure):
  img-alt-hidden, control-name-uncertain.

Locale rule:
  A path segment equal to a known locale code sets the expected lang.
  Example: dist/tr/index.html expects lang="tr". Other files use --default-lang.

Limits:
  The check reads static HTML. It ignores script, style and comment content.
  It does not run a browser, load CSS or compute an accessible name.
  A file with no failure can still have a WCAG problem. Use axe and a manual review.

Exit status: 0 when no failure, 1 when a failure exists, 2 on a usage error.
`;

function decodeEntities(value) {
  if (!value.includes('&')) return value;
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, body) => {
    const lower = body.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return ENTITIES.get(lower) ?? match;
  });
}

function parseAttributes(source) {
  const attrs = new Map();
  const length = source.length;
  let i = 0;
  while (i < length) {
    while (i < length && /\s/.test(source[i])) i += 1;
    if (i >= length) break;
    if (source[i] === '/') {
      i += 1;
      continue;
    }
    const nameStart = i;
    while (i < length && !/[\s=]/.test(source[i]) && source[i] !== '/') i += 1;
    const rawName = source.slice(nameStart, i);
    if (rawName === '') {
      i += 1;
      continue;
    }
    const name = rawName.toLowerCase();
    while (i < length && /\s/.test(source[i])) i += 1;
    let value = '';
    if (source[i] === '=') {
      i += 1;
      while (i < length && /\s/.test(source[i])) i += 1;
      const quote = source[i];
      if (quote === '"' || quote === "'") {
        i += 1;
        const valueStart = i;
        while (i < length && source[i] !== quote) i += 1;
        value = source.slice(valueStart, i);
        if (i < length) i += 1;
      } else {
        const valueStart = i;
        while (i < length && !/\s/.test(source[i])) i += 1;
        value = source.slice(valueStart, i);
      }
    }
    attrs.set(name, decodeEntities(value));
  }
  return attrs;
}

function readTag(html, start) {
  if (start + 1 >= html.length) return null;
  let i = start + 1;
  let closing = false;
  if (html[i] === '/') {
    closing = true;
    i += 1;
  }
  const nameStart = i;
  while (i < html.length && /[A-Za-z0-9:-]/.test(html[i])) i += 1;
  if (i === nameStart) return null;
  const name = html.slice(nameStart, i).toLowerCase();
  let j = i;
  let quote = null;
  while (j < html.length) {
    const char = html[j];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      break;
    }
    j += 1;
  }
  if (j >= html.length) return null;
  const inner = html.slice(i, j);
  const selfClosing = /\/\s*$/.test(inner);
  const attrs = closing ? new Map() : parseAttributes(inner);
  return {
    type: 'tag',
    name,
    closing,
    selfClosing,
    attrs,
    start,
    end: j + 1,
  };
}

function indexOfClosingTag(html, name, from) {
  const needle = `</${name}`.toLowerCase();
  const lower = html.toLowerCase();
  let index = lower.indexOf(needle, from);
  while (index !== -1) {
    const char = html[index + needle.length];
    if (char === undefined || char === '>' || char === '/' || /\s/.test(char)) {
      return index;
    }
    index = lower.indexOf(needle, index + 1);
  }
  return -1;
}

function createTextToken(html, start, end) {
  return {
    type: 'text',
    value: html.slice(start, end),
    start,
    end,
    hidden: false,
  };
}

export function tokenize(html) {
  const tokens = [];
  const length = html.length;
  let i = 0;
  let runStart = 0;

  while (i < length) {
    if (html[i] !== '<') {
      i += 1;
      continue;
    }

    if (html.startsWith('<!--', i)) {
      if (i > runStart) tokens.push(createTextToken(html, runStart, i));
      const end = html.indexOf('-->', i + 4);
      i = end === -1 ? length : end + 3;
      runStart = i;
      continue;
    }

    if (html[i + 1] === '!' || html[i + 1] === '?') {
      if (i > runStart) tokens.push(createTextToken(html, runStart, i));
      const end = html.indexOf('>', i + 2);
      i = end === -1 ? length : end + 1;
      runStart = i;
      continue;
    }

    const tag = readTag(html, i);
    if (!tag) {
      i += 1;
      continue;
    }

    if (i > runStart) tokens.push(createTextToken(html, runStart, i));
    tokens.push(tag);
    i = tag.end;
    runStart = i;

    if (!tag.closing && RAW_TEXT_ELEMENTS.has(tag.name)) {
      const close = indexOfClosingTag(html, tag.name, i);
      if (close !== -1) {
        i = close;
        runStart = close;
      }
    }
  }

  if (length > runStart) tokens.push(createTextToken(html, runStart, length));
  return tokens;
}

export function annotateHidden(tokens) {
  const stack = [];
  let hiddenDepth = 0;

  for (const token of tokens) {
    if (token.type === 'text') {
      token.hidden = hiddenDepth > 0;
      continue;
    }

    if (token.closing) {
      const top = stack[stack.length - 1];
      if (top && top.name === token.name) {
        stack.pop();
        if (top.hidden) hiddenDepth -= 1;
      }
      token.hidden = hiddenDepth > 0;
      continue;
    }

    const ariaHidden = (token.attrs.get('aria-hidden') ?? '').trim().toLowerCase();
    token.hidden = hiddenDepth > 0 || ariaHidden === 'true';

    if (!VOID_ELEMENTS.has(token.name) && !token.selfClosing) {
      stack.push({ name: token.name, hidden: token.hidden });
      if (token.hidden) hiddenDepth += 1;
    }
  }

  return tokens;
}

function computeLineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function positionAt(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (starts[mid] <= offset) low = mid;
    else high = mid - 1;
  }
  return { line: low + 1, column: offset - starts[low] + 1 };
}

function compareIssues(a, b) {
  if (a.line !== b.line) return a.line - b.line;
  if (a.column !== b.column) return a.column - b.column;
  if (a.rule < b.rule) return -1;
  if (a.rule > b.rule) return 1;
  return 0;
}

function findTitle(tokens) {
  let inHead = false;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'tag') continue;
    if (token.name === 'head') {
      inHead = !token.closing;
      continue;
    }
    if (!inHead || token.closing || token.name !== 'title') continue;
    for (let j = i + 1; j < tokens.length; j += 1) {
      const next = tokens[j];
      if (next.type === 'text') return { value: next.value, start: token.start };
      if (next.type === 'tag') return { value: '', start: token.start };
    }
    return { value: '', start: token.start };
  }
  return undefined;
}

function collectContent(tokens, openIndex) {
  const open = tokens[openIndex];
  if (!open || open.selfClosing) return [];
  const inner = [];
  let depth = 1;
  let index = openIndex + 1;
  while (index < tokens.length && depth > 0) {
    const token = tokens[index];
    if (token.type === 'text') {
      inner.push(token);
      index += 1;
      continue;
    }
    if (token.name === open.name) {
      if (token.closing) {
        depth -= 1;
        if (depth === 0) break;
      } else if (!token.selfClosing) {
        depth += 1;
      }
    }
    inner.push(token);
    index += 1;
  }
  return inner;
}

function hasNonEmpty(value) {
  return typeof value === 'string' && value.trim() !== '';
}

export function evaluateControlName(element, innerTokens) {
  const attrs = element.attrs;
  for (const name of ['aria-label', 'aria-labelledby', 'title']) {
    if (hasNonEmpty(attrs.get(name))) return { status: 'named', source: name };
  }

  let text = '';
  let hasElement = false;
  let hasVisibleMeaningfulElement = false;
  let hasVisibleImageAlt = false;
  let hasVisibleSvgTitle = false;

  for (let i = 0; i < innerTokens.length; i += 1) {
    const token = innerTokens[i];
    if (token.type === 'text') {
      if (!token.hidden) text += token.value;
      continue;
    }
    if (token.closing) continue;

    hasElement = true;
    if (token.hidden) continue;

    if (token.name === 'img') {
      const alt = token.attrs.get('alt');
      if (alt === undefined) {
        hasVisibleMeaningfulElement = true;
        continue;
      }
      if (alt.trim() !== '') {
        hasVisibleImageAlt = true;
        continue;
      }
      // An empty alt is decorative, but aria-label, aria-labelledby and title
      // give the image a name. This image then names the parent control.
      for (const name of ['aria-label', 'aria-labelledby', 'title']) {
        if (hasNonEmpty(token.attrs.get(name))) hasVisibleImageAlt = true;
      }
      continue;
    }

    if (token.name === 'title') {
      const next = innerTokens[i + 1];
      if (next && next.type === 'text' && next.value.trim() !== '') hasVisibleSvgTitle = true;
      continue;
    }

    hasVisibleMeaningfulElement = true;
  }

  if (text.trim() !== '') return { status: 'named', source: 'text' };
  if (hasVisibleImageAlt) return { status: 'named', source: 'image-alt' };
  if (hasVisibleSvgTitle) return { status: 'named', source: 'svg-title' };
  if (!hasElement) return { status: 'missing', reason: 'the element is empty' };
  if (!hasVisibleMeaningfulElement) {
    return { status: 'missing', reason: 'all child elements are aria-hidden or decorative' };
  }
  return { status: 'uncertain' };
}

export function checkDocument(file, html, options = {}) {
  const expectedLang = options.expectedLang;
  const tokens = annotateHidden(tokenize(html));
  const lineStarts = computeLineStarts(html);
  const issues = [];
  let passed = 0;

  const add = (rule, message, offset, severity = 'fail') => {
    const position = positionAt(lineStarts, Math.max(0, offset));
    issues.push({
      rule,
      severity,
      message,
      line: position.line,
      column: position.column,
    });
  };

  const htmlTag = tokens.find(
    (token) => token.type === 'tag' && !token.closing && token.name === 'html',
  );
  if (!htmlTag) {
    add('html-lang-missing', 'no <html> element found', 0);
  } else {
    const lang = htmlTag.attrs.get('lang');
    if (!hasNonEmpty(lang)) {
      add('html-lang-missing', '<html> has no lang attribute', htmlTag.start);
    } else if (!LANG_PATTERN.test(lang.trim().toLowerCase())) {
      add('html-lang-invalid', `<html lang="${lang}"> is not a simple language tag`, htmlTag.start);
    } else if (expectedLang && lang.trim().toLowerCase() !== expectedLang) {
      add(
        'html-lang-mismatch',
        `<html lang="${lang}"> does not match the expected locale "${expectedLang}"`,
        htmlTag.start,
      );
    } else {
      passed += 1;
    }
  }

  const title = findTitle(tokens);
  if (!title) {
    add('document-title-missing', 'document has no <title> element in <head>', 0);
  } else if (title.value.trim() === '') {
    add('document-title-missing', '<title> is empty', title.start);
  } else {
    passed += 1;
  }

  const ids = new Map();
  for (const token of tokens) {
    if (token.type !== 'tag' || token.closing) continue;
    const id = token.attrs.get('id');
    if (id === undefined) continue;
    const value = id.trim();
    if (value === '') continue;
    if (!ids.has(value)) ids.set(value, []);
    ids.get(value).push(token.start);
  }
  const duplicates = [...ids.entries()]
    .filter(([, positions]) => positions.length > 1)
    .sort((a, b) => a[1][0] - b[1][0]);
  if (duplicates.length === 0) {
    passed += 1;
  } else {
    for (const [value, positions] of duplicates) {
      const lines = positions.map((offset) => positionAt(lineStarts, offset).line);
      add(
        'duplicate-id',
        `id "${value}" appears ${positions.length} times (lines ${lines.join(', ')})`,
        positions[1],
      );
    }
  }

  let imagePasses = 0;
  for (const token of tokens) {
    if (token.type !== 'tag' || token.closing || token.name !== 'img') continue;
    const alt = token.attrs.get('alt');
    if (alt !== undefined) {
      imagePasses += 1;
      continue;
    }
    if (token.hidden) {
      add(
        'img-alt-hidden',
        '<img> is aria-hidden and has no alt attribute; verify that it is decorative',
        token.start,
        'uncertain',
      );
    } else {
      add('img-alt-missing', '<img> has no alt attribute', token.start);
    }
  }
  if (imagePasses > 0) passed += 1;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type !== 'tag' || token.closing) continue;
    if (!NAMEABLE_CONTROLS.has(token.name)) continue;
    if (token.name === 'a' && !token.attrs.has('href')) continue;
    if (token.hidden) continue;
    const role = (token.attrs.get('role') ?? '').toLowerCase();
    if (/(^|\s)(presentation|none)(\s|$)/.test(role)) continue;

    const inner = collectContent(tokens, i);
    const result = evaluateControlName(token, inner);
    if (result.status === 'named') {
      passed += 1;
      continue;
    }
    if (result.status === 'missing') {
      add(
        'control-name-missing',
        `<${token.name}> has no accessible name: ${result.reason}`,
        token.start,
      );
    } else {
      add(
        'control-name-uncertain',
        `<${token.name}> may have no accessible name; verify with a rendered check`,
        token.start,
        'uncertain',
      );
    }
  }

  const hasMain = tokens.some((token) => {
    if (token.type !== 'tag' || token.closing) return false;
    if (token.name === 'main') return true;
    const role = (token.attrs.get('role') ?? '').toLowerCase();
    return /(^|\s)main(\s|$)/.test(role);
  });
  if (hasMain) passed += 1;
  else add('main-landmark-missing', 'no <main> element or role="main"', 0);

  issues.sort(compareIssues);
  return { file, issues, passed };
}

export function expectedLangFor(filePath, options = {}) {
  const root = options.root;
  const defaultLang = options.defaultLang ?? 'en';
  const locales = options.locales ?? KNOWN_LOCALES;
  const relative = root ? path.relative(root, filePath) : filePath;
  const segments = relative.split(/[\\/]+/);
  segments.pop();
  for (const segment of segments) {
    const value = segment.toLowerCase();
    if (locales.includes(value)) return value;
  }
  return defaultLang;
}

function collectHtmlFiles(target) {
  const files = [];
  const stat = statSync(target, { throwIfNoEntry: false });
  if (!stat) return files;
  if (stat.isFile()) {
    if (/\.html?$/i.test(target)) files.push(target);
    return files;
  }
  if (!stat.isDirectory()) return files;
  const entries = readdirSync(target, { withFileTypes: true }).sort((a, b) => {
    if (a.name < b.name) return -1;
    if (a.name > b.name) return 1;
    return 0;
  });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    if (entry.isSymbolicLink()) continue;
    files.push(...collectHtmlFiles(path.join(target, entry.name)));
  }
  return files;
}

function validateLangFlag(value, flag) {
  if (value === undefined) return `the ${flag} option needs a value`;
  if (!LANG_PATTERN.test(value.trim().toLowerCase())) {
    return `the ${flag} value "${value}" is not a simple language tag`;
  }
  return null;
}

export function runCli(argv = [], options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const write = options.write ?? ((text) => process.stdout.write(text));
  const writeError = options.writeError ?? ((text) => process.stderr.write(text));

  const parsed = {
    json: false,
    verbose: false,
    expectLang: undefined,
    defaultLang: 'en',
    root: undefined,
    inputs: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === '--help' || value === '-h') {
      write(HELP_TEXT);
      return 0;
    } else if (value === '--json') {
      parsed.json = true;
    } else if (value === '--verbose') {
      parsed.verbose = true;
    } else if (value === '--expect-lang') {
      i += 1;
      parsed.expectLang = argv[i];
    } else if (value.startsWith('--expect-lang=')) {
      parsed.expectLang = value.slice('--expect-lang='.length);
    } else if (value === '--default-lang') {
      i += 1;
      parsed.defaultLang = argv[i];
    } else if (value.startsWith('--default-lang=')) {
      parsed.defaultLang = value.slice('--default-lang='.length);
    } else if (value === '--root') {
      i += 1;
      parsed.root = argv[i];
    } else if (value.startsWith('--root=')) {
      parsed.root = value.slice('--root='.length);
    } else if (value.startsWith('-')) {
      writeError(`unknown option: ${value}\n`);
      return 2;
    } else {
      parsed.inputs.push(value);
    }
  }

  if (parsed.expectLang !== undefined) {
    const problem = validateLangFlag(parsed.expectLang, '--expect-lang');
    if (problem) {
      writeError(`${problem}\n`);
      return 2;
    }
    parsed.expectLang = parsed.expectLang.trim().toLowerCase();
  }

  const defaultProblem = validateLangFlag(parsed.defaultLang, '--default-lang');
  if (defaultProblem) {
    writeError(`${defaultProblem}\n`);
    return 2;
  }
  parsed.defaultLang = parsed.defaultLang.trim().toLowerCase();

  if (parsed.inputs.length === 0) {
    const candidates = ['marketing-site/dist', 'dist', 'marketing-site/build', 'build'];
    for (const candidate of candidates) {
      const full = path.resolve(cwd, candidate);
      const stat = statSync(full, { throwIfNoEntry: false });
      if (stat && stat.isDirectory()) {
        parsed.inputs.push(candidate);
        break;
      }
    }
    if (parsed.inputs.length === 0) {
      writeError('no HTML build directory found. Pass a directory or file. Use --help.\n');
      return 2;
    }
  }

  const files = [];
  for (const input of parsed.inputs) {
    const full = path.resolve(cwd, input);
    const stat = statSync(full, { throwIfNoEntry: false });
    if (!stat) {
      writeError(`input not found: ${input}\n`);
      return 2;
    }
    files.push(...collectHtmlFiles(full));
  }

  const uniqueFiles = [...new Set(files)].sort((a, b) => {
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  });

  if (uniqueFiles.length === 0) {
    writeError('no HTML files found in the inputs\n');
    return 2;
  }

  let root;
  if (parsed.root !== undefined) {
    root = path.resolve(cwd, parsed.root);
  } else if (parsed.inputs.length === 1) {
    const single = path.resolve(cwd, parsed.inputs[0]);
    const stat = statSync(single, { throwIfNoEntry: false });
    root = stat && stat.isDirectory() ? single : path.dirname(single);
  } else {
    root = cwd;
  }

  const results = uniqueFiles.map((file) => {
    const html = readFileSync(file, 'utf8');
    const expectedLang =
      parsed.expectLang ?? expectedLangFor(file, { root, defaultLang: parsed.defaultLang });
    const display = path.relative(cwd, file).split(path.sep).join('/');
    return checkDocument(display, html, { expectedLang });
  });

  const failures = results.reduce(
    (sum, result) => sum + result.issues.filter((issue) => issue.severity === 'fail').length,
    0,
  );
  const uncertain = results.reduce(
    (sum, result) => sum + result.issues.filter((issue) => issue.severity !== 'fail').length,
    0,
  );

  if (parsed.json) {
    const report = {
      files: results,
      summary: { files: results.length, failures, uncertain },
    };
    write(`${JSON.stringify(report, null, 2)}\n`);
    return failures > 0 ? 1 : 0;
  }

  const lines = [];
  for (const result of results) {
    const fileIssues = [...result.issues].sort(compareIssues);
    if (fileIssues.length === 0) {
      if (parsed.verbose) lines.push(`ok   ${result.file}`);
      continue;
    }
    lines.push(result.file);
    for (const issue of fileIssues) {
      const label = issue.severity === 'fail' ? 'FAIL' : 'UNCERTAIN';
      lines.push(`  ${label} line ${issue.line} [${issue.rule}] ${issue.message}`);
    }
  }
  lines.push('');
  lines.push(`summary: ${results.length} files, ${failures} failures, ${uncertain} uncertain`);
  lines.push(
    'Note: static HTML only. The check does not run a browser, load CSS or compute an accessible name.',
  );
  if (uncertain > 0) {
    lines.push('UNCERTAIN items need a rendered check with axe and a manual review.');
  }
  write(`${lines.join('\n')}\n`);

  return failures > 0 ? 1 : 0;
}

const entry = process.argv[1];
if (entry && pathToFileURL(entry).href === import.meta.url) {
  process.exitCode = runCli(process.argv.slice(2));
}
