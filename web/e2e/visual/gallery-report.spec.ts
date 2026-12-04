import { writeFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { selectGalleryTheme } from './gallery-theme';
import { collectGeometryFindings } from './geometry';

const REPORT_ENABLED = process.env['UIQ_ROUTE_REPORT'] === '1';
const GALLERY_URL = 'http://127.0.0.1:4274/kit.html';
const FIXED_NOW = new Date('2026-11-30T09:00:00.000Z');
const THEMES = ['light', 'dark', 'contrast', 'contrast-dark'] as const;
const VIEWPORTS = [
  { label: '820x1180', width: 820, height: 1180 },
  { label: '1180x820', width: 1180, height: 820 },
  { label: '1024x1366', width: 1024, height: 1366 },
  { label: '1366x1024', width: 1366, height: 1024 },
  { label: '1280x720', width: 1280, height: 720 },
  { label: '1920x1080', width: 1920, height: 1080 },
  { label: '2560x1440', width: 2560, height: 1440 },
  { label: 'reflow-320x800', width: 320, height: 800 },
  { label: 'reflow-640x800', width: 640, height: 800 },
] as const;

test.describe('UIQ-10 Kit gallery geometry and axe report', () => {
  if (!REPORT_ENABLED) {
    process.stdout.write('[UIQ-10] Gallery report is off. Run npm run e2e:visual.\n');
    return;
  }

  test.setTimeout(30_000);
  test.use({ deviceScaleFactor: 1, reducedMotion: 'reduce' });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${viewport.label} ${theme} reports geometry and axe findings`, async ({
        page,
      }, testInfo) => {
        await page.clock.install({ time: FIXED_NOW });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(GALLERY_URL);

        await expect(page).toHaveTitle('GRISTORA UI Kit');
        await expect(
          page.getByRole('heading', { level: 1, name: 'GRISTORA UI Kit' }),
        ).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
        await selectGalleryTheme(page, theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('[data-case]')).toHaveCount(5);

        const geometry = await collectGeometryFindings(page);
        const axeResults = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const report = {
          surface: 'kit-gallery',
          viewport,
          theme,
          locale: 'tr',
          geometry,
          axe: axeResults.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact ?? null,
            help: violation.help,
            nodes: violation.nodes.map((node) => node.target),
          })),
        };

        process.stdout.write(
          `[UIQ-10] gallery ${viewport.label} theme=${theme} locale=tr ` +
            `geometry=${geometry.findings.length} excepted=${geometry.exceptions.reduce((sum, entry) => sum + entry.count, 0)} axe=${axeResults.violations.length}\n`,
        );

        if (geometry.findings.length > 0 || axeResults.violations.length > 0) {
          process.stdout.write(
            `${JSON.stringify({
              viewport,
              theme,
              geometry: geometry.findings,
              axe: report.axe,
            })}\n`,
          );
        }

        const reportPath = testInfo.outputPath(`report-${viewport.label}-${theme}.json`);
        await writeFile(reportPath, JSON.stringify(report, null, 2));
        await testInfo.attach(`report-${viewport.label}-${theme}.json`, {
          path: reportPath,
          contentType: 'application/json',
        });

        if (geometry.findings.length > 0 || axeResults.violations.length > 0) {
          const screenshotPath = testInfo.outputPath(`defect-${viewport.label}-${theme}.png`);
          await page.screenshot({
            path: screenshotPath,
            animations: 'disabled',
            fullPage: true,
          });
          await testInfo.attach(`defect-${viewport.label}-${theme}.png`, {
            path: screenshotPath,
            contentType: 'image/png',
          });
        }
      });
    }
  }
});
