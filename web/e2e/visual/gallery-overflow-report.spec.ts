import { expect, test } from '@playwright/test';
import { selectGalleryTheme } from './gallery-theme';
import { collectGeometryFindings } from './geometry';

const REPORT_ENABLED = process.env['UIQ_ROUTE_REPORT'] === '1';
const GALLERY_URL = 'http://127.0.0.1:4274/kit.html';
const FIXED_NOW = new Date('2026-11-30T09:00:00.000Z');
const THEMES = ['light', 'dark', 'contrast', 'contrast-dark'] as const;
const VIEWPORTS = [
  { label: 'reflow-320x800', width: 320, height: 800 },
  { label: 'reflow-640x800', width: 640, height: 800 },
  // Phone overflow-only checks. These cells never capture screenshots.
  { label: 'phone-390x844', width: 390, height: 844 },
  { label: 'phone-320x568', width: 320, height: 568 },
] as const;

test.describe('UIQ-10 Kit gallery horizontal overflow regression', () => {
  if (!REPORT_ENABLED) {
    process.stdout.write('[UIQ-10] Gallery overflow report is off. Run npm run e2e:visual.\n');
    return;
  }

  test.setTimeout(30_000);
  test.use({ deviceScaleFactor: 1, reducedMotion: 'reduce' });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      test(`${viewport.label} ${theme} keeps the page inside the viewport`, async ({ page }) => {
        await page.clock.install({ time: FIXED_NOW });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(GALLERY_URL);

        await expect(page).toHaveTitle('GRISTORA UI Kit');
        await selectGalleryTheme(page, theme);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        const geometry = await collectGeometryFindings(page, { tolerancePx: 0 });
        const overflowFindings = geometry.findings.filter(
          (finding) => finding.category === 'document-horizontal-overflow',
        );

        expect(
          overflowFindings.map((finding) => ({
            reason: finding.reason,
            overflowPx: finding.overflowPx,
          })),
          `The gallery page must not scroll horizontally at ${viewport.width}px in the ${theme} theme.`,
        ).toEqual([]);

        const themeSelector = await page
          .getByRole('button', { name: /Tema \/ Theme/ })
          .evaluate((element) => {
            const bounds = element.getBoundingClientRect();

            return { right: bounds.right, inlineSize: document.documentElement.clientWidth };
          });

        expect(
          themeSelector.right,
          `The theme selector right edge must stay inside the ${themeSelector.inlineSize}px viewport.`,
        ).toBeLessThanOrEqual(themeSelector.inlineSize);

        process.stdout.write(
          `[UIQ-10] gallery overflow ${viewport.label} theme=${theme} ` +
            `documentOverflow=0 selectorRight=${themeSelector.right}\n`,
        );
      });
    }
  }
});
