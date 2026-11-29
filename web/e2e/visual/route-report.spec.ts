import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './geometry';
import type { GeometryReport } from './geometry';
import {
  ROUTE_REPORT_ENV,
  applyPreferences,
  buildReportCells,
  installFixedClock,
  installRouteMocks,
  navigateToRoute,
  nextFrame,
  readPreferences,
  syncPreferenceControls,
  waitForRouteReady,
} from './route-fixtures';
import type { AppliedPreferences, ReportCell, RouteMockState } from './route-fixtures';

/**
 * Opt-in report matrix for the current product routes (UIQ-10B).
 *
 * Invocation:
 *   UIQ_ROUTE_REPORT=1 npx playwright test web/e2e/visual/route-report.spec.ts
 *
 * The suite is off by default. The regular e2e job does not run it and the
 * matrix does not block merge. Findings are attachments, not failures.
 */
const REPORT_ENABLED = process.env[ROUTE_REPORT_ENV] === '1';
const REPORT_TIMEOUT_MS = 90_000;
const CELLS = buildReportCells();

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodeCount: number;
}

interface CellReport {
  cell: ReportCell;
  heading: string;
  hash: string;
  preferences: AppliedPreferences;
  mockState: RouteMockState;
  geometry: GeometryReport;
  axe: {
    violationCount: number;
    violations: AxeViolation[];
  };
}

test.describe('UIQ-10B product route report', () => {
  test.skip(!REPORT_ENABLED, `Set ${ROUTE_REPORT_ENV}=1 to run the route report matrix.`);
  test.setTimeout(REPORT_TIMEOUT_MS);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

  for (const cell of CELLS) {
    test(`${cell.id} reports geometry and axe findings`, async ({ page }) => {
      await installFixedClock(page);
      await applyPreferences(page, cell.theme, cell.locale);
      const mockState = await installRouteMocks(page);

      await page.setViewportSize({ width: cell.viewport.width, height: cell.viewport.height });
      await navigateToRoute(page, cell.route);

      const controls = await syncPreferenceControls(page, cell.theme, cell.locale);
      await nextFrame(page);

      const ready = await waitForRouteReady(page, cell.route);
      const preferences = await readPreferences(page, controls);

      const geometry = await collectGeometryFindings(page);
      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();

      expect(ready.sectionVisible).toBe(true);
      expect(ready.hash).toBe(`#${cell.route.path}`);
      expect(ready.heading.length).toBeGreaterThan(0);
      expect(mockState.sessionResponses).toBeGreaterThan(0);
      expect(mockState.metaResponses).toBeGreaterThan(0);

      const violations: AxeViolation[] = axeResults.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact ?? null,
        help: violation.help,
        nodeCount: violation.nodes.length,
      }));

      const report: CellReport = {
        cell,
        heading: ready.heading,
        hash: ready.hash,
        preferences,
        mockState,
        geometry,
        axe: { violationCount: violations.length, violations },
      };

      await test.info().attach(`report-${cell.id}.json`, {
        body: JSON.stringify(report, null, 2),
        contentType: 'application/json',
      });

      if (geometry.findings.length > 0 || violations.length > 0) {
        const screenshot = await page.screenshot({ fullPage: true });
        await test.info().attach(`defects-${cell.id}.png`, {
          body: screenshot,
          contentType: 'image/png',
        });
      }
    });
  }
});
