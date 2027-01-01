import { writeFile } from 'node:fs/promises';
import { test } from '@playwright/test';
import type { Page, Route, TestInfo } from '@playwright/test';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';

type Batch = components['schemas']['Batch'];
type BatchSummaryData = {
  batch?: { id: string; code: string };
  plan?: Record<string, unknown>;
  actual?: Record<string, unknown>;
  difference?: Record<string, unknown>;
  ingredients?: unknown[];
  steps?: { done: number; total: number; items: unknown[] };
  stage_events?: unknown[];
};

/** Opt-in environment variable for the route report matrix (UIQ-10C). */
export const ROUTE_REPORT_ENV = 'UIQ_ROUTE_REPORT';

/** Fixed clock for deterministic report runs. */
const FIXED_NOW_ISO = '2026-11-30T09:00:00.000Z';

export type ReportTheme = 'light' | 'dark' | 'contrast' | 'contrast-dark';

export type ReportLocale = 'tr' | 'en';

export type ReportMode = 'home' | 'business';

export type BatchReportScenario =
  | 'ready'
  | 'empty'
  | 'list-loading'
  | 'list-error'
  | 'list-permission'
  | 'summary-loading'
  | 'summary-error'
  | 'summary-permission'
  | 'module-off'
  | 'read-only';

export type ReportCellKind = 'matrix' | 'reflow';

export interface ReportViewport {
  label: string;
  width: number;
  height: number;
}

export interface ReportRoute {
  name: string;
  path: string;
  screenKeys: ['E11', 'E15'];
}

export interface ReportCell {
  id: string;
  kind: ReportCellKind;
  route: ReportRoute;
  mode: ReportMode;
  theme: ReportTheme;
  locale: ReportLocale;
  viewport: ReportViewport;
}

export interface PreferenceControls {
  theme: boolean;
  locale: boolean;
}

export interface AppliedPreferences {
  theme: string | null;
  lang: string | null;
  themeControl: boolean;
  localeControl: boolean;
}

export interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodeCount: number;
  nodes: {
    target: unknown[];
    html: string;
    impact: string | null;
    failureSummary: string | null;
  }[];
}

export interface RouteMockState {
  mode: ReportMode;
  scenario: BatchReportScenario;
  sessionResponses: number;
  metaResponses: number;
  batchListRequests: number;
  batchListResponses: number;
  summaryRequests: number;
  summaryResponses: number;
  unmatchedRequests: string[];
  releasePendingResponse?: () => void;
}

export interface RouteReady {
  heading: string;
  hash: string;
  sectionVisible: boolean;
  screenKey: 'E11';
}

export interface BatchSummaryReady {
  heading: string;
  screenKey: 'E15';
  values: string[];
}

export interface DefectCounts {
  geometryFindings: number;
  axeViolations: number;
}

export const REPORT_THEMES: ReportTheme[] = ['light', 'dark', 'contrast', 'contrast-dark'];

export const REPORT_LOCALES: ReportLocale[] = ['tr', 'en'];

export const REPORT_MODES: ReportMode[] = ['home', 'business'];

export const REPORT_ROUTES: ReportRoute[] = [
  { name: 'batches', path: '/batches', screenKeys: ['E11', 'E15'] },
];

export const REPORT_VIEWPORTS: ReportViewport[] = [
  { label: '820x1180', width: 820, height: 1180 },
  { label: '1180x820', width: 1180, height: 820 },
  { label: '1024x1366', width: 1024, height: 1366 },
  { label: '1366x1024', width: 1366, height: 1024 },
  { label: '1280x720', width: 1280, height: 720 },
  { label: '1920x1080', width: 1920, height: 1080 },
  { label: '2560x1440', width: 2560, height: 1440 },
];

export const REPORT_REFLOW_VIEWPORTS: ReportViewport[] = [
  { label: 'reflow-320x800', width: 320, height: 800 },
  { label: 'reflow-640x800', width: 640, height: 800 },
];

interface AxeResultsLike {
  violations: {
    id: string;
    impact?: string | null;
    help: string;
    nodes: {
      target: unknown[];
      html: string;
      impact?: string | null;
      failureSummary?: string;
    }[];
  }[];
}

export function summarizeAxeResults(results: AxeResultsLike): AxeViolation[] {
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact ?? null,
    help: violation.help,
    nodeCount: violation.nodes.length,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      html: node.html,
      impact: node.impact ?? null,
      failureSummary: node.failureSummary ?? null,
    })),
  }));
}

