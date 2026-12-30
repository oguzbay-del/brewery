import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

function usage() {
  return [
    'Usage: node scripts/audit-css-tokens.mjs [--dir <CSS directory>] [--json] [--strict]',
    'Static audit. With --strict it fails when a literal colour sits outside tokens.css.',
    'It does not prove browser cascade, contrast or accessibility.',
  ].join('\n');
}

function parseArgs(argv) {
  let dir = 'src/styles';
  let json = false;
  let strict = false;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--dir') {
      dir = argv[index + 1] ?? '';
      index += 1;
    } else if (argv[index] === '--json') {
      json = true;
    } else if (argv[index] === '--strict') {
      strict = true;
    } else if (argv[index] === '--help' || argv[index] === '-h') {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${argv[index]}`);
    }
  }
  if (!dir) throw new Error('Missing --dir value');
  return { dir, json, strict };
}

function walkCss(root) {
  const resolved = path.resolve(root);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`CSS directory not found: ${resolved}`);
  }
  const files = [];
  for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
    const full = path.join(resolved, entry.name);
    if (entry.isDirectory()) files.push(...walkCss(full));
    if (entry.isFile() && entry.name.endsWith('.css')) files.push(full);
  }
  return files.sort();
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (comment) => {
    const newlineCount = (comment.match(/\n/g) ?? []).length;
    return '\n'.repeat(newlineCount);
  });
}

function lineAt(source, offset) {
  return source.slice(0, offset).split('\n').length;
}

export function auditCssDirectory(root) {
  const declarations = [];
  const references = [];
  const literals = [];
  const repeated = new Map();
  const known = new Set();

  for (const file of walkCss(root)) {
    const raw = fs.readFileSync(file, 'utf8');
    const source = stripComments(raw);
    const relative = path.relative(path.resolve(root), file).split(path.sep).join('/');
    const declarationPattern = /(--[\w-]+)\s*:\s*([^;{}]+)\s*;/g;
    let match;
    while ((match = declarationPattern.exec(source)) !== null) {
      const property = match[1];
      const value = match[2].trim();
      const offset = match.index;
      const before = source.slice(0, offset);
      const open = before.lastIndexOf('{');
      const close = before.lastIndexOf('}');
      const contextOffset = Math.max(open, close);
      let context = contextOffset >= 0 ? before.slice(before.lastIndexOf('\n', contextOffset) + 1, contextOffset).trim() : '(top level)';
      if (!context) context = '(top level)';
      known.add(property);
      declarations.push({ file: relative, line: lineAt(source, offset), property, value, context });
      const key = `${property}\0${context}`;
      repeated.set(key, (repeated.get(key) ?? 0) + 1);
    }
    const referencePattern = /var\(\s*(--[\w-]+)/g;
    let ref;
    while ((ref = referencePattern.exec(source)) !== null) {
      references.push({
        file: relative,
        line: lineAt(source, ref.index),
        property: ref[1],
        fallback: null,
      });
    }
    const literalPattern = /(#[\da-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\))/gi;
    let literal;
    while ((literal = literalPattern.exec(source)) !== null) {
      literals.push({
        file: relative,
        line: lineAt(source, literal.index),
        value: literal[1],
        context: '(source)',
      });
    }
  }

  const undefinedReferences = references.filter((item) => !known.has(item.property));
  const repeatedDeclarations = [...repeated.entries()]
    .filter(([, count]) => count > 1)
    .map(([key, count]) => {
      const [property, context] = key.split('\0');
      return { property, context, count };
    });

  return {
    declarations,
    references,
    undefinedReferences,
    repeatedDeclarations,
    literals,
    limitations: [
      'Report-only static audit.',
      'It does not prove the effective browser cascade, contrast or accessibility.',
    ],
  };
}

export function renderSummary(report) {
  return [
    `custom properties: ${report.declarations.length}`,
    `var references: ${report.references.length}`,
    `undefined references: ${report.undefinedReferences.length}`,
    `repeated declarations: ${report.repeatedDeclarations.length}`,
    `literal colors: ${report.literals.length}`,
  ].join('\n');
}

/** File names that may hold literal colour values. */
const TOKEN_FILE_NAMES = new Set(['tokens.css']);

/** Literal colours that sit outside the token file. */
export function literalViolations(report, tokenFiles = TOKEN_FILE_NAMES) {
  return report.literals.filter((item) => !tokenFiles.has(path.basename(item.file)));
}

export function renderStrictSummary(report) {
  return [
    renderSummary(report),
    `literal colors outside the token file: ${literalViolations(report).length}`,
  ].join('\n');
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    console.log(usage());
    return;
  }
  const marketingRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const requested = options.dir;
  const root = path.isAbsolute(requested)
    ? requested
    : path.resolve(marketingRoot, requested);
  const report = auditCssDirectory(root);
  const violations = options.strict ? literalViolations(report) : [];
  if (options.json) {
    console.log(JSON.stringify({ ...report, literalViolations: violations }, null, 2));
  } else {
    console.log(options.strict ? renderStrictSummary(report) : renderSummary(report));
    for (const item of violations) {
      console.log(`  ${item.file}:${item.line}  ${item.value}`);
    }
  }
  if (options.strict && violations.length > 0) {
    console.error(`Literal colours outside tokens.css: ${violations.length}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
