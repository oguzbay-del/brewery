import test from 'node:test';
import assert from 'node:assert/strict';
import { QA_STEPS, formatStep, main, npmCommand } from './final-qa.mjs';

test('QA_STEPS contains the required checks in order', () => {
  assert.deepEqual(
    QA_STEPS.map((step) => step.name),
    ['astro check', 'astro build', 'validate site', 'script tests', 'browser tests'],
  );

  assert.deepEqual(
    QA_STEPS.map((step) => [step.command, ...step.args]),
    [
      ['npm', 'run', 'check'],
      ['npm', 'run', 'build'],
      ['npm', 'run', 'validate:site'],
      ['npm', 'run', 'test:scripts'],
      ['npm', 'run', 'test:browser'],
    ],
  );
});

test('formatStep prints the step name and command', () => {
  const line = formatStep({ name: 'unit', command: 'npm', args: ['run', 'test:scripts'] });
  assert.match(line, /^\[unit\] /);
  assert.match(line, /run test:scripts/);
});

test('npmCommand selects the Windows shim on win32', () => {
  assert.equal(npmCommand('win32'), 'npm.cmd');
  assert.equal(npmCommand('linux'), 'npm');
});

function captureLogs(run) {
  const lines = [];
  const originalLog = console.log;
  console.log = (line) => lines.push(line);
  try {
    run();
  } finally {
    console.log = originalLog;
  }

  return lines;
}

test('main with --dry-run prints every step and runs no command', () => {
  let status;
  const lines = captureLogs(() => {
    status = main(['--dry-run']);
  });

  assert.equal(status, 0);
  assert.deepEqual(lines, QA_STEPS.map((step) => formatStep(step)));
});

test('main with --dry-run runs only the named steps', () => {
  let status;
  const lines = captureLogs(() => {
    status = main(['--dry-run', 'script tests', 'browser tests']);
  });

  assert.equal(status, 0);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^\[script tests\] /);
  assert.match(lines[1], /^\[browser tests\] /);
});

test('main rejects an unknown step name', () => {
  assert.throws(
    () => main(['--dry-run', 'build']),
    /Unknown QA step: build/,
  );
});