export function buildReportCells(): ReportCell[] {
  const cells: ReportCell[] = [];
  const collect = (kind: ReportCellKind, viewports: ReportViewport[]): void => {
    for (const viewport of viewports) {
      for (const theme of REPORT_THEMES) {
        for (const locale of REPORT_LOCALES) {
          for (const mode of REPORT_MODES) {
            for (const route of REPORT_ROUTES) {
              cells.push({
                id: [mode, route.name, viewport.label, theme, locale].join('__'),
                kind,
                route,
                mode,
                theme,
                locale,
                viewport,
              });
            }
          }
        }
      }
    }
  };

  collect('matrix', REPORT_VIEWPORTS);
  collect('reflow', REPORT_REFLOW_VIEWPORTS);
  return cells;
}

export async function installFixedClock(page: Page): Promise<void> {
  await page.addInitScript((nowIso: string) => {
    const fixedNow = new Date(nowIso).getTime();
    Date.now = () => fixedNow;
  }, FIXED_NOW_ISO);
}

/**
 * Applies the requested theme and locale before the app starts.
 *
 * The observed values are reported, so a mismatch is visible and not silent.
 */
export async function applyPreferences(
  page: Page,
  theme: ReportTheme,
  locale: ReportLocale,
): Promise<void> {
  await page.emulateMedia({
    colorScheme: theme === 'dark' || theme === 'contrast-dark' ? 'dark' : 'light',
  });
  await page.addInitScript(
    (values: { theme: string; locale: string }) => {
      const root = document.documentElement;
      if (root) {
        root.dataset.theme = values.theme;
        root.lang = values.locale;
      }
      try {
        window.localStorage.setItem(
          'demleme.theme',
          values.theme === 'contrast' || values.theme === 'contrast-dark'
            ? 'high-contrast'
            : values.theme,
        );
        window.localStorage.setItem('demleme.locale', values.locale);
      } catch {
        // Storage can be blocked. The document attributes remain the fallback.
      }
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          document.documentElement.dataset.theme = values.theme;
          document.documentElement.lang = values.locale;
        },
        { once: true },
      );
    },
    { theme, locale },
  );
}

