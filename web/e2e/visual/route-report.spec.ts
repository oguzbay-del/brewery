import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './geometry';
import type { GeometryReport } from './geometry';
import {
  ROUTE_REPORT_ENV,
  applyPreferences,
  attachDefectScreenshot,
  attachJsonReport,
  buildReportCells,
  installFixedClock,
  installRouteMocks,
  navigateToRoute,
  nextFrame,
  openBatchSummary,
  readPreferences,
  summarizeAxeResults,
  syncPreferenceControls,
  waitForMockResponses,
  waitForRouteReady,
} from './route-fixtures';
import type {
  AppliedPreferences,
  AxeViolation,
  BatchSummaryReady,
  DefectCounts,
  ReportCell,
  RouteMockState,
} from './route-fixtures';
import { BOTH_MODE_SCREENS, BUSINESS_ONLY_SCREENS, SCREEN_COVERAGE } from './screen-coverage';

/**
 * Opt-in report matrix for the current product screens (UIQ-10C).
 *
 * Invocation:
 *   UIQ_ROUTE_REPORT=1 npx playwright test web/e2e/visual/route-report.spec.ts
 *
 * The suite is off by default. Without the environment variable the describe
 * block registers no tests and writes the invocation to stdout, so the regular
 * e2e job keeps its runtime and stays non-blocking. Findings are attachments,
 * not baselines, and the report does not claim that a defect is fixed.
 */
const REPORT_ENABLED = process.env[ROUTE_REPORT_ENV] === '1';
const REPORT_TIMEOUT_MS = 90_000;
const CELLS = buildReportCells();
const REPORT_NOTICE = `[UIQ-10C] Screen report matrix is off. Set ${ROUTE_REPORT_ENV}=1.\n`;

interface CellReport {
  cell: ReportCell;
  list: {
    screenKey: 'E11';
    heading: string;
    hash: string;
    geometry: GeometryReport;
    axe: AxeViolation[];
  };
  summary: BatchSummaryReady & {
    geometry: GeometryReport;
    axe: AxeViolation[];
  };
  preferences: AppliedPreferences;
  mockState: RouteMockState;
}

async function analyzeScreen(page: Parameters<typeof collectGeometryFindings>[0]): Promise<{
  geometry: GeometryReport;
  violations: AxeViolation[];
}> {
  const geometry = await collectGeometryFindings(page);
  const axeResults = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();

  return {
    geometry,
    violations: summarizeAxeResults(axeResults),
  };
}

