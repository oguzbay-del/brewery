import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { auditCssDirectory, literalViolations, renderStrictSummary } from './audit-css-tokens.mjs';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'css-token-strict-'));
  for (const [name, source] of Object.entries(files)) {
    const full = path.join(root, name);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, source);
  }
  return root;
}

test('accepts literal colours inside tokens.css and reports every other file', () => {
  const root = fixture({
    'tokens.css': ':root { --forest-900: #0B2F26; --line: rgba(11, 47, 38, .18); }',
    'base.css': 'body { color: var(--forest-900); }',
    'page.css': '.card { background: #FFFFFF; border-color: rgba(11, 47, 38, .2); }',
  });
  const report = auditCssDirectory(root);
  const violations = literalViolations(report);
  assert.equal(report.literals.length, 4);
  assert.equal(violations.length, 2);
  assert.deepEqual(
    violations.map((item) => `${item.file}:${item.line}`),
    ['page.css:1', 'page.css:1'].sort(),
  );
});

test('returns zero violations when all colours are tokens', () => {
  const root = fixture({
    'tokens.css': ':root { --ink: #0B2F26; }',
    'base.css': 'body { color: var(--ink); background: var(--ink); }',
  });
  const report = auditCssDirectory(root);
  assert.equal(literalViolations(report).length, 0);
  assert.equal(
    renderStrictSummary(report),
    'custom properties: 1\nvar references: 2\nundefined references: 0\nrepeated declarations: 0\nliteral colors: 1\nliteral colors outside the token file: 0',
  );
});

test('ignores colours written inside comments', () => {
  const root = fixture({
    'tokens.css': ':root { --x: #FFFFFF; }',
    'page.css': '/* #111111 is only a note */ .a { color: var(--x); }',
  });
  const report = auditCssDirectory(root);
  assert.equal(literalViolations(report).length, 0);
});
