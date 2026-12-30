#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const QA_STEPS = Object.freeze([
  { name: 'astro check', command: 'npm', args: ['run', 'check'] },
  { name: 'astro build', command: 'npm', args: ['run', 'build'] },
  { name: 'validate site', command: 'npm', args: ['run', 'validate:site'] },
  { name: 'script tests', command: 'npm', args: ['run', 'test:scripts'] },
  { name: 'browser tests', command: 'npm', args: ['run', 'test:browser'] },
]);

export function npmCommand(platform = process.platform) {
  return platform === 'win32' ? 'npm.cmd' : 'npm';
}

export function formatStep(step) {
  const command = step.command === 'npm' ? npmCommand() : step.command;
  return `[${step.name}] ${command} ${step.args.join(' ')}`;
}

export function runStep(step, options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const stdio = options.stdio ?? 'inherit';
  const command = step.command === 'npm' ? npmCommand() : step.command;
  const result = spawnSync(command, step.args, {
    cwd,
    stdio,
    env: process.env,
    // Node cannot start .cmd files on Windows without a shell.
    shell: process.platform === 'win32',
  });

  if (result.error) {
    throw result.error;
  }

  return result.status ?? 1;
}

export function main(argv = process.argv.slice(2)) {
  const dryRun = argv.includes('--dry-run');
  const selected = argv.filter((arg) => !arg.startsWith('--'));
  const knownNames = new Set(QA_STEPS.map((step) => step.name));

  if (selected.length > 0) {
    const unknown = selected.filter((name) => !knownNames.has(name));
    if (unknown.length > 0) {
      throw new Error(`Unknown QA step: ${unknown.join(', ')}`);
    }
  }

  const steps = selected.length > 0
    ? QA_STEPS.filter((step) => selected.includes(step.name))
    : QA_STEPS;

  for (const step of steps) {
    console.log(formatStep(step));
    if (dryRun) {
      continue;
    }

    const status = runStep(step);
    if (status !== 0) {
      console.error(`QA step failed: ${step.name} (exit ${status})`);
      return status;
    }
  }

  return 0;
}

const isDirectRun = process.argv[1]
  && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectRun) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
