import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { auditCssDirectory, renderSummary } from './audit-css-tokens.mjs';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'css-token-audit-'));
  for (const [name, source] of Object.entries(files)) {
    const full = path.join(root, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
  return root;
}

test('finds declarations, nested fallbacks and missing references', () => {
  const root = fixture({
    'theme.css': `
      :root { --color-primary: #123456; --space: 12px; }
      .card { color: var(--missing, var(--color-primary)); margin: var(--space); }
    `,
  });
  const report = auditCssDirectory(root);
  assert.equal(report.declarations.length, 2);
  assert.equal(report.undefinedReferences.length, 1);
  assert.equal(report.undefinedReferences[0].property, '--missing');
  assert.equal(report.references.length, 3);
});

test('distinguishes repeated declarations and literal colors', () => {
  const root = fixture({
    'theme.css': ':root { --color: #123456; --color: #abcdef; }',
  });
  const report = auditCssDirectory(root);
  assert.equal(report.repeatedDeclarations.length, 1);
  assert.equal(report.repeatedDeclarations[0].property, '--color');
  assert.equal(report.repeatedDeclarations[0].count, 2);
  assert.equal(report.literals.length, 2);
});

test('handles comments and media overrides without parsing comments', () => {
  const root = fixture({
    'theme.css': `
      /* --commented: #fff; color: var(--commented); */
      @media (prefers-color-scheme: dark) {
        :root { --surface: #000; }
      }
    `,
  });
  const report = auditCssDirectory(root);
  assert.equal(report.declarations.length, 1);
  assert.equal(report.references.length, 0);
  assert.equal(report.undefinedReferences.length, 0);
});

test('returns deterministic summary text', () => {
  const root = fixture({ 'theme.css': ':root { --x: 1px; }' });
  const report = auditCssDirectory(root);
  assert.equal(
    renderSummary(report),
    'custom properties: 1\nvar references: 0\nundefined references: 0\nrepeated declarations: 0\nliteral colors: 0',
  );
});
