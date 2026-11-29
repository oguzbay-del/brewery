#!/usr/bin/env node
/**
 * audit-css-tokens.mjs
 *
 * Report-only static audit of custom-property (CSS token) declarations and
 * var() references in the marketing CSS sources.
 *
 * Node built-ins only. The tool reads files, never writes files and never uses
 * the network. Findings are review evidence. The tool does not prove the
 * effective browser cascade, contrast or accessibility. See HELP below.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SPACE_CHARS = new Set([' ', '\t', '\n', '\r', '\f']);
const HEX_CHARS = new Set('0123456789abcdefABCDEF');
const WORD_CHARS = /[A-Za-z0-9_-]/;
const COLOR_FN_SOURCE = '(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\\(';
const VALID_HEX_LENGTHS = new Set([3, 4, 6, 8]);

const LIMITATIONS = [
  'Static text scan only. It does not evaluate the browser cascade, specificity, inheritance, @import order or styles injected by JavaScript.',
  'A reference is reported as possible undefined only when no matching declaration exists in the scanned files. A declaration outside the scanned directory is not seen.',
  'Repeated declarations and multi-context declarations are candidates. Theme and media overrides are often intentional. The tool does not prove an error.',
  'The tool does not measure contrast and does not prove accessibility.',
  'Literal colors are hex values and color functions (rgb, hsl, hwb, lab, lch, oklab, oklch, color). Named colors and values inside strings or url(...) are not counted.',
  'The CSS tokenizer is small. A brace block inside a custom-property value is read as a nested block. Unusual syntax can be misread.',
  'No network access. Files are read, never written. Symlinks that point outside the input directory are skipped.',
];

const HELP = `NAME
  audit-css-tokens.mjs - report-only audit of marketing CSS custom properties.

USAGE
  node marketing-site/scripts/audit-css-tokens.mjs [--dir <path>] [--json]
  node marketing-site/scripts/audit-css-tokens.mjs --help

OPTIONS
  --dir <path>  Directory to scan. Default: marketing-site/ (the parent of scripts/).
  --json        Print the full JSON report to stdout.
  -h, --help    Print this help.

OUTPUT
  Custom-property declarations, var() references with and without a fallback,
  possible undefined references, repeated declarations by selector and context,
  and literal color occurrences. Each finding has file and line evidence.

EXIT CODES
  0  Report written. Findings do not fail the run.
  1  Input error (directory missing or unreadable).
  2  Bad arguments.

LIMITS (read before you use the report)
  - This is a static text scan. It does not evaluate the browser cascade,
    specificity, inheritance, @import order, shadow DOM or styles injected by JS.
  - A reference is "possible undefined" only when no matching declaration exists
    in the scanned files. A declaration outside --dir is not seen.
  - Repeated declarations and multi-context declarations are classified as
    candidates. Theme and media overrides are often intentional. This tool does
    not prove an error.
  - This tool does not measure contrast and does not prove accessibility.
  - Literal colors are hex values and color functions (rgb, hsl, hwb, lab, lch,
    oklab, oklch, color). Named colors, SVG paint values and values inside
    strings or url(...) are not counted.
  - The CSS tokenizer is small. Braces inside a custom-property value are read as
    nested blocks. Unusual syntax can be misread.
  - No network access. Files are read, never written. Symlinks that point outside
    --dir are skipped.`;
class UsageError extends Error {}

function collapseWs(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function countNewlines(text, start, end) {
  let count = 0;
  const stop = Math.min(end, text.length);
  for (let i = Math.max(0, start); i < stop; i++) {
    if (text[i] === '\n') count++;
  }
  return count;
}

/** Returns the index after the closing quote, or text.length if unterminated. */
function skipString(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    const c = text[i];
    if (c === '\\') {
      i += 2;
      continue;
    }
    i++;
    if (c === quote) return i;
  }
  return text.length;
}

/** Replaces string contents with spaces. Length is preserved. */
function maskStrings(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      const end = skipString(text, i);
      out += ' '.repeat(end - i);
      i = end;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function findTopLevelColon(text) {
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i = skipString(text, i);
      continue;
    }
    if (c === '(' || c === '[') {
      depth++;
      i++;
      continue;
    }
    if (c === ')' || c === ']') {
      if (depth > 0) depth--;
      i++;
      continue;
    }
    if (c === ':' && depth === 0) return i;
    i++;
  }
  return -1;
}

/** Returns the index of the closing paren, or null. */
function extractBalanced(text, start) {
  let depth = 1;
  let i = start;
  while (i < text.length) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return { end: i };
    }
    i++;
  }
  return null;
}

