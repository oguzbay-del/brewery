/* global process, URLSearchParams, document, getComputedStyle, console */
import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const baseUrl = process.env.WEB06_VISUAL_URL ?? 'http://127.0.0.1:4276';
const executablePath = process.env.PW_CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
const output = '.web06-evidence';
const screens = [
  'custom-ingredient',
  'calibration',
  'operator',
  'notification-routing',
  'packages',
];
const themes = ['light', 'dark', 'contrast', 'contrast-dark'];
const locales = ['tr', 'en'];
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

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath });
const report = [];
let screenshotCount = 0;

try {
  for (const screen of screens) {
    for (const [width, height] of viewports) {
      for (const theme of themes) {
        for (const locale of locales) {
          const context = await browser.newContext({
            viewport: { width, height },
            reducedMotion: 'reduce',
          });
          const page = await context.newPage();
          const query = new URLSearchParams({ screen, theme, lang: locale });
          await page.goto(`${baseUrl}/src/screens/web-06/visual.html?${query}`, {
            waitUntil: 'networkidle',
          });
          await page.locator('.web06-screen').waitFor({ state: 'visible' });
          const geometry = await page.evaluate(() => {
            const clipped = [];
            const viewportWidth = document.documentElement.clientWidth;
            for (const element of document.querySelectorAll(
              'button, input, select, textarea, h1, h2, p, li',
            )) {
              const node = element;
              const rect = node.getBoundingClientRect();
              const style = getComputedStyle(node);
              if (rect.width === 0 || rect.height === 0 || style.visibility === 'hidden') continue;
              if (rect.left < -1 || rect.right > viewportWidth + 1) {
                clipped.push({
                  tag: node.tagName,
                  text: (node.textContent ?? '').trim().slice(0, 80),
                });
              }
            }
            return {
              pageOverflow:
                document.documentElement.scrollWidth - document.documentElement.clientWidth,
              clipped,
            };
          });
          const axe = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze();
          report.push({
            screen,
            viewport: `${width}x${height}`,
            theme,
            locale,
            geometry,
            axe: axe.violations.map(({ id, impact, nodes }) => ({
              id,
              impact,
              nodes: nodes.length,
            })),
          });
          const screenshotCell =
            (width === 1366 && height === 1024) || (width === 820 && height === 1180);
          const screenshotMode = (theme === 'light' || theme === 'dark') && locale === 'en';
          if (screenshotCell && screenshotMode) {
            await page.screenshot({
              path: `${output}/${screen}-${width}x${height}-${theme}.png`,
              fullPage: true,
            });
            screenshotCount += 1;
          }
          await context.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}

await writeFile(`${output}/report.json`, JSON.stringify({ report, screenshotCount }, null, 2));
const failures = report.filter(
  (cell) =>
    cell.geometry.pageOverflow > 0 || cell.geometry.clipped.length > 0 || cell.axe.length > 0,
);
console.log(
  JSON.stringify({
    cells: report.length,
    screenshots: screenshotCount,
    failures: failures.length,
  }),
);
if (failures.length > 0) process.exitCode = 1;
