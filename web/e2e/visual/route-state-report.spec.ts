import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './geometry';
import {
  ROUTE_REPORT_ENV,
  REPORT_MODES,
  REPORT_ROUTES,
  applyPreferences,
  installFixedClock,
  installRouteMocks,
  navigateToRoute,
  nextFrame,
  openBatchSummary,
  waitForBatchListScenario,
  waitForBatchSummaryScenario,
  waitForMockResponses,
  waitForRouteReady,
} from './route-fixtures';
import type { BatchReportScenario } from './route-fixtures';

const REPORT_ENABLED = process.env[ROUTE_REPORT_ENV] === '1';
const VIEWPORT = { label: '1366x1024', width: 1366, height: 1024 };
const SCENARIOS: BatchReportScenario[] = [
  'empty',
  'list-loading',
  'list-error',
  'module-off',
  'read-only',
];
const SUMMARY_SCENARIOS: BatchReportScenario[] = ['summary-loading', 'summary-error'];

test.describe('UIQ-10C batch screen state report', () => {
  if (!REPORT_ENABLED) return;

  test.setTimeout(90_000);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

  for (const mode of REPORT_MODES) {
    for (const scenario of SCENARIOS) {
      test(`${mode} E11 ${scenario} state`, async ({ page }, testInfo) => {
        await installFixedClock(page);
        await applyPreferences(page, 'light', 'en');
        const mockState = await installRouteMocks(page, { mode, scenario });
        await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height });
        await navigateToRoute(page, REPORT_ROUTES[0]!);
        await waitForMockResponses(page, mockState);
        await waitForBatchListScenario(page, scenario);
        await nextFrame(page);

        const geometry = await collectGeometryFindings(page);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();

        if (scenario === 'list-loading') {
          expect(typeof mockState.releasePendingResponse).toBe('function');
        } else if (scenario === 'module-off') {
          expect(mockState.batchListRequests).toBe(0);
        } else {
          expect(mockState.batchListResponses).toBeGreaterThan(0);
        }

        const report = {
          screenKey: 'E11',
          mode,
          scenario,
          viewport: VIEWPORT,
          geometry,
          axe: axe.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact ?? null,
            help: violation.help,
            nodeCount: violation.nodes.length,
          })),
          mockState,
        };
        await testInfo.attach(`report-E11-${mode}-${scenario}.json`, {
          body: JSON.stringify(report, null, 2),
          contentType: 'application/json',
        });
        await testInfo.attach(`screen-E11-${mode}-${scenario}.png`, {
          body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
          contentType: 'image/png',
        });

        if (scenario === 'list-loading') {
          mockState.releasePendingResponse?.();
          await waitForRouteReady(page, REPORT_ROUTES[0]!);
          expect(mockState.batchListResponses).toBe(1);
        }

        if (scenario === 'read-only') {
          expect(await page.locator('.module-banner').isVisible()).toBe(true);
          const batchName = (
            await page.locator('.batches__list strong').first().textContent()
          )?.trim();
          expect(batchName).toBeTruthy();
          const summary = await openBatchSummary(page, batchName ?? '');
          expect(summary.screenKey).toBe('E15');
          expect(mockState.summaryResponses).toBe(1);
          const summaryGeometry = await collectGeometryFindings(page);
          const summaryAxe = await new AxeBuilder({ page })
            .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
            .analyze();
          await testInfo.attach(`report-E15-${mode}-read-only.json`, {
            body: JSON.stringify(
              {
                screenKey: 'E15',
                mode,
                scenario,
                viewport: VIEWPORT,
                geometry: summaryGeometry,
                axe: summaryAxe.violations.map((violation) => ({
                  id: violation.id,
                  impact: violation.impact ?? null,
                  help: violation.help,
                  nodeCount: violation.nodes.length,
                })),
                mockState,
              },
              null,
              2,
            ),
            contentType: 'application/json',
          });
          await testInfo.attach(`screen-E15-${mode}-read-only.png`, {
            body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
            contentType: 'image/png',
          });
        }
        expect(mockState.unmatchedRequests).toEqual([]);
      });
    }

    for (const scenario of SUMMARY_SCENARIOS) {
      test(`${mode} E15 ${scenario} state`, async ({ page }, testInfo) => {
        await installFixedClock(page);
        await applyPreferences(page, 'light', 'en');
        const mockState = await installRouteMocks(page, { mode, scenario });
        await page.setViewportSize({ width: VIEWPORT.width, height: VIEWPORT.height });
        await navigateToRoute(page, REPORT_ROUTES[0]!);
        await waitForMockResponses(page, mockState);
        await waitForRouteReady(page, REPORT_ROUTES[0]!);

        const batchName = (
          await page.locator('.batches__list strong').first().textContent()
        )?.trim();
        expect(batchName).toBeTruthy();
        await waitForBatchSummaryScenario(page, scenario, batchName ?? '');
        await nextFrame(page);

        const geometry = await collectGeometryFindings(page);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();

        if (scenario === 'summary-loading') {
          expect(typeof mockState.releasePendingResponse).toBe('function');
        } else {
          expect(mockState.summaryResponses).toBe(1);
        }

        const report = {
          screenKey: 'E15',
          mode,
          scenario,
          viewport: VIEWPORT,
          geometry,
          axe: axe.violations.map((violation) => ({
            id: violation.id,
            impact: violation.impact ?? null,
            help: violation.help,
            nodeCount: violation.nodes.length,
          })),
          mockState,
        };
        await testInfo.attach(`report-E15-${mode}-${scenario}.json`, {
          body: JSON.stringify(report, null, 2),
          contentType: 'application/json',
        });
        await testInfo.attach(`screen-E15-${mode}-${scenario}.png`, {
          body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
          contentType: 'image/png',
        });

        if (scenario === 'summary-loading') {
          mockState.releasePendingResponse?.();
          await page.locator('aside.batches__summary dl').waitFor({ state: 'visible' });
          expect(mockState.summaryResponses).toBe(1);
        }
        expect(mockState.unmatchedRequests).toEqual([]);
      });
    }
  }
});
