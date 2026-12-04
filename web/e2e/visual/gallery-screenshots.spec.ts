import { expect, test } from '@playwright/test';
import { selectGalleryTheme } from './gallery-theme';

const REPORT_ENABLED = process.env['UIQ_ROUTE_REPORT'] === '1';
const COMPARE_BASELINES = process.env['UIQ_VISUAL_COMPARE'] === '1';
const GALLERY_URL = 'http://127.0.0.1:4274/kit.html';
const FIXED_NOW = new Date('2026-11-30T09:00:00.000Z');
const THEMES = ['light', 'dark'] as const;
const VIEWPORTS = [
  { label: '1366x1024', width: 1366, height: 1024 },
  { label: '820x1180', width: 820, height: 1180 },
] as const;

test.describe('UIQ-10 Kit gallery screenshot report', () => {
  if (!REPORT_ENABLED) {
    return;
  }

  test.setTimeout(30_000);
  test.use({ deviceScaleFactor: 1, reducedMotion: 'reduce' });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${viewport.label} ${theme} captures a gallery screenshot`, async ({
        page,
      }, testInfo) => {
        await page.clock.install({ time: FIXED_NOW });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(GALLERY_URL);

        await expect(
          page.getByRole('heading', { level: 1, name: 'GRISTORA UI Kit' }),
        ).toBeVisible();
        await selectGalleryTheme(page, theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        const screenshotOptions = {
          animations: 'disabled' as const,
          caret: 'hide' as const,
          fullPage: true,
        };

        if (COMPARE_BASELINES) {
          await expect(page).toHaveScreenshot(
            `kit-${theme}-${viewport.label}.png`,
            screenshotOptions,
          );
        } else {
          await testInfo.attach(`kit-${theme}-${viewport.label}.png`, {
            body: await page.screenshot(screenshotOptions),
            contentType: 'image/png',
          });
        }
      });
    }
  }
});