test.describe('UIQ-10C product screen report', () => {
  if (!REPORT_ENABLED) {
    process.stdout.write(REPORT_NOTICE);
    return;
  }

  test.setTimeout(REPORT_TIMEOUT_MS);
  test.use({ reducedMotion: 'reduce', deviceScaleFactor: 1 });

  for (const cell of CELLS) {
    test(`${cell.id} reports E11 and E15 geometry and axe findings`, async ({ page }, testInfo) => {
      await installFixedClock(page);
      await applyPreferences(page, cell.theme, cell.locale);
      const mockState = await installRouteMocks(page, { mode: cell.mode });

      await page.setViewportSize({ width: cell.viewport.width, height: cell.viewport.height });
      await navigateToRoute(page, cell.route);
      await waitForMockResponses(page, mockState);

      const controls = await syncPreferenceControls(page, cell.theme, cell.locale);
      await nextFrame(page);

      const listReady = await waitForRouteReady(page, cell.route);
      const listResults = await analyzeScreen(page);
      const listCounts: DefectCounts = {
        geometryFindings: listResults.geometry.findings.length,
        axeViolations: listResults.violations.length,
      };
      await attachDefectScreenshot(page, { ...cell, id: `${cell.id}__E11` }, listCounts);
      const batchName = (await page.locator('.batches__list strong').first().textContent())?.trim();
      expect(batchName).toBeTruthy();
      const summaryReady = await openBatchSummary(page, batchName ?? '');
      const summaryResults = await analyzeScreen(page);
      const preferences = await readPreferences(page, controls);
      const summaryCounts: DefectCounts = {
        geometryFindings: summaryResults.geometry.findings.length,
        axeViolations: summaryResults.violations.length,
      };

      const report: CellReport = {
        cell,
        list: {
          screenKey: listReady.screenKey,
          heading: listReady.heading,
          hash: listReady.hash,
          geometry: listResults.geometry,
          axe: listResults.violations,
        },
        summary: {
          ...summaryReady,
          geometry: summaryResults.geometry,
          axe: summaryResults.violations,
        },
        preferences,
        mockState,
      };

      await attachJsonReport(testInfo, `report-${cell.id}.json`, report);
      await attachDefectScreenshot(page, { ...cell, id: `${cell.id}__E15` }, summaryCounts);

      expect(listReady.sectionVisible).toBe(true);
      expect(listReady.hash).toBe(`#${cell.route.path}`);
      expect(listReady.heading.length).toBeGreaterThan(0);
      expect(listReady.screenKey).toBe('E11');
      expect(summaryReady.screenKey).toBe('E15');
      expect(summaryReady.heading.length).toBeGreaterThan(0);
      expect(summaryReady.values).toContain(cell.mode === 'home' ? '20' : '120');
      expect(summaryReady.values).toContain(cell.mode === 'home' ? '19.5' : '118');
      expect(mockState.sessionResponses).toBeGreaterThan(0);
      expect(mockState.metaResponses).toBeGreaterThan(0);
      expect(mockState.batchListRequests).toBeGreaterThan(0);
      expect(mockState.batchListResponses).toBeGreaterThan(0);
      expect(mockState.summaryRequests).toBeGreaterThan(0);
      expect(mockState.summaryResponses).toBeGreaterThan(0);
      expect(mockState.unmatchedRequests).toEqual([]);
      expect(preferences.theme).toBe(cell.theme);
      expect(preferences.lang).toBe(cell.locale);
    });
  }

  test('attaches the explicit E01-E64 applicable-screen coverage index', async ({
    browserName,
  }, testInfo) => {
    expect(['chromium', 'webkit']).toContain(browserName);
    expect(SCREEN_COVERAGE).toHaveLength(64);
    expect(new Set(SCREEN_COVERAGE.map((screen) => screen.screenKey)).size).toBe(64);
    expect(SCREEN_COVERAGE.map((screen) => screen.screenKey)).toEqual(
      Array.from({ length: 64 }, (_, index) => `E${String(index + 1).padStart(2, '0')}`),
    );
    expect(
      SCREEN_COVERAGE.filter((screen) => screen.status === 'reported').map(
        (screen) => screen.screenKey,
      ),
    ).toEqual(['E11', 'E15']);
    expect(SCREEN_COVERAGE.some((screen) => (screen.status as string) === 'missing')).toBe(false);
    expect(
      SCREEN_COVERAGE.every(
        (screen) =>
          screen.platform === 'web' &&
          typeof screen.apiStatus === 'string' &&
          screen.evidenceLink !== undefined,
      ),
    ).toBe(true);
    expect(SCREEN_COVERAGE.find((screen) => screen.screenKey === 'E37')?.status).toBe(
      'not-applicable',
    );
    expect(BOTH_MODE_SCREENS).toEqual([
      'E01',
      'E02',
      'E03',
      'E04',
      'E05',
      'E06',
      'E07',
      'E08',
      'E10',
      'E11',
      'E12',
      'E13',
      'E14',
      'E15',
      'E16',
      'E17',
      'E18',
      'E25',
      'E27',
      'E28',
      'E29',
      'E30',
      'E31',
      'E32',
      'E33',
      'E34',
      'E35',
      'E36',
      'E38',
      'E41',
      'E46',
      'E47',
      'E48',
      'E51',
      'E52',
      'E53',
      'E54',
      'E57',
      'E58',
      'E59',
      'E60',
      'E61',
      'E62',
      'E63',
      'E64',
    ]);
    expect(BUSINESS_ONLY_SCREENS).toEqual([
      'E09',
      'E19',
      'E20',
      'E21',
      'E22',
      'E23',
      'E24',
      'E26',
      'E39',
      'E40',
      'E42',
      'E43',
      'E44',
      'E45',
      'E49',
      'E50',
      'E55',
      'E56',
    ]);
    const report = {
      platform: 'web',
      reportModeOnly: true,
      screenCompleteClaim: false,
      screens: SCREEN_COVERAGE,
    };
    await attachJsonReport(testInfo, 'e01-e64-screen-coverage.json', report);
  });
});
