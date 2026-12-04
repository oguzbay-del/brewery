import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './geometry';

const REPORT_ENABLED = process.env['UIQ_ROUTE_REPORT'] === '1';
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

test.describe('WEB-04 feature-local UIQ report', () => {
  if (!REPORT_ENABLED) {
    process.stdout.write('[WEB-04] Feature-local UIQ report is off. Run npm run e2e:visual.\n');
    return;
  }

  test.setTimeout(30_000);

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${viewport.label} ${theme} has no geometry or axe findings`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto('/src/screen-delivery/web04/visual.html');
        await expect(page).toHaveTitle('WEB-04 visual evidence');
        await page.locator('html').evaluate((element, value) => {
          element.setAttribute('data-theme', value);
        }, theme);

        await expect(
          page.getByRole('heading', { level: 1, name: 'Alternative recipe' }),
        ).toBeVisible();
        await expect(
          page.getByRole('heading', { level: 1, name: 'Who is brewing?' }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { level: 1, name: 'Invite users' })).toBeVisible();

        const geometry = await collectGeometryFindings(page);
        const axeResults = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(geometry.findings, JSON.stringify(geometry.findings, null, 2)).toEqual([]);
        expect(axeResults.violations, JSON.stringify(axeResults.violations, null, 2)).toEqual([]);

        if (
          (viewport.label === '820x1180' || viewport.label === '1366x1024') &&
          (theme === 'light' || theme === 'dark')
        ) {
          const screenshotPath = testInfo.outputPath(`web04-${viewport.label}-${theme}.png`);
          await page.screenshot({
            path: screenshotPath,
            animations: 'disabled',
            fullPage: true,
          });
          await testInfo.attach(`web04-${viewport.label}-${theme}.png`, {
            path: screenshotPath,
            contentType: 'image/png',
          });
        }
      });
    }
  }
});