function findFirstTopLevelComma(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') {
      if (depth > 0) depth--;
    } else if (c === ',' && depth === 0) {
      return i;
    }
  }
  return -1;
}

/**
 * Finds var() references, including nested var() calls inside a fallback.
 * Indices refer to the input string. Strings are masked before the scan, so a
 * var() inside a quoted string is not a reference.
 */
export function findVarReferences(value) {
  const scan = maskStrings(value);
  const lower = scan.toLowerCase();
  const refs = [];
  let i = 0;
  while (i < scan.length) {
    const idx = lower.indexOf('var(', i);
    if (idx === -1) break;
    const prev = idx > 0 ? scan[idx - 1] : '';
    if (prev && WORD_CHARS.test(prev)) {
      i = idx + 4;
      continue;
    }
    const balanced = extractBalanced(scan, idx + 4);
    if (!balanced) {
      i = idx + 4;
      continue;
    }
    const innerEnd = balanced.end;
    const inner = scan.slice(idx + 4, innerEnd);
    const comma = findFirstTopLevelComma(inner);
    const namePart = comma === -1 ? inner : inner.slice(0, comma);
    const name = namePart.trim();
    const hasFallback = comma !== -1;
    const fallbackStart = comma === -1 ? -1 : idx + 4 + comma + 1;
    const fallbackEnd = hasFallback ? innerEnd : -1;
    refs.push({
      name,
      valid: name.startsWith('--'),
      hasFallback,
      fallback: hasFallback ? value.slice(fallbackStart, fallbackEnd).trim() : null,
      index: idx,
      end: innerEnd,
      fallbackStart,
      fallbackEnd,
    });
    if (hasFallback) {
      const fallbackText = value.slice(fallbackStart, fallbackEnd);
      for (const nested of findVarReferences(fallbackText)) {
        refs.push({
          ...nested,
          index: fallbackStart + nested.index,
          end: fallbackStart + nested.end,
          fallbackStart: nested.fallbackStart === -1 ? -1 : fallbackStart + nested.fallbackStart,
          fallbackEnd: nested.fallbackEnd === -1 ? -1 : fallbackStart + nested.fallbackEnd,
        });
      }
    }
    i = innerEnd + 1;
  }
  refs.sort((a, b) => a.index - b.index || a.end - b.end);
  return refs;
}

/** Replaces url(...) calls with spaces. Length is preserved. */
function maskUrlFunctions(text) {
  const lower = text.toLowerCase();
  const chars = text.split('');
  let i = 0;
  while (i < lower.length) {
    const idx = lower.indexOf('url(', i);
    if (idx === -1) break;
    const prev = idx > 0 ? text[idx - 1] : '';
    if (prev && WORD_CHARS.test(prev)) {
      i = idx + 4;
      continue;
    }
    const balanced = extractBalanced(text, idx + 4);
    if (!balanced) {
      i = idx + 4;
      continue;
    }
    for (let k = idx; k <= balanced.end; k++) chars[k] = ' ';
    i = balanced.end + 1;
  }
  return chars.join('');
}

/** Finds hex and color-function literals in a masked declaration value. */
function findColorLiterals(text) {
  const found = [];

  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '#') continue;
    let j = i + 1;
    while (j < text.length && HEX_CHARS.has(text[j])) j++;
    const run = text.slice(i + 1, j);
    const before = i > 0 ? text[i - 1] : '';
    const after = j < text.length ? text[j] : '';
    const bounded = !(before && WORD_CHARS.test(before)) && !(after && WORD_CHARS.test(after));
    if (VALID_HEX_LENGTHS.has(run.length) && bounded) {
      found.push({ kind: 'hex', text: `#${run}`, index: i });
    }
    i = j - 1;
  }

  const fn = new RegExp(COLOR_FN_SOURCE, 'gi');
  let match;
  while ((match = fn.exec(text)) !== null) {
    const idx = match.index;
    const open = idx + match[0].length - 1;
    const balanced = extractBalanced(text, open + 1);
    const end = balanced ? balanced.end : text.length - 1;
    const call = text.slice(idx, end + 1).replace(/\s+/g, ' ').trim();
    found.push({ kind: 'function', text: call, index: idx });
    fn.lastIndex = end + 1;
  }

  found.sort((a, b) => a.index - b.index);
  return found;
}

/**
 * Parses CSS text into declarations with file, line and context evidence.
 * Comments and strings are handled safely. Structural characters (; { }) are
 * ignored inside parentheses, so unquoted url(...) data is not split.
 */
