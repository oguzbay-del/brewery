#!/usr/bin/env node
/**
 * Marketing build payload inventory and optional budget check.
 *
 * The script reads one local build directory. It inventories HTML, CSS and JS
 * files with raw bytes and gzip bytes. Images, fonts, source maps and other
 * files are counted but excluded from the payload totals.
 *
 * The gzip size uses one fixed compression level. The same input gives the
 * same gzip size on the same machine.
 *
 * The script does no writes and no network requests.
 *
 * Usage:
 *   node marketing-site/scripts/check-build-payload.mjs <build-dir> [options]
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const PAYLOAD_TYPES = Object.freeze(['html', 'css', 'js']);

const DEFAULT_TOP = 10;
const GZIP_OPTIONS = Object.freeze({ level: zlib.constants.Z_BEST_COMPRESSION });

const TYPE_BY_EXTENSION = new Map([
  ['.html', 'html'],
  ['.htm', 'html'],
  ['.css', 'css'],
  ['.js', 'js'],
  ['.mjs', 'js'],
  ['.cjs', 'js'],
]);

const IMAGE_EXTENSIONS = [
  '.avif',
  '.bmp',
  '.gif',
  '.ico',
  '.jpeg',
  '.jpg',
  '.png',
  '.svg',
  '.tif',
  '.tiff',
  '.webp',
];

const FONT_EXTENSIONS = ['.eot', '.otf', '.ttf', '.woff', '.woff2'];

const EXCLUDED_KIND_BY_EXTENSION = new Map([
  ['.map', 'sourceMaps'],
  ...IMAGE_EXTENSIONS.map((extension) => [extension, 'images']),
  ...FONT_EXTENSIONS.map((extension) => [extension, 'fonts']),
]);

const USAGE = `Usage: node marketing-site/scripts/check-build-payload.mjs <build-dir> [options]

Example:
  node marketing-site/scripts/check-build-payload.mjs marketing-site/dist

Options:
  --json                   Print the inventory as JSON.
  --top=<n>                Number of largest files to list. Default: ${DEFAULT_TOP}.
  --budget-js=<bytes>      Fail when total JS raw bytes exceed this limit.
  --budget-css=<bytes>     Fail when total CSS raw bytes exceed this limit.
  --budget-total=<bytes>   Fail when total HTML+CSS+JS raw bytes exceed this limit.
  -h, --help               Print this help.

Scope: HTML, CSS and JS files under the build directory.
Excluded from totals: images, fonts, source maps and other files.
The walk does not follow a symlink that points outside the build directory.
Budgets compare raw (uncompressed) bytes. Gzip bytes are reported for information.
Exit codes: 0 = report only or all budgets pass, 1 = a budget failed, 2 = usage error.`;

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
  }
}

function compareStrings(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function toPosix(value) {
  return value.split(path.sep).join('/');
}

function isInside(root, target) {
  const relative = path.relative(root, target);
  if (relative === '') return true;
  if (path.isAbsolute(relative)) return false;
  return relative !== '..' && !relative.startsWith(`..${path.sep}`);
}

function formatBytes(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function gzipBytes(buffer) {
  return zlib.gzipSync(buffer, GZIP_OPTIONS).length;
}

function normalizeTop(value) {
  if (value === undefined || value === null) return DEFAULT_TOP;
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new UsageError(`Invalid value for --top: "${value}". Use a positive integer.`);
  }
  return value;
}

/**
 * Read one build directory and return the payload inventory.
 *
 * @param {string} buildDirectory Local build directory. The caller selects it.
 * @param {{ top?: number }} [options] Inventory options.
 * @returns {object} Inventory with files, totals, largest files, excluded counts and skipped entries.
 */
