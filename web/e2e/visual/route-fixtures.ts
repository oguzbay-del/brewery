import { test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

/** Opt-in environment variable for the route report matrix (UIQ-10B). */
export const ROUTE_REPORT_ENV = 'UIQ_ROUTE_REPORT';

/** Fixed clock for deterministic report runs. */
const FIXED_NOW_ISO = '2026-11-30T09:00:00.000Z';

const ROUTE_HEADING_ID = 'app-route-heading';

const WORKSPACE_ID = '0192f1c0-7a3b-7000-8000-00000000000c';

const SESSION_BODY = { workspaces: [{ id: WORKSPACE_ID }] };

const META_BODY = {
  modules: [
    { id: 'core', enabled: true, read_only: false },
    { id: 'recipes', enabled: true, read_only: false },
    { id: 'batches', enabled: true, read_only: false },
    { id: 'containers', enabled: true, read_only: false },
    { id: 'settings', enabled: true, read_only: false },
  ],
};

export type ReportTheme = 'light' | 'dark' | 'contrast' | 'contrast-dark';

export type ReportLocale = 'tr' | 'en';

export type ReportCellKind = 'matrix' | 'reflow';

export interface ReportViewport {
  label: string;
  width: number;
  height: number;
}

export interface ReportRoute {
  name: string;
  path: string;
  headingId: string;
}

export interface ReportCell {
  id: string;
  kind: ReportCellKind;
  route: ReportRoute;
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

export interface RouteMockState {
  sessionResponses: number;
  metaResponses: number;
  unmatchedRequests: string[];
}

export interface RouteReady {
  heading: string;
  hash: string;
  sectionVisible: boolean;
}

export interface DefectCounts {
  geometryFindings: number;
  axeViolations: number;
}

export const REPORT_THEMES: ReportTheme[] = ['light', 'dark', 'contrast', 'contrast-dark'];

export const REPORT_LOCALES: ReportLocale[] = ['tr', 'en'];

export const REPORT_ROUTES: ReportRoute[] = [
  { name: 'home', path: '/', headingId: ROUTE_HEADING_ID },
  { name: 'recipes', path: '/recipes', headingId: ROUTE_HEADING_ID },
  { name: 'batches', path: '/batches', headingId: ROUTE_HEADING_ID },
  { name: 'containers', path: '/containers', headingId: ROUTE_HEADING_ID },
  { name: 'settings', path: '/settings', headingId: ROUTE_HEADING_ID },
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

export function buildReportCells(): ReportCell[] {
  const cells: ReportCell[] = [];
  const collect = (kind: ReportCellKind, viewports: ReportViewport[]): void => {
    for (const viewport of viewports) {
      for (const theme of REPORT_THEMES) {
        for (const locale of REPORT_LOCALES) {
          for (const route of REPORT_ROUTES) {
            cells.push({
              id: [route.name, viewport.label, theme, locale].join('__'),
              kind,
              route,
              theme,
              locale,
              viewport,
            });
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
 * Assumption: the app reads `data-theme`, `lang` and the theme/locale keys in
 * localStorage. The header controls are synced after the load when they exist.
 * The observed values are reported, so a mismatch is visible and not silent.
 */
export async function applyPreferences(
  page: Page,
  theme: ReportTheme,
  locale: ReportLocale,
): Promise<void> {
  await page.addInitScript(
    (values: { theme: string; locale: string }) => {
      const root = document.documentElement;
      if (root) {
        root.dataset.theme = values.theme;
        root.lang = values.locale;
      }
      try {
        window.localStorage.setItem('theme', values.theme);
        window.localStorage.setItem('gristora.theme', values.theme);
        window.localStorage.setItem('locale', values.locale);
        window.localStorage.setItem('gristora.locale', values.locale);
      } catch {
        // Storage can be blocked. The document attributes remain the fallback.
      }
    },
    { theme, locale },
  );
}

export async function installRouteMocks(page: Page): Promise<RouteMockState> {
  const state: RouteMockState = {
    sessionResponses: 0,
    metaResponses: 0,
    unmatchedRequests: [],
  };

  await page.route('**/v1/**', async (route: Route) => {
    const url = new URL(route.request().url());

    if (url.pathname === '/v1/me/session') {
      state.sessionResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SESSION_BODY),
      });
      return;
    }

    if (url.pathname === '/v1/meta') {
      state.metaResponses += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(META_BODY),
      });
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
  // The batches route names its section with aria-label and does not expose the shared heading id.
  if (route.name === 'batches') {
    const batchSection = page.locator('section[aria-label]').first();
    await batchSection.waitFor({ state: 'visible' });
    const heading = ((await batchSection.getAttribute('aria-label')) ?? '').trim();
    const hash = await page.evaluate(() => window.location.hash);
    return { heading, hash, sectionVisible: await batchSection.isVisible() };
  }
  const section = page.locator(`section[aria-labelledby="${route.headingId}"]`);
  await section.waitFor({ state: 'visible' });
  await page.waitForFunction(
    (id: string) => (document.getElementById(id)?.textContent ?? '').trim().length > 0,
    route.headingId,
  );
  const heading = (await page.locator(`#${route.headingId}`).textContent())?.trim() ?? '';
  const hash = await page.evaluate(() => window.location.hash);
  return { heading, hash, sectionVisible: await section.isVisible() };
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