export async function installRouteMocks(
  page: Page,
  options: { mode?: ReportMode; scenario?: BatchReportScenario } = {},
): Promise<RouteMockState> {
  const mode = options.mode ?? 'home';
  const scenario = options.scenario ?? 'ready';
  const fixture = BATCH_FIXTURES[mode];
  const batchBase = `/v1/workspaces/${fixture.workspaceId}/batches`;
  const state: RouteMockState = {
    mode,
    scenario,
    sessionResponses: 0,
    metaResponses: 0,
    batchListRequests: 0,
    batchListResponses: 0,
    summaryRequests: 0,
    summaryResponses: 0,
    unmatchedRequests: [],
  };

  await page.route('**/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());

    if (url.pathname === '/v1/me/session') {
      state.sessionResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ workspaces: [{ id: fixture.workspaceId }] }),
      });
      return;
    }

    if (url.pathname === '/v1/meta') {
      state.metaResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          modules: [
            {
              id: 'core',
              enabled: scenario !== 'module-off',
              read_only: scenario === 'read-only',
            },
            { id: 'recipes', enabled: true, read_only: false },
            { id: 'batches', enabled: true, read_only: false },
            { id: 'containers', enabled: true, read_only: false },
            { id: 'settings', enabled: true, read_only: false },
          ],
        }),
      });
      return;
    }

    // E60: the strip reads the brewing batches (newest first) on each screen. This request is not
    // the list of E11, so it does not count and is not held.
    if (
      url.pathname === batchBase &&
      route.request().method() === 'GET' &&
      url.searchParams.get('stage') === 'brewing' &&
      url.searchParams.get('sort') === '-id'
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: fixture.batches.filter((batch) => batch.stage === 'brewing'),
          next_cursor: null,
        }),
      });
      return;
    }

    if (url.pathname === batchBase && route.request().method() === 'GET') {
      state.batchListRequests += 1;
      if (scenario === 'list-loading') await holdResponse(state);
      state.batchListResponses += 1;
      if (scenario === 'list-permission') {
        await fulfillProblem(route, 403, 'forbidden');
      } else if (scenario === 'list-error') {
        await fulfillProblem(route, 500, 'internal');
      } else {
        const items = scenario === 'empty' ? [] : fixture.batches;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items, next_cursor: null }),
        });
      }
      return;
    }

    // E60: the "back to brew day" strip reads the steps of a brewing batch. Without steps no
    // brew day runs, so the strip stays off these screens.
    const isBrewingSteps = fixture.batches.some(
      (batch) => batch.stage === 'brewing' && url.pathname === `${batchBase}/${batch.id}/steps`,
    );
    if (isBrewingSteps && route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], next_cursor: null }),
      });
      return;
    }

    const summaryPrefix = `${batchBase}/${fixture.batches[0]?.id}/summary`;
    if (url.pathname === summaryPrefix && route.request().method() === 'GET') {
      state.summaryRequests += 1;
      if (scenario === 'summary-loading') await holdResponse(state);
      state.summaryResponses += 1;
      if (scenario === 'summary-permission') {
        await fulfillProblem(route, 403, 'forbidden');
      } else if (scenario === 'summary-error') {
        await fulfillProblem(route, 500, 'internal');
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(fixture.summary),
        });
      }
      return;
    }

    // The batch summary reads the tanks of today for a batch without a tank.
    if (url.pathname === `/v1/workspaces/${fixture.workspaceId}/tank-tour`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ date: url.searchParams.get('date'), items: [] }),
      });
      return;
    }

    // The batch summary lists the photos of the batch.
    if (url.pathname === `/v1/workspaces/${fixture.workspaceId}/attachments`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], next_cursor: null }),
      });
      return;
    }

    // The batch summary also reads the batch record (stage panel and tasting note).
    const batch = fixture.batches.find((item) => url.pathname === `${batchBase}/${item.id}`);
    if (batch && route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { ETag: `"${batch.version}"` },
        body: JSON.stringify(batch),
      });
      return;
    }

    // The actual amounts panel reads the recipe version and the recorded amounts of the batch.
    if (
      fixture.batches.some((item) => url.pathname === `${batchBase}/${item.id}/actuals`) &&
      route.request().method() === 'GET'
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
      return;
    }
    if (
      fixture.batches.some(
        (item) =>
          url.pathname ===
          `/v1/workspaces/${fixture.workspaceId}/recipe-versions/${item.recipe_version_id}`,
      ) &&
      route.request().method() === 'GET'
    ) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          fermentables: [],
          hops: [],
          yeasts: [],
          miscs: [],
          water_additions: [],
        }),
      });
      return;
    }

    // The shell reads the inbox for the bell and listens for live events.
    if (url.pathname === `/v1/workspaces/${fixture.workspaceId}/notifications`) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], next_cursor: null }),
      });
      return;
    }
    if (url.pathname === `/v1/workspaces/${fixture.workspaceId}/events`) {
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
      return;
    }

    state.unmatchedRequests.push(url.pathname);
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'not_found',
        status: 404,
        title: 'Not found',
        type: 'about:blank',
      }),
    });
  });

  return state;
}

function holdResponse(state: RouteMockState): Promise<void> {
  return new Promise((resolve) => {
    state.releasePendingResponse = resolve;
  });
}

async function fulfillProblem(route: Route, status: number, code: string): Promise<void> {
  await route.fulfill({
    status,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      code,
      request_id: '0192f1c0-7a3b-7000-8000-000000000099',
      status,
      title: status === 403 ? 'Forbidden' : 'Internal server error',
      type: `/errors/${code}`,
    }),
  });
}

export async function navigateToRoute(page: Page, route: ReportRoute): Promise<void> {
  await page.goto(`/#${route.path}`, { waitUntil: 'load' });
}

/**
 * Waits until the app used the route mocks.
 *
 * The report must not measure or audit an empty page. The loop stops after
 * `timeoutMs`. It does not use a fixed sleep, so a fast run stays fast.
 */
export async function waitForMockResponses(
  page: Page,
  state: RouteMockState,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (state.sessionResponses === 0 || state.metaResponses === 0) {
    if (Date.now() > deadline) {
      throw new Error(
        `Missing mock responses: session=${state.sessionResponses}, meta=${state.metaResponses}.`,
      );
    }

    await nextFrame(page);
  }
}