export function inventory(buildDirectory, options = {}) {
  const top = normalizeTop(options.top);
  const absoluteRoot = path.resolve(buildDirectory);

  let rootStats;
  try {
    rootStats = fs.statSync(absoluteRoot);
  } catch (error) {
    throw new Error(`cannot read build directory "${buildDirectory}": ${error.message}`);
  }
  if (!rootStats.isDirectory()) {
    throw new Error(`build path is not a directory: "${buildDirectory}"`);
  }
  const rootReal = fs.realpathSync(absoluteRoot);

  const files = [];
  const skipped = [];
  const excluded = { images: 0, fonts: 0, sourceMaps: 0, other: 0 };

  const relativeOf = (absolutePath) => toPosix(path.relative(absoluteRoot, absolutePath));

  const considerFile = (absolutePath, name) => {
    const extension = path.extname(name).toLowerCase();
    const excludedKind = EXCLUDED_KIND_BY_EXTENSION.get(extension);
    if (excludedKind !== undefined) {
      excluded[excludedKind] += 1;
      return;
    }
    const type = TYPE_BY_EXTENSION.get(extension);
    if (type === undefined) {
      excluded.other += 1;
      return;
    }
    let buffer;
    try {
      buffer = fs.readFileSync(absolutePath);
    } catch {
      skipped.push({ path: relativeOf(absolutePath), reason: 'unreadable-file' });
      return;
    }
    files.push({
      path: relativeOf(absolutePath),
      type,
      raw: buffer.length,
      gzip: gzipBytes(buffer),
    });
  };

  const walk = (logicalDirectory) => {
    let entries;
    try {
      entries = fs.readdirSync(logicalDirectory, { withFileTypes: true });
    } catch {
      skipped.push({ path: relativeOf(logicalDirectory), reason: 'unreadable-directory' });
      return;
    }
    entries.sort((left, right) => compareStrings(left.name, right.name));

    for (const entry of entries) {
      const absolutePath = path.join(logicalDirectory, entry.name);

      if (entry.isDirectory()) {
        walk(absolutePath);
        continue;
      }
      if (entry.isFile()) {
        considerFile(absolutePath, entry.name);
        continue;
      }
      if (entry.isSymbolicLink()) {
        const relativePath = relativeOf(absolutePath);
        let realTarget;
        try {
          realTarget = fs.realpathSync(absolutePath);
        } catch {
          skipped.push({ path: relativePath, reason: 'broken-symlink' });
          continue;
        }
        if (!isInside(rootReal, realTarget)) {
          skipped.push({ path: relativePath, reason: 'outside-symlink' });
          continue;
        }
        let targetStats;
        try {
          targetStats = fs.statSync(realTarget);
        } catch {
          skipped.push({ path: relativePath, reason: 'unreadable-file' });
          continue;
        }
        if (targetStats.isDirectory()) {
          skipped.push({ path: relativePath, reason: 'symlink-directory' });
          continue;
        }
        if (!targetStats.isFile()) {
          skipped.push({ path: relativePath, reason: 'unsupported-entry' });
          continue;
        }
        considerFile(absolutePath, entry.name);
        continue;
      }

      skipped.push({ path: relativeOf(absolutePath), reason: 'unsupported-entry' });
    }
  };

  walk(absoluteRoot);

  files.sort((left, right) => compareStrings(left.path, right.path));
  skipped.sort(
    (left, right) =>
      compareStrings(left.path, right.path) || compareStrings(left.reason, right.reason),
  );

  const totals = {};
  for (const type of PAYLOAD_TYPES) {
    const items = files.filter((file) => file.type === type);
    totals[type] = {
      files: items.length,
      raw: items.reduce((sum, file) => sum + file.raw, 0),
      gzip: items.reduce((sum, file) => sum + file.gzip, 0),
    };
  }
  totals.payload = {
    files: files.length,
    raw: PAYLOAD_TYPES.reduce((sum, type) => sum + totals[type].raw, 0),
    gzip: PAYLOAD_TYPES.reduce((sum, type) => sum + totals[type].gzip, 0),
  };

  const largest = files
    .map((file) => ({ path: file.path, type: file.type, raw: file.raw, gzip: file.gzip }))
    .sort((left, right) => right.raw - left.raw || compareStrings(left.path, right.path))
    .slice(0, top);

  return { buildDir: buildDirectory, files, totals, largest, excluded, skipped };
}