export function parseCss(text, file = 'input.css') {
  const declarations = [];
  const stack = [];
  let buf = '';
  let bufHasContent = false;
  let bufLine = 1;
  let line = 1;
  let parenDepth = 0;
  let i = 0;
  const n = text.length;

  function append(c) {
    if (!bufHasContent && !SPACE_CHARS.has(c)) {
      bufLine = line;
      bufHasContent = true;
    }
    buf += c;
  }

  function flushDeclaration() {
    const raw = buf;
    const hadContent = bufHasContent;
    buf = '';
    bufHasContent = false;
    if (!hadContent || stack.length === 0) return;
    if (!raw.trim()) return;
    const colon = findTopLevelColon(raw);
    if (colon === -1) return;
    const property = raw.slice(0, colon).trim();
    if (!property) return;
    const valueRaw = raw.slice(colon + 1);
    const leadMatch = /^\s*/.exec(valueRaw);
    const lead = leadMatch ? leadMatch[0].length : 0;
    const value = valueRaw.slice(lead).trim();
    const firstContent = raw.search(/\S/);
    let valueLine = bufLine;
    if (firstContent !== -1) {
      valueLine = bufLine + countNewlines(raw, firstContent, colon + 1 + lead);
    }
    const atRules = stack.filter((b) => b.isAtRule).map((b) => b.prelude);
    const selectors = stack.filter((b) => !b.isAtRule).map((b) => b.prelude);
    const context = stack.map((b) => b.prelude).join(' \u203a ') || '(top level)';
    declarations.push({ file, line: bufLine, valueLine, property, value, atRules, selectors, context });
  }

  while (i < n) {
    const ch = text[i];

    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      append(' ');
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') {
          line++;
          append('\n');
        } else {
          append(' ');
        }
        i++;
      }
      if (i < n) {
        i += 2;
        append(' ');
        append(' ');
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      append(ch);
      i++;
      while (i < n) {
        const c = text[i];
        if (c === '\\' && i + 1 < n) {
          append(c);
          append(text[i + 1]);
          if (text[i + 1] === '\n') line++;
          i += 2;
          continue;
        }
        if (c === '\n') line++;
        append(c);
        i++;
        if (c === quote) break;
      }
      continue;
    }

    if (ch === '(') {
      parenDepth++;
      append(ch);
      i++;
      continue;
    }

    if (ch === ')') {
      if (parenDepth > 0) parenDepth--;
      append(ch);
      i++;
      continue;
    }

    if (ch === '{' && parenDepth === 0) {
      const prelude = collapseWs(buf);
      stack.push({ prelude: prelude || '(anonymous)', line: bufLine, isAtRule: prelude.startsWith('@') });
      buf = '';
      bufHasContent = false;
      i++;
      continue;
    }

    if (ch === '}' && parenDepth === 0) {
      flushDeclaration();
      if (stack.length > 0) stack.pop();
      i++;
      continue;
    }

    if (ch === ';' && parenDepth === 0) {
      flushDeclaration();
      i++;
      continue;
    }

    if (ch === '\n') {
      append(ch);
      line++;
      i++;
      continue;
    }

    append(ch);
    i++;
  }

  flushDeclaration();
  return declarations;
}

function compareByLocation(a, b) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  if (a.line !== b.line) return a.line - b.line;
  const ac = a.column ?? 0;
  const bc = b.column ?? 0;
  if (ac !== bc) return ac - bc;
  const ak = a.name ?? a.color ?? '';
  const bk = b.name ?? b.color ?? '';
  if (ak !== bk) return ak < bk ? -1 : 1;
  return 0;
}

function groupRepeated(customPropertyDeclarations) {
  const byName = new Map();
  for (const decl of customPropertyDeclarations) {
    if (!byName.has(decl.name)) byName.set(decl.name, []);
    byName.get(decl.name).push(decl);
  }
  const result = [];
  for (const [name, occurrences] of byName) {
    if (occurrences.length < 2) continue;
    const sorted = occurrences.slice().sort(compareByLocation);
    const contextMap = new Map();
    for (const decl of sorted) {
      if (!contextMap.has(decl.context)) contextMap.set(decl.context, []);
      contextMap.get(decl.context).push({ file: decl.file, line: decl.line, value: decl.value });
    }
    const contexts = [...contextMap.entries()].map(([label, list]) => ({
      label,
      count: list.length,
      occurrences: list,
    }));
    const hasMultipleContexts = contexts.length > 1;
    const hasSameContextDuplicate = contexts.some((c) => c.count > 1);
    const classification =
      hasMultipleContexts && hasSameContextDuplicate
        ? 'mixed'
        : hasMultipleContexts
          ? 'override-candidates'
          : 'same-context-duplicate';
    result.push({
      name,
      classification,
      occurrences: sorted.map((d) => ({ file: d.file, line: d.line, context: d.context, value: d.value })),
      contexts,
    });
  }
  result.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return result;
}

