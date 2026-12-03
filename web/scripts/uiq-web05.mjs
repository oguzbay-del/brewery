/* global document, window */
import AxeBuilder from '@axe-core/playwright';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const port = 4315;
const baseUrl = `http://127.0.0.1:${port}/src/quality/deviations/web05-uiq.html`;
const server = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
  { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'pipe'] },
);

const viewports = [
  [820, 1180],
  [1180, 820],
  [1024, 1366],
  [1366, 1024],
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [320, 800],
  [640, 800],
];
const themes = ['light', 'dark', 'contrast', 'contrast-dark'];
const locales = ['en', 'tr'];

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('UIQ fixture server did not start');
}

async function geometry(page) {
  return page.evaluate(() => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const findings = [];
    if (document.documentElement.scrollWidth > viewport.width) findings.push('document-overflow');
    for (const element of document.querySelectorAll('button, input, select, a[href]')) {
      const rect = element.getBoundingClientRect();
      if (rect.right > viewport.width || rect.left < 0) findings.push('control-outside-viewport');
    }
    for (const element of document.querySelectorAll('[data-scroll-region]')) {
      if (element.scrollWidth <= element.clientWidth) continue;
      const rect = element.getBoundingClientRect();
      if (rect.right > viewport.width || rect.left < 0)
        findings.push('scroll-region-outside-viewport');
    }
    return findings;
  });
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM_PATH ?? '/usr/bin/google-chrome',
  });
  const context = await browser.newContext({ reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const page = await context.newPage();
  await mkdir('test-results/web05-uiq', { recursive: true });
  let cells = 0;
  const failures = [];

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const theme of themes) {
      for (const locale of locales) {
        await page.goto(`${baseUrl}?locale=${locale}`);
        await page.evaluate(
          ({ theme: nextTheme, locale: nextLocale }) => {
            document.documentElement.dataset.theme = nextTheme;
            document.documentElement.lang = nextLocale;
          },
          { theme, locale },
        );
        await page.getByRole('heading', { name: 'WEB-05 UIQ' }).waitFor();
        await page.getByText('1.052').waitFor();
        const geometryFindings = await geometry(page);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        if (geometryFindings.length > 0 || axe.violations.length > 0) {
          failures.push({ width, height, theme, locale, geometryFindings, axe: axe.violations });
        }
        if (
          locale === 'en' &&
          (theme === 'light' || theme === 'dark') &&
          (width === 1366 || width === 820)
        ) {
          await page.screenshot({
            path: `test-results/web05-uiq/${width}x${height}-${theme}.png`,
            animations: 'disabled',
            fullPage: true,
          });
        }
        cells += 1;
      }
    }
  }

  console.log(JSON.stringify({ cells, screenshots: 4, failures }, null, 2));
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
