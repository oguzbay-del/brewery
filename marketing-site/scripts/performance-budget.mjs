#!/usr/bin/env node
import { readdir, stat } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const BUDGETS = Object.freeze({
  totalBytes: 40 * 1024 * 1024,
  maxFileBytes: Object.freeze({
    html: 160 * 1024,
    css: 160 * 1024,
    js: 80 * 1024,
    image: 600 * 1024,
    font: 200 * 1024,
    other: 1024 * 1024,
  }),
});

export function classifyFile(filePath) {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  const extension = dot === -1 ? '' : lower.slice(dot + 1);

  if (extension === 'html' || extension === 'htm') return 'html';
  if (extension === 'css') return 'css';
  if (extension === 'js' || extension === 'mjs') return 'js';
  if (['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg'].includes(extension)) return 'image';
  if (['woff', 'woff2', 'ttf', 'otf'].includes(extension)) return 'font';
  return 'other';
}

export function evaluateBudget(files) {
  const totals = Object.fromEntries(
    Object.keys(BUDGETS.maxFileBytes).map((kind) => [kind, 0]),
  );
  const violations = [];
  let totalBytes = 0;

  for (const file of files) {
    const kind = classifyFile(file.path);
    const limit = BUDGETS.maxFileBytes[kind];

    totals[kind] += file.bytes;
    totalBytes += file.bytes;

    if (file.bytes > limit) {
      violations.push({
        type: 'file',
        kind,
        path: file.path,
        bytes: file.bytes,
        limit,
      });
    }
  }

  if (totalBytes > BUDGETS.totalBytes) {
    violations.push({
      type: 'total',
      bytes: totalBytes,
      limit: BUDGETS.totalBytes,
    });
  }

  return {
    ok: violations.length === 0,
    violations,
    totals,
    totalBytes,
  };
}

export async function collectFiles(dir, base = dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files = [];

  for (const entry of entries) {
    const fullPath = resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...await collectFiles(fullPath, base));
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    const info = await stat(fullPath);
    files.push({
      path: relative(base, fullPath).split(sep).join('/'),
      bytes: info.size,
    });
  }

  return files;
}

async function main(argv = process.argv.slice(2)) {
  const root = resolve(argv[0] ?? 'dist');
  let files;

  try {
    files = await collectFiles(root);
  } catch (error) {
    console.error(`Cannot read build output at ${root}: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }

  const result = evaluateBudget(files);

  for (const violation of result.violations) {
    if (violation.type === 'file') {
      console.error(
        `Budget exceeded: ${violation.path} (${violation.kind}) is `
        + `${(violation.bytes / 1024).toFixed(1)} KB, limit is `
        + `${(violation.limit / 1024).toFixed(1)} KB.`,
      );
    } else {
      console.error(
        `Budget exceeded: total dist is ${(violation.bytes / 1024 / 1024).toFixed(2)} MB, `
        + `limit is ${(violation.limit / 1024 / 1024).toFixed(2)} MB.`,
      );
    }
  }

  console.log(
    `Build payload: ${(result.totalBytes / 1024 / 1024).toFixed(2)} MB total. `
    + `${result.ok ? 'Pass' : 'Fail'}.`,
  );

  return result.ok ? 0 : 1;
}

const isDirectRun = process.argv[1]
  && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
