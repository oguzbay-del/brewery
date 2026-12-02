import { expect, test } from '@playwright/test';
import {
  REPORT_ROUTES,
  REPORT_MODES,
  applyPreferences,
  installFixedClock,
  installRouteMocks,
  navigateToRoute,
  nextFrame,
  openBatchSummary,
  syncPreferenceControls,
  waitForMockResponses,
  waitForRouteReady,
} from './route-fixtures';

const ROUTE_REPORT_ENABLED = process.env['UIQ_ROUTE_REPORT'] === '1';
const COMPARE_BASELINES = process.env['UIQ_VISUAL_COMPARE'] === '1';
const THEMES = ['light', 'dark'] as const;
const LOCALE = 'en' as const;
const VIEWPORTS = [
  { label: '1366x1024', width: 1366, height: 1024 },
  { label: '820x1180', width: 820, height: 1180 },
] as const;

test.describe('UIQ-10C product screen screenshot report', () => {
  if (!ROUTE_REPORT_ENABLED) {
    return;
  }

  test.setTimeout(60_000);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      for (const mode of REPORT_MODES) {
        for (const route of REPORT_ROUTES) {
          test(`${mode} ${route.name} ${viewport.label} ${theme} captures E11 and E15 screenshots`, async ({
            page,
          }, testInfo) => {
            await installFixedClock(page);
            await applyPreferences(page, theme, LOCALE);
            const mockState = await installRouteMocks(page, { mode });

            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await navigateToRoute(page, route);
            await waitForMockResponses(page, mockState);

            await syncPreferenceControls(page, theme, LOCALE);
            await nextFrame(page);
            const ready = await waitForRouteReady(page, route);
            const batchName = (
              await page.locator('.batches__list strong').first().textContent()
            )?.trim();
            expect(ready.screenKey).toBe('E11');
            expect(batchName).toBeTruthy();

            const screenshotOptions = {
              animations: 'disabled' as const,
              caret: 'hide' as const,
              fullPage: true,
            };

            const listScreenshot = `route-E11-${mode}-${theme}-${viewport.label}.png`;
            if (COMPARE_BASELINES) {
              await expect(page).toHaveScreenshot(listScreenshot, screenshotOptions);
            } else {
              await testInfo.attach(listScreenshot, {
                body: await page.screenshot(screenshotOptions),
                contentType: 'image/png',
              });
            }

            const summary = await openBatchSummary(page, batchName ?? '');
            expect(summary.screenKey).toBe('E15');
            expect(mockState.batchListResponses).toBeGreaterThan(0);
            expect(mockState.summaryResponses).toBeGreaterThan(0);
            expect(mockState.unmatchedRequests).toEqual([]);

            const summaryScreenshot = `route-E15-${mode}-${theme}-${viewport.label}.png`;
            if (COMPARE_BASELINES) {
              await expect(page).toHaveScreenshot(summaryScreenshot, screenshotOptions);
            } else {
              await testInfo.attach(summaryScreenshot, {
                body: await page.screenshot(screenshotOptions),
                contentType: 'image/png',
              });
            }
          });
        }
      }
    }
  }
});