/** Builds the findings from parsed declarations. Pure and deterministic. */
export function analyzeDeclarations(declarations) {
  const customPropertyDeclarations = [];
  const references = [];
  const literalColors = [];

  for (const decl of declarations) {
    if (decl.property.startsWith('--')) {
      customPropertyDeclarations.push({
        name: decl.property,
        value: decl.value,
        file: decl.file,
        line: decl.line,
        context: decl.context,
      });
    }

    const masked = maskStrings(decl.value);
    const colorScan = maskUrlFunctions(masked);
    const refs = findVarReferences(decl.value);

    for (const ref of refs) {
      references.push({
        name: ref.name,
        valid: ref.valid,
        hasFallback: ref.hasFallback,
        fallback: ref.fallback,
        file: decl.file,
        line: decl.valueLine + countNewlines(decl.value, 0, ref.index),
        column: ref.index,
        property: decl.property,
        context: decl.context,
        value: decl.value,
      });
    }

    for (const color of findColorLiterals(colorScan)) {
      const inVarFallback = refs.some(
        (ref) => ref.fallbackStart >= 0 && color.index >= ref.fallbackStart && color.index < ref.fallbackEnd,
      );
      literalColors.push({
        color: color.text,
        kind: color.kind,
        inVarFallback,
        file: decl.file,
        line: decl.valueLine + countNewlines(decl.value, 0, color.index),
        column: color.index,
        property: decl.property,
        context: decl.context,
        value: decl.value,
      });
    }
  }

  const declaredNames = new Set(customPropertyDeclarations.map((d) => d.name));
  for (const ref of references) {
    ref.declaredInScan = ref.valid ? declaredNames.has(ref.name) : null;
  }

  customPropertyDeclarations.sort(compareByLocation);
  references.sort(compareByLocation);
  literalColors.sort(compareByLocation);

  const undefinedReferences = references.filter((ref) => ref.valid && ref.declaredInScan === false);
  const repeatedDeclarations = groupRepeated(customPropertyDeclarations);

  return { customPropertyDeclarations, references, undefinedReferences, repeatedDeclarations, literalColors };
}

/** Audits in-memory sources. Deterministic. Does not read files. */
export function auditSources({ sources, inputDir = '(memory)' }) {
  const files = sources.map((s) => s.file).slice().sort();
  const declarations = [];
  for (const source of sources) {
    for (const decl of parseCss(source.text, source.file)) declarations.push(decl);
  }
  const analysis = analyzeDeclarations(declarations);
  return {
    tool: 'audit-css-tokens',
    schemaVersion: 1,
    inputDir,
    files,
    counts: {
      files: files.length,
      declarations: declarations.length,
      customPropertyDeclarations: analysis.customPropertyDeclarations.length,
      references: analysis.references.length,
      referencesWithFallback: analysis.references.filter((r) => r.hasFallback).length,
      undefinedReferences: analysis.undefinedReferences.length,
      repeatedCustomProperties: analysis.repeatedDeclarations.length,
      literalColors: analysis.literalColors.length,
    },
    customPropertyDeclarations: analysis.customPropertyDeclarations,
    references: analysis.references,
    undefinedReferences: analysis.undefinedReferences,
    repeatedDeclarations: analysis.repeatedDeclarations,
    literalColors: analysis.literalColors,
    limitations: LIMITATIONS.slice(),
  };
}

