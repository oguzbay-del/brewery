import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

function usage() {
  return [
    'Usage: node scripts/audit-brand-consistency.mjs [--root <repository root>] [--json]',
    'Read-only evidence collection. It does not infer platform, feature availability or asset correctness.',
  ].join('\n');
}

function parseArgs(argv) {
  let root = null;
  let json = false;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--root') {
      root = argv[index + 1] ?? '';
      index += 1;
    } else if (argv[index] === '--json') {
      json = true;
    } else if (argv[index] === '--help' || argv[index] === '-h') {
      return { help: true };
    } else {
      throw new Error(`Unknown argument: ${argv[index]}`);
    }
  }
  return { root, json };
}

function sha256(file) {
  if (!fs.existsSync(file)) return null;
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function evidence(root, relative) {
  const resolved = path.resolve(root, relative);
  const base = path.resolve(root);
  if (!resolved.startsWith(`${base}${path.sep}`) && resolved !== base) {
    return { path: relative, status: 'missing', reason: 'path escapes repository root' };
  }
  if (!fs.existsSync(resolved)) return { path: relative, status: 'missing' };
  if (fs.statSync(resolved).isDirectory()) {
    const files = fs.readdirSync(resolved)
      .filter((name) => fs.statSync(path.join(resolved, name)).isFile())
      .sort()
      .map((name) => ({
        path: `${relative}/${name}`,
        sha256: sha256(path.join(resolved, name)),
      }));
    return { path: relative, status: 'present', files };
  }
  return { path: relative, status: 'present', sha256: sha256(resolved) };
}

function findText(root, relative, patterns) {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) return [];
  const source = fs.readFileSync(full, 'utf8');
  const lines = source.split('\n');
  const findings = [];
  for (const pattern of patterns) {
    for (let index = 0; index < lines.length; index += 1) {
      if (pattern.test(lines[index])) findings.push({ path: relative, line: index + 1, text: lines[index].trim() });
    }
  }
  return findings;
}

export function auditBrand(root) {
  const marketingName = findText(root, 'marketing-site/src/pages/index.astro', [/GRISTORA/, /og:site_name/]);
  const marketingIcon = evidence(root, 'marketing-site/public/favicon.svg');
  const marketingSymbol = evidence(root, 'marketing-site/public/brand/gristora-symbol.svg');
  const marketingLogo = evidence(root, 'marketing-site/public/brand/gristora-logo.svg');
  const webName = findText(root, 'web/src/shell/AppShell.tsx', [/GRISTORA/]);
  const webSymbol = findText(root, 'web/src/shell/BrandSymbol.tsx', [/BrandSymbol|symbol|logo|GRISTORA/]);
  const webAsset = evidence(root, 'web/src/shell/BrandSymbol.tsx');
  const iosName = findText(root, 'ios/project.yml', [/CFBundleDisplayName:\s*GRISTORA/]);
  const iosAssetDir = evidence(root, 'ios/Demleme/Assets.xcassets/AppIcon.appiconset');
  const findings = [];
  if (!marketingName.length) findings.push({ surface: 'marketing', issue: 'visible/name evidence missing' });
  if (!webName.length && !webSymbol.length) findings.push({ surface: 'web', issue: 'name or symbol evidence missing' });
  if (!iosName.length) findings.push({ surface: 'ios', issue: 'display-name evidence missing' });
  return {
    marketing: {
      nameEvidence: marketingName,
      favicon: marketingIcon,
      symbol: marketingSymbol,
      logo: marketingLogo,
    },
    web: {
      nameEvidence: webName,
      symbolEvidence: webSymbol,
      source: webAsset,
    },
    ios: {
      nameEvidence: iosName,
      appIconAssets: iosAssetDir,
    },
    findings,
    limitations: [
      'Read-only evidence collection.',
      'Different file bytes do not prove an incorrect or mismatched logo.',
      'No claim is made about platforms, feature availability or visual approval.',
    ],
  };
}

export function renderSummary(report) {
  return [
    `marketing evidence: ${report.marketing.nameEvidence.length}`,
    `web evidence: ${report.web.nameEvidence.length + report.web.symbolEvidence.length}`,
    `ios evidence: ${report.ios.nameEvidence.length}`,
    `findings: ${report.findings.length}`,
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
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repository = options.root
    ? path.resolve(options.root)
    : path.resolve(scriptDir, '..', '..');
  const report = auditBrand(repository);
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else console.log(renderSummary(report));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