function readOptionValue(argv, index, name) {
  const argument = argv[index];
  const separator = argument.indexOf('=');
  if (separator !== -1) {
    const value = argument.slice(separator + 1);
    if (value === '') throw new UsageError(`Missing value for ${name}.`);
    return { value, nextIndex: index };
  }
  if (index + 1 >= argv.length) throw new UsageError(`Missing value for ${name}.`);
  return { value: argv[index + 1], nextIndex: index + 1 };
}

function parseCount(value, name) {
  if (!/^\d+$/.test(value)) {
    throw new UsageError(`Invalid value for ${name}: "${value}". Use a positive integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new UsageError(`Invalid value for ${name}: "${value}". Use a positive integer.`);
  }
  return parsed;
}

function parseBudget(value, name) {
  if (!/^\d+$/.test(value)) {
    throw new UsageError(`Invalid value for ${name}: "${value}". Use a whole number of bytes.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new UsageError(`Invalid value for ${name}: "${value}". Use a whole number of bytes.`);
  }
  return parsed;
}

/**
 * Parse the command line arguments.
 *
 * @param {string[]} argv Arguments without the node path and the script path.
 * @returns {object} Parsed options.
 */
export function parseArgs(argv) {
  const options = {
    buildDir: null,
    json: false,
    help: false,
    top: DEFAULT_TOP,
    budgets: { js: null, css: null, total: null },
  };
  const positional = [];

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === '--help' || argument === '-h') {
      options.help = true;
      continue;
    }
    if (argument === '--json') {
      options.json = true;
      continue;
    }
    if (argument === '--top' || argument.startsWith('--top=')) {
      const { value, nextIndex } = readOptionValue(argv, index, '--top');
      index = nextIndex;
      options.top = parseCount(value, '--top');
      continue;
    }
    if (argument === '--budget-js' || argument.startsWith('--budget-js=')) {
      const { value, nextIndex } = readOptionValue(argv, index, '--budget-js');
      index = nextIndex;
      options.budgets.js = parseBudget(value, '--budget-js');
      continue;
    }
    if (argument === '--budget-css' || argument.startsWith('--budget-css=')) {
      const { value, nextIndex } = readOptionValue(argv, index, '--budget-css');
      index = nextIndex;
      options.budgets.css = parseBudget(value, '--budget-css');
      continue;
    }
    if (argument === '--budget-total' || argument.startsWith('--budget-total=')) {
      const { value, nextIndex } = readOptionValue(argv, index, '--budget-total');
      index = nextIndex;
      options.budgets.total = parseBudget(value, '--budget-total');
      continue;
    }
    if (argument.startsWith('-') && argument !== '-') {
      throw new UsageError(`Unknown option: ${argument}.`);
    }

    positional.push(argument);
  }

  if (options.help) return options;
  if (positional.length === 0) throw new UsageError('Missing build directory.');
  if (positional.length > 1) {
    throw new UsageError(`Expected one build directory, got ${positional.length}.`);
  }

  options.buildDir = positional[0];
  return options;
}

/**
 * Compare one inventory with the explicit budgets.
 *
 * @param {object} result Inventory from `inventory`.
 * @param {{ js?: number|null, css?: number|null, total?: number|null }} budgets Explicit limits.
 * @returns {{ checks: Array<object>, exceeded: boolean }} Budget checks and the final state.
 */
export function evaluateBudgets(result, budgets = {}) {
  const targets = [
    ['js', result.totals.js.raw],
    ['css', result.totals.css.raw],
    ['total', result.totals.payload.raw],
  ];
  const checks = [];
  for (const [name, actual] of targets) {
    const limit = budgets[name];
    if (limit === undefined || limit === null) continue;
    checks.push({ name, limit, actual, passed: actual <= limit });
  }
  return { checks, exceeded: checks.some((check) => !check.passed) };
}

