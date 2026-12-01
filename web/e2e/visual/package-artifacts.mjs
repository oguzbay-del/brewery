import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const visualRoot = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(visualRoot, '../..');

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = process.argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Missing value for --${name}`);
  return value;
}

const browser = argument('browser', '');
const webkitStatus = argument('webkit-status', '');
if (!['chromium', 'webkit'].includes(browser)) {
  throw new Error('--browser must be chromium or webkit');
}
if (!['passed', 'unavailable', 'not-run'].includes(webkitStatus)) {
  throw new Error('--webkit-status must be passed, unavailable or not-run');
}

const input = path.resolve(webRoot, argument('input', 'test-results'));
const output = path.resolve(
  webRoot,
  argument('output', path.join('test-results', `uiq10c-portable-${browser}`)),
);

async function filesBelow(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entryPath === output || entryPath.startsWith(`${output}${path.sep}`)) continue;
    if (entry.isDirectory()) files.push(...(await filesBelow(entryPath)));
    else files.push(entryPath);
  }
  return files;
}

function increment(counts, key, amount = 1) {
  counts[key] = (counts[key] ?? 0) + amount;
}

function uniqueOutputPath(directory, source, seen) {
  const basename = path.basename(source);
  let candidate = path.join(directory, basename);
  let suffix = 2;
  while (seen.has(candidate)) {
    const parsed = path.parse(basename);
    candidate = path.join(directory, `${parsed.name}-${suffix}${parsed.ext}`);
    suffix += 1;
  }
  seen.add(candidate);
  return candidate;
}

await mkdir(path.join(output, 'reports'), { recursive: true });
await mkdir(path.join(output, 'screenshots'), { recursive: true });

const reports = [];
const stateReports = [];
const coverageReports = [];
const screenshots = [];
const copiedReports = new Set();
const copiedScreenshots = new Set();

for (const file of await filesBelow(input)) {
  if (file.includes(`${path.sep}attachments${path.sep}`)) continue;
  if (file.endsWith('.png')) {
    const destination = uniqueOutputPath(path.join(output, 'screenshots'), file, copiedScreenshots);
    await copyFile(file, destination);
    screenshots.push(path.relative(output, destination).split(path.sep).join('/'));
    continue;
  }
  if (!file.endsWith('.json') || path.basename(file) === '.last-run.json') continue;

  const value = JSON.parse(await readFile(file, 'utf8'));
  const kind =
    value?.cell && value?.list && value?.summary
      ? 'route'
      : value?.screenKey && value?.scenario
        ? 'state'
        : Array.isArray(value?.screens)
          ? 'coverage'
          : 'other';
  if (kind === 'other') continue;

  const destination = uniqueOutputPath(path.join(output, 'reports'), file, copiedReports);
  await copyFile(file, destination);
  const copied = path.relative(output, destination).split(path.sep).join('/');
  if (kind === 'route') reports.push({ file: copied, value });
  if (kind === 'state') stateReports.push({ file: copied, value });
  if (kind === 'coverage') coverageReports.push({ file: copied, value });
}

const geometryByCategory = {};
const axeByRule = {};
let geometryFindings = 0;
let axeViolations = 0;
let axeNodes = 0;
let unmatchedRequests = 0;

function inspectAxe(items) {
  for (const violation of items ?? []) {
    axeViolations += 1;
    axeNodes += violation.nodeCount ?? violation.nodes?.length ?? 0;
    increment(axeByRule, violation.id, violation.nodeCount ?? violation.nodes?.length ?? 0);
  }
}

for (const { value } of reports) {
  for (const screen of [value.list, value.summary]) {
    for (const finding of screen.geometry?.findings ?? []) {
      geometryFindings += 1;
      increment(geometryByCategory, finding.category);
    }
    inspectAxe(screen.axe);
  }
  unmatchedRequests += value.mockState?.unmatchedRequests?.length ?? 0;
}
for (const { value } of stateReports) {
  for (const finding of value.geometry?.findings ?? []) {
    geometryFindings += 1;
    increment(geometryByCategory, finding.category);
  }
  inspectAxe(value.axe);
  unmatchedRequests += value.mockState?.unmatchedRequests?.length ?? 0;
}

const gitHead = execFileSync('git', ['-C', webRoot, 'rev-parse', 'HEAD'], {
  encoding: 'utf8',
}).trim();
const manifest = {
  schemaVersion: 1,
  screenKeys: ['E11', 'E15'],
  conceptPanels: ['pane-rl', 'pane-bs'],
  sourceHead: gitHead,
  browser,
  webkit: { status: webkitStatus, claim: webkitStatus === 'passed' },
  tests: {
    routeReports: reports.length,
    stateReports: stateReports.length,
    coverageReports: coverageReports.length,
    screenshots: screenshots.length,
  },
  matrix: {
    viewports: [
      '820x1180',
      '1180x820',
      '1024x1366',
      '1366x1024',
      '1280x720',
      '1920x1080',
      '2560x1440',
    ],
    reflowWidths: [320, 640],
    themes: ['light', 'dark', 'contrast', 'contrast-dark'],
    locales: ['tr', 'en'],
    modes: ['home', 'business'],
  },
  findings: {
    geometry: geometryFindings,
    geometryByCategory,
    axeViolations,
    axeNodes,
    axeByRule,
    unmatchedRequests,
  },
  reports: reports.map(({ file }) => file),
  stateReports: stateReports.map(({ file }) => file),
  coverageReports: coverageReports.map(({ file }) => file),
  screenshots,
};
const summary = {
  schemaVersion: manifest.schemaVersion,
  screenKeys: manifest.screenKeys,
  conceptPanels: manifest.conceptPanels,
  sourceHead: manifest.sourceHead,
  browser: manifest.browser,
  webkit: manifest.webkit,
  tests: manifest.tests,
  matrix: manifest.matrix,
  findings: manifest.findings,
};

await Promise.all([
  writeFile(path.join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8'),
  writeFile(path.join(output, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8'),
]);
process.stdout.write(`${path.relative(webRoot, output)}\n`);
