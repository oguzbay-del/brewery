import { expect, test } from '@playwright/test';
import {
  REPORT_ROUTES,
  applyPreferences,
  installFixedClock,
  installRouteMocks,
  navigateToRoute,
  nextFrame,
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

test.describe('UIQ-10 product route screenshot report', () => {
  if (!ROUTE_REPORT_ENABLED) {
    return;
  }

  test.setTimeout(60_000);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

  for (const viewport of VIEWPORTS) {
    for (const theme of THEMES) {
      for (const route of REPORT_ROUTES) {
        test(`${route.name} ${viewport.label} ${theme} captures a route screenshot`, async ({
          page,
        }, testInfo) => {
          await installFixedClock(page);
          await applyPreferences(page, theme, LOCALE);
          const mockState = await installRouteMocks(page);

          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await navigateToRoute(page, route);
          await waitForMockResponses(page, mockState);

          await syncPreferenceControls(page, theme, LOCALE);
          await nextFrame(page);
          await waitForRouteReady(page, route);

          const screenshotOptions = {
            animations: 'disabled' as const,
            caret: 'hide' as const,
            fullPage: true,
          };

          if (COMPARE_BASELINES) {
            await expect(page).toHaveScreenshot(
              `route-${route.name}-${theme}-${viewport.label}.png`,
              screenshotOptions,
            );
          } else {
            await testInfo.attach(`route-${route.name}-${theme}-${viewport.label}.png`, {
              body: await page.screenshot(screenshotOptions),
              contentType: 'image/png',
            });
          }
        });
      }
    }
  }
});