function formatTotalsRow(label, totals) {
  const fileText = `${totals.files} ${totals.files === 1 ? 'file' : 'files'}`;
  return [
    label.padEnd(6),
    fileText.padEnd(10),
    `${formatBytes(totals.raw)} B raw`.padStart(16),
    `${formatBytes(totals.gzip)} B gzip`.padStart(18),
  ].join('');
}

/**
 * Build the text report.
 *
 * @param {object} result Inventory from `inventory`.
 * @param {Array<object>} [checks] Budget checks from `evaluateBudgets`.
 * @returns {string} Report text.
 */
export function formatReport(result, checks = []) {
  const lines = [];
  lines.push(`Build payload inventory: ${result.buildDir}`);
  lines.push(
    'Scope: HTML, CSS and JS only. Images, fonts, source maps and other files are excluded from totals.',
  );
  lines.push('');

  for (const type of PAYLOAD_TYPES) lines.push(formatTotalsRow(type, result.totals[type]));
  lines.push(formatTotalsRow('total', result.totals.payload));
  lines.push('');

  if (result.largest.length === 0) {
    lines.push('Largest payload files: none.');
  } else {
    lines.push(`Largest payload files by raw bytes (top ${result.largest.length}):`);
    result.largest.forEach((file, index) => {
      lines.push(
        `  ${index + 1}. ${file.path} (${file.type}): ${formatBytes(file.raw)} B raw, ${formatBytes(file.gzip)} B gzip`,
      );
    });
  }
  lines.push('');

  lines.push(
    `Excluded from totals: ${result.excluded.images} images, ${result.excluded.fonts} fonts, ${result.excluded.sourceMaps} source maps, ${result.excluded.other} other files.`,
  );

  if (result.skipped.length === 0) {
    lines.push('Skipped entries: none.');
  } else {
    lines.push(`Skipped entries (${result.skipped.length}):`);
    for (const entry of result.skipped) lines.push(`  ${entry.path} (${entry.reason})`);
  }
  lines.push('');

  if (checks.length === 0) {
    lines.push('Budgets: report only, no limits supplied.');
  } else {
    lines.push('Budgets (raw bytes):');
    for (const check of checks) {
      const relation = check.passed ? '<=' : '>';
      const state = check.passed ? 'pass' : 'fail';
      lines.push(
        `  ${check.name}: ${formatBytes(check.actual)} B ${relation} ${formatBytes(check.limit)} B limit (${state})`,
      );
    }
  }
  lines.push('');
  lines.push(checks.some((check) => !check.passed) ? 'Result: budget exceeded.' : 'Result: pass.');

  return lines.join('\n');
}

function defaultIo() {
  return { stdout: process.stdout, stderr: process.stderr };
}

/**
 * Run the command.
 *
 * @param {string[]} argv Arguments without the node path and the script path.
 * @param {{ stdout: { write: Function }, stderr: { write: Function } }} [io] Output streams.
 * @returns {number} Exit code.
 */
export function main(argv, io = defaultIo()) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    io.stderr.write(`${error.message}\n\n${USAGE}\n`);
    return 2;
  }

  if (options.help) {
    io.stdout.write(`${USAGE}\n`);
    return 0;
  }

  let result;
  try {
    result = inventory(options.buildDir, { top: options.top });
  } catch (error) {
    io.stderr.write(`${error.message}\n`);
    return 2;
  }

  const { checks, exceeded } = evaluateBudgets(result, options.budgets);

  if (options.json) {
    io.stdout.write(`${JSON.stringify({ ...result, budgets: checks }, null, 2)}\n`);
  } else {
    io.stdout.write(`${formatReport(result, checks)}\n`);
  }

  return exceeded ? 1 : 0;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
const modulePath = path.resolve(fileURLToPath(import.meta.url));

if (invokedPath !== '' && invokedPath === modulePath) {
  process.exitCode = main(process.argv.slice(2));
}
