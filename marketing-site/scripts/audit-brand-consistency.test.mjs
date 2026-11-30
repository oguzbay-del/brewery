import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { auditBrand, renderSummary } from './audit-brand-consistency.mjs';

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-audit-'));
  fs.mkdirSync(path.join(root, 'marketing-site/src/pages'), { recursive: true });
  fs.mkdirSync(path.join(root, 'marketing-site/public/brand'), { recursive: true });
  fs.mkdirSync(path.join(root, 'marketing-site/public'), { recursive: true });
  fs.mkdirSync(path.join(root, 'web/src/shell'), { recursive: true });
  fs.mkdirSync(path.join(root, 'ios'), { recursive: true });
  fs.writeFileSync(path.join(root, 'marketing-site/src/pages/index.astro'), '<title>GRISTORA</title>');
  fs.writeFileSync(path.join(root, 'marketing-site/public/favicon.svg'), '<svg/>');
  fs.writeFileSync(path.join(root, 'marketing-site/public/brand/gristora-symbol.svg'), '<svg/>');
  fs.writeFileSync(path.join(root, 'marketing-site/public/brand/gristora-logo.svg'), '<svg/>');
  fs.writeFileSync(path.join(root, 'web/src/shell/AppShell.tsx'), 'const name = "GRISTORA";');
  fs.writeFileSync(path.join(root, 'web/src/shell/BrandSymbol.tsx'), 'export function BrandSymbol() {}');
  fs.writeFileSync(path.join(root, 'ios/project.yml'), 'INFOPLIST_KEY_CFBundleDisplayName: GRISTORA');
  return root;
}

test('collects evidence across all three surfaces', () => {
  const root = fixture();
  fs.mkdirSync(path.join(root, 'ios/Demleme/Assets.xcassets/AppIcon.appiconset'), { recursive: true });
  const report = auditBrand(root);
  assert.equal(report.findings.length, 0);
  assert.equal(report.marketing.favicon.status, 'present');
  assert.equal(report.ios.appIconAssets.status, 'present');
});

test('reports missing evidence without guessing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-audit-missing-'));
  const report = auditBrand(root);
  assert.equal(report.findings.length, 3);
  assert.equal(report.marketing.favicon.status, 'missing');
  assert.equal(report.ios.appIconAssets.status, 'missing');
});

test('detects visible name mismatch as separate evidence', () => {
  const root = fixture();
  fs.writeFileSync(path.join(root, 'marketing-site/src/pages/index.astro'), '<title>Other Name</title>');
  fs.writeFileSync(path.join(root, 'ios/project.yml'), 'CFBundleDisplayName: Different');
  const report = auditBrand(root);
  assert.equal(report.findings.length, 2);
  assert.equal(report.marketing.nameEvidence.length, 0);
  assert.equal(report.ios.nameEvidence.length, 0);
});

test('renders deterministic summary', () => {
  const root = fixture();
  const report = auditBrand(root);
  assert.equal(
    renderSummary(report),
    'marketing evidence: 1\nweb evidence: 2\nios evidence: 1\nfindings: 0',
  );
});