export async function syncPreferenceControls(
  page: Page,
  theme: ReportTheme,
  locale: ReportLocale,
): Promise<PreferenceControls> {
  const controls: PreferenceControls = { theme: false, locale: false };
  const selects = page.locator('select');
  const count = await selects.count();

  for (let index = 0; index < count; index += 1) {
    const select = selects.nth(index);
    const values = await select
      .locator('option')
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));

    if (!controls.theme && values.includes(theme)) {
      await select.selectOption(theme);
      controls.theme = true;
      continue;
    }

    if (!controls.locale && values.includes(locale)) {
      await select.selectOption(locale);
      controls.locale = true;
    }
  }

  return controls;
}

export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}

export async function waitForRouteReady(page: Page, route: ReportRoute): Promise<RouteReady> {
  await page.waitForFunction((path: string) => window.location.hash === `#${path}`, route.path);
  const section = page.locator('[data-testid="batch-list-screen"][data-state="ready"]');
  await section.waitFor({ state: 'visible' });
  await section.locator('.batches__list > li').first().waitFor({ state: 'visible' });
  const heading = (await section.locator('h1').textContent())?.trim() ?? '';
  const hash = await page.evaluate(() => window.location.hash);
  if (hash !== `#${route.path}`) {
    throw new Error(`Unexpected route hash: expected #${route.path}, received ${hash}.`);
  }
  return { heading, hash, sectionVisible: await section.isVisible(), screenKey: 'E11' };
}

export async function openBatchSummary(page: Page, batchName: string): Promise<BatchSummaryReady> {
  await page.locator('.batches__list > li button').filter({ hasText: batchName }).first().click();
  const summary = page.locator('aside.batches__summary');
  await summary.locator('dl').waitFor({ state: 'visible' });
  const heading = (await summary.locator('h2').textContent())?.trim() ?? '';
  const values = await summary.locator('dd').allTextContents();
  return { heading, screenKey: 'E15', values: values.map((value) => value.trim()) };
}

export async function waitForBatchListScenario(
  page: Page,
  scenario: BatchReportScenario,
): Promise<void> {
  if (scenario === 'module-off') {
    await page.locator('#module-upgrade-heading').waitFor({ state: 'visible' });
    return;
  }

  const screen = page.locator('[data-testid="batch-list-screen"]');
  await screen.waitFor({ state: 'visible' });

  if (scenario === 'list-loading') {
    await screen.locator('[role="status"]').waitFor({ state: 'visible' });
  } else if (scenario === 'list-error' || scenario === 'list-permission') {
    await screen.locator('[role="alert"]').waitFor({ state: 'visible' });
  } else {
    await page.locator('[data-testid="batch-list-screen"][data-state="ready"]').waitFor({
      state: 'visible',
    });
    if (scenario === 'empty') {
      await screen.locator('.batches__list').waitFor({ state: 'detached' });
      await screen.locator('.kit-state-view[data-kind="empty"]').waitFor({ state: 'visible' });
    } else {
      await screen.locator('.batches__list > li').first().waitFor({ state: 'visible' });
    }
  }
  if (scenario === 'read-only') {
    await page.locator('.module-gate .kit-callout').waitFor({ state: 'visible' });
  }
}

export async function waitForBatchSummaryScenario(
  page: Page,
  scenario: BatchReportScenario,
  batchName: string,
): Promise<void> {
  await page.locator('.batches__list > li button').filter({ hasText: batchName }).first().click();
  const summary = page.locator('aside.batches__summary');
  if (scenario === 'summary-loading') {
    await summary.locator('[role="status"]').waitFor({ state: 'visible' });
  } else if (scenario === 'summary-error' || scenario === 'summary-permission') {
    await summary.locator('[role="alert"]').waitFor({ state: 'visible' });
  } else {
    await summary.locator('dl').waitFor({ state: 'visible' });
  }
}

export async function readPreferences(
  page: Page,
  controls: PreferenceControls,
): Promise<AppliedPreferences> {
  const applied = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    lang: document.documentElement.lang.trim() === '' ? null : document.documentElement.lang,
  }));

  return { ...applied, themeControl: controls.theme, localeControl: controls.locale };
}

export async function attachJsonReport(
  testInfo: TestInfo,
  name: string,
  report: unknown,
): Promise<void> {
  const reportPath = testInfo.outputPath(name);
  await writeFile(reportPath, JSON.stringify(report, null, 2));
  await testInfo.attach(name, {
    path: reportPath,
    contentType: 'application/json',
  });
}

const BATCH_FIXTURES: Record<
  ReportMode,
  { workspaceId: string; batches: Batch[]; summary: BatchSummaryData }