export function isPathWithin(root, target) {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

function toPosix(p) {
  return p.split(path.sep).join('/');
}

/**
 * Collects .css files under root. Skips node_modules, .git and escaping
 * symlinks. A directory symlink can point to an ancestor inside the root; the
 * visited set of real directories stops that cycle. Results are the unique real
 * file paths, so two links to one file are reported once.
 */
export function collectCssFiles(rootAbs) {
  let rootReal;
  try {
    rootReal = fs.realpathSync(rootAbs);
  } catch {
    return [];
  }
  const out = new Set();
  const visitedDirs = new Set();
  const walk = (dir) => {
    let realDir;
    try {
      realDir = fs.realpathSync(dir);
    } catch {
      return;
    }
    if (visitedDirs.has(realDir)) return;
    visitedDirs.add(realDir);
    let entries;
    try {
      entries = fs.readdirSync(realDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const abs = path.join(realDir, entry.name);
      let real;
      try {
        real = fs.realpathSync(abs);
      } catch {
        continue;
      }
      if (!isPathWithin(rootReal, real)) continue;
      let stat;
      try {
        stat = fs.statSync(real);
      } catch {
        continue;
      }
      if (stat.isDirectory()) walk(real);
      else if (stat.isFile() && entry.name.toLowerCase().endsWith('.css')) out.add(real);
    }
  };
  walk(rootReal);
  return [...out].sort();
}

/** Reads a directory and returns the audit report. Throws on input errors. */
export function auditDirectory(dirInput, { cwd = process.cwd(), defaultRoot } = {}) {
  const base = dirInput ?? defaultRoot;
  if (!base) throw new Error('no input directory');
  const rootAbs = path.resolve(cwd, base);
  let rootReal;
  try {
    rootReal = fs.realpathSync(rootAbs);
  } catch {
    throw new Error(`input directory not found: ${rootAbs}`);
  }
  let stat;
  try {
    stat = fs.statSync(rootReal);
  } catch {
    throw new Error(`cannot read input directory: ${rootAbs}`);
  }
  if (!stat.isDirectory()) throw new Error(`input path is not a directory: ${rootAbs}`);
  const files = collectCssFiles(rootReal);
  const sources = files.map((abs) => ({
    file: toPosix(path.relative(rootReal, abs)),
    text: fs.readFileSync(abs, 'utf8'),
  }));
  return auditSources({ sources, inputDir: toPosix(path.relative(cwd, rootReal) || '.') });
}

function appendList(lines, title, items, format, limit = 20) {
  if (items.length === 0) return;
  lines.push('');
  lines.push(`${title}: ${items.length}`);
  const shown = items.slice(0, limit);
  for (const item of shown) lines.push(`  - ${format(item)}`);
  if (items.length > shown.length) lines.push(`  ... and ${items.length - shown.length} more (use --json)`);
}

/** Renders a concise plain-text summary of the report. */
export function renderSummary(report) {
  const lines = [];
  lines.push('CSS token audit (report only, no fixes)');
  lines.push(`input: ${report.inputDir}`);
  lines.push(`files: ${report.counts.files}`);
  lines.push('');
  lines.push(`custom-property declarations: ${report.counts.customPropertyDeclarations}`);
  lines.push(`var() references: ${report.counts.references} (${report.counts.referencesWithFallback} with fallback)`);
  lines.push(`possible undefined references: ${report.counts.undefinedReferences}`);
  lines.push(`repeated custom-property names: ${report.counts.repeatedCustomProperties}`);
  lines.push(`literal colors: ${report.counts.literalColors}`);

  appendList(
    lines,
    'possible undefined references',
    report.undefinedReferences,
    (r) => `${r.name}  ${r.file}:${r.line}${r.hasFallback ? ' (has fallback)' : ''}`,
  );
  appendList(
    lines,
    'repeated declarations',
    report.repeatedDeclarations,
    (r) => `${r.name}  ${r.classification}  (${r.contexts.length} context${r.contexts.length === 1 ? '' : 's'})`,
  );
  appendList(
    lines,
    'literal colors',
    report.literalColors,
    (c) => `${c.color}  ${c.file}:${c.line}  ${c.property}${c.inVarFallback ? ' (var fallback)' : ''}`,
  );

  lines.push('');
  lines.push('This is a static text scan. It does not prove the browser cascade, contrast or accessibility.');
  lines.push('Run with --json for the full report. Run with --help for scope and limits.');
  return lines.join('\n');
}

function parseArgs(argv) {
  const options = { dir: null, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--dir') {
      const value = argv[i + 1];
      if (!value) throw new UsageError('--dir needs a path');
      options.dir = value;
      i++;
    } else if (arg.startsWith('--dir=')) {
      const value = arg.slice('--dir='.length);
      if (!value) throw new UsageError('--dir needs a path');
      options.dir = value;
    } else {
      throw new UsageError(`unknown argument: ${arg}`);
    }
  }
  return options;
}

function isMainModule() {
  const arg = process.argv[1];
  if (!arg) return false;
  try {
    return fs.realpathSync(path.resolve(arg)) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`error: ${error.message}\nRun with --help for usage.\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(`${HELP}\n`);
    return;
  }
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const defaultRoot = path.resolve(scriptDir, '..');
  try {
    const report = auditDirectory(options.dir ?? defaultRoot);
    if (options.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    else process.stdout.write(`${renderSummary(report)}\n`);
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  }
}

if (isMainModule()) main();