> = {
  home: {
    workspaceId: '0192f1c0-7a3b-7000-8000-00000000000c',
    batches: [
      {
        id: '0192f1c0-7a3b-7000-8000-00000000000b',
        code: 'B-0001',
        name: 'House IPA',
        recipe_version_id: '0192f1c0-7a3b-7000-8000-000000000010',
        recipe_id: '0192f1c0-7a3b-7000-8000-000000000011',
        recipe_version_number: 1,
        stage: 'brewing',
        created_at: '2026-11-30T09:00:00.000Z',
        updated_at: '2026-11-30T09:00:00.000Z',
        version: 1,
        target_volume_l: 20,
        actual_volume_l: 19.5,
      },
      {
        id: '0192f1c0-7a3b-7000-8000-000000000012',
        code: 'B-0002',
        name: 'A Very Long Experimental West Coast IPA Batch Name',
        recipe_version_id: '0192f1c0-7a3b-7000-8000-000000000013',
        recipe_id: '0192f1c0-7a3b-7000-8000-000000000014',
        recipe_version_number: 2,
        stage: 'fermenting',
        created_at: '2026-11-29T09:00:00.000Z',
        updated_at: '2026-11-30T09:00:00.000Z',
        version: 1,
        target_volume_l: 20,
        actual_volume_l: null,
      },
    ],
    summary: {
      batch: { id: '0192f1c0-7a3b-7000-8000-00000000000b', code: 'B-0001' },
      plan: { og_sg: 1.055, fg_sg: 1.012, abv_pct: 5.6, volume_l: 20 },
      actual: { og_sg: 1.057, fg_sg: 1.011, abv_pct: null, volume_l: 19.5 },
      difference: { og_sg: 0.002, fg_sg: -0.001, abv_pct: null, volume_l: -0.5 },
      ingredients: [],
      steps: { total: 7, done: 1, items: [] },
      stage_events: [],
    },
  },
  business: {
    workspaceId: '0192f1c0-7a3b-7000-8000-000000000015',
    batches: [
      {
        id: '0192f1c0-7a3b-7000-8000-000000000016',
        code: 'B-0101',
        name: 'Tank 14 Pale Ale',
        recipe_version_id: '0192f1c0-7a3b-7000-8000-000000000017',
        recipe_id: '0192f1c0-7a3b-7000-8000-000000000018',
        recipe_version_number: 3,
        stage: 'conditioning',
        created_at: '2026-11-28T09:00:00.000Z',
        updated_at: '2026-11-30T09:00:00.000Z',
        version: 2,
        target_volume_l: 120,
        actual_volume_l: 118,
      },
      {
        id: '0192f1c0-7a3b-7000-8000-000000000019',
        code: 'B-0102',
        name: 'Tank 15 Hazy Pale Ale',
        recipe_version_id: '0192f1c0-7a3b-7000-8000-000000000020',
        recipe_id: '0192f1c0-7a3b-7000-8000-000000000021',
        recipe_version_number: 1,
        stage: 'fermenting',
        created_at: '2026-11-29T09:00:00.000Z',
        updated_at: '2026-11-30T09:00:00.000Z',
        version: 1,
        target_volume_l: 120,
        actual_volume_l: null,
      },
    ],
    summary: {
      batch: { id: '0192f1c0-7a3b-7000-8000-000000000016', code: 'B-0101' },
      plan: { og_sg: 1.052, fg_sg: 1.01, abv_pct: 5.5, volume_l: 120 },
      actual: { og_sg: 1.054, fg_sg: 1.011, abv_pct: null, volume_l: 118 },
      difference: { og_sg: 0.002, fg_sg: 0.001, abv_pct: null, volume_l: -2 },
      ingredients: [],
      steps: { total: 8, done: 5, items: [] },
      stage_events: [],
    },
  },
};

/**
 * Writes a full-page screenshot for a cell that has findings.
 *
 * The image is a test artifact, not a baseline. It is written only when the
 * cell has at least one geometry or axe finding, so clean cells stay small.
 */
export async function attachDefectScreenshot(
  page: Page,
  cell: ReportCell,
  counts: DefectCounts,
): Promise<boolean> {
  if (counts.geometryFindings === 0 && counts.axeViolations === 0) {
    return false;
  }

  const screenshot = await page.screenshot({ fullPage: true });
  await test.info().attach(`defects-${cell.id}.png`, {
    body: screenshot,
    contentType: 'image/png',
  });

  return true;
}
