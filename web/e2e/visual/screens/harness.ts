import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from '../geometry';
import { extraPrimaryActions } from '../primary-actions';
import { contractViolations } from './contract';
import { textOf, type Locale, type Text } from './text';

export type Mode = 'home' | 'business';
export type State = 'ready' | 'empty' | 'error';

export const WORKSPACE_ID = '0192f1c0-7a3b-7000-8000-0000000000aa';
export const WS = `/v1/workspaces/${WORKSPACE_ID}`;
export const AT = '2026-11-30T09:00:00.000Z';
export const STAMPS = { version: 1, created_at: AT, updated_at: AT };
/** A fixed, valid UUID for the number `value`. */
export const uid = (value: number): string =>
  `0192f1c0-7a3b-7000-8000-${String(value).padStart(12, '0')}`;

const PERMISSIONS = [
  'batch.record',
  'billing.manage',
  'container.status',
  'cost.view',
  'data.export',
  'recipe.approve',
  'recipe.edit',
  'recipe.view',
  'reports.export',
  'users.manage',
  'workspace.manage',
];
const MODULES = ['core', 'stock', 'production', 'team', 'devices'];

/** An error answer of the API (RFC 9457). */
export class Problem {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {}
}

/** Keys are `METHOD /path`. A value is a JSON body, a `Problem` or `undefined` for 204. */
export type Answers = Record<string, unknown>;

export interface Screen {
  key: `E${string}`;
  /** Hash path without `#`. */
  hash: string;
  /** Modes of the screen. The empty and error states use the first one. */
  modes: Mode[];
  answers: Answers;
  /** A heading that only this screen has. `null`: the shared state has no heading. */
  heading: Text | null;
  /** Texts that only the ready state of this screen shows. */
  see: Text[];
  /** Steps from the route to the screen, for example a row that opens a detail. */
  open?: (page: Page, locale: Locale) => Promise<void>;
  /**
   * `null`: the screen has no empty state. `heading`: the heading of the state when it is not the
   * heading of the ready state. `heading: null`: the state has none, so `see` names the screen.
   */
  empty: { answers: Answers; see: Text[]; heading?: Text | null } | null;
  /** The request that fails, and `heading` as for `empty`. `null`: the screen reads no data. */
  error: { request: string; see?: Text[]; heading?: Text | null } | null;
  /** Session and module overrides, for the shared states. */
  session?: Answers;
  /** The variant name when one screen has more than one ready state. */
  variant?: string;
  /** Extra permissions of the member for this screen. */
  permissions?: string[];
}

export interface Case {
  screen: Screen;
  state: State;
  mode: Mode;
  id: string;
}

export function buildCases(screens: readonly Screen[]): Case[] {
  return screens.flatMap((screen) => {
    const name = screen.variant ? `${screen.key}-${screen.variant}` : screen.key;
    const make = (state: State, mode: Mode): Case => ({
      screen,
      state,
      mode,
      id: `${name}__${mode}__${state}`,
    });
    const first = screen.modes[0] ?? 'home';
    return [
      ...screen.modes.map((mode) => make('ready', mode)),
      ...(screen.empty ? [make('empty', first)] : []),
      ...(screen.error ? [make('error', first)] : []),
    ];
  });
}

export interface Mock {
  requests: string[];
  unmatched: string[];
  violations: string[];
}

function sessionAnswers(mode: Mode, extra: string[] = []): Answers {
  return {
    'GET /v1/me/session': {
      session: {
        id: uid(1),
        client: 'web',
        csrf_token: 'token',
        created_at: AT,
        expires_at: '2027-01-30T09:00:00.000Z',
      },
      user: { id: uid(2), display_name: 'Deniz Brewer' },
      workspaces: [
        {
          id: WORKSPACE_ID,
          name: 'Riverside Brewing',
          mode,
          region: 'eu',
          status: 'active',
          permissions: [...PERMISSIONS, ...extra],
          shares: [],
        },
      ],
    },
    'GET /v1/meta': {
      modules: MODULES.map((id) => ({ id, enabled: true, read_only: false })),
    },
  };
}

/** The answers of the case: session, screen, and the changes of the state. */
export function caseAnswers({ screen, state, mode }: Case): Answers {
  return {
    ...sessionAnswers(mode, screen.permissions),
    ...screen.answers,
    ...screen.session,
    ...(state === 'empty' ? screen.empty?.answers : {}),
    ...(state === 'error' && screen.error
      ? { [screen.error.request]: new Problem(500, 'internal') }
      : {}),
  };
}

/**
 * E60: the "back to brew day" strip reads the brewing batches on each screen. Without a brewing
 * batch the strip stays off, so that it is not a finding of each screen.
 */
export function isBrewReturnRead(method: string, url: URL): boolean {
  return (
    method === 'GET' &&
    url.pathname === `${WS}/batches` &&
    url.searchParams.get('stage') === 'brewing' &&
    url.searchParams.get('sort') === '-id'
  );
}

/** Stubs the whole API. A request without an answer gets 404 and fails the test. */
export async function installScreenMocks(page: Page, current: Case): Promise<Mock> {
  const answers = caseAnswers(current);
  const mock: Mock = { requests: [], unmatched: [], violations: [] };

  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (isBrewReturnRead(request.method(), url)) {
      return route.fulfill({ json: { items: [], next_cursor: null } });
    }
    const key = `${request.method()} ${path}`;
    mock.requests.push(key);
    if (!(key in answers)) {
      // The shell reads the inbox for the bell and listens for live events on each screen.
      if (key === `GET ${WS}/notifications`) {
        return route.fulfill({ json: { items: [], next_cursor: null } });
      }
      if (key === `GET ${WS}/events`) {
        return route.fulfill({ contentType: 'text/event-stream', body: '' });
      }
      mock.unmatched.push(key);
      return route.fulfill({ status: 404, json: { code: 'not_found', status: 404 } });
    }
    const answer = answers[key];
    if (answer instanceof Problem) {
      return route.fulfill({
        status: answer.status,
        contentType: 'application/problem+json',
        body: JSON.stringify({
          code: answer.code,
          status: answer.status,
          title: answer.code,
          type: `/errors/${answer.code}`,
          request_id: uid(99),
        }),
      });
    }
    if (answer === undefined) return route.fulfill({ status: 204 });
    mock.violations.push(...contractViolations(request.method(), path, answer));
    return route.fulfill({ json: answer, headers: { etag: '"1"' } });
  });

  return mock;
}

const ERROR_TEXT = /could not|failed|error|yüklenemedi|başarısız|alınamadı|hata/i;
const RETRY_NAME = /try again|retry|yeniden dene|tekrar dene/i;

/** Fails when the screen of the case is not open: route, heading and state texts. */
export async function expectScreen(page: Page, current: Case, locale: Locale): Promise<void> {
  const { screen, state } = current;
  const main = page.getByRole('main').first();
  const own = state === 'ready' ? undefined : screen[state]?.heading;
  const heading = own === undefined ? screen.heading : own;
  if (heading !== null) {
    await expect(
      main.getByRole('heading', { name: textOf(heading, locale), exact: true }).first(),
    ).toBeVisible();
  }
  const see =
    state === 'ready'
      ? screen.see
      : state === 'empty'
        ? (screen.empty?.see ?? [])
        : (screen.error?.see ?? []);
  for (const text of see) {
    await expect(
      main.getByText(textOf(text, locale)).filter({ visible: true }).first(),
    ).toBeVisible();
  }
  if (state === 'error') {
    // Not each screen uses `role="alert"`, so an error text or a retry button also counts.
    const failure = main
      .getByRole('alert')
      .or(main.getByText(ERROR_TEXT))
      .or(main.getByRole('button', { name: RETRY_NAME }));
    await expect(failure.first()).toBeVisible();
  } else {
    await expect(main.getByRole('status').filter({ hasText: /…$/ })).toHaveCount(0);
  }
  if (screen.heading === null && state === 'ready') expect(see.length).toBeGreaterThan(0);
  expect(new URL(page.url()).hash).toBe(`#${screen.hash}`);
}

export const WIDTHS = [
  { width: 400, height: 900 },
  { width: 768, height: 1024 },
  { width: 1280, height: 900 },
] as const;
export interface Cell {
  width: number;
  height: number;
  theme: 'light' | 'dark';
}

/** The ready state: each width in each theme. */
export const FULL_CELLS: Cell[] = (['light', 'dark'] as const).flatMap((theme) =>
  WIDTHS.map((viewport) => ({ ...viewport, theme })),
);
/**
 * The empty and error states, and WebKit: the narrow width in light and the wide width in dark.
 * This keeps the added run time of the CI job below 10 minutes.
 */
export const SHORT_CELLS: Cell[] = [
  { width: 400, height: 900, theme: 'light' },
  { width: 1280, height: 900, theme: 'dark' },
];

export interface Finding {
  rule: string;
  element: string;
  cells: string[];
}

/** More than one primary action on the screen. This finding fails the report. */
export const ONE_PRIMARY_RULE = 'one-primary-action';

async function analyze(page: Page): Promise<{ rule: string; element: string }[]> {
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const lowTargets = await page
    .locator('main')
    .first()
    .locator('button, select, textarea, input, summary')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        // The label is the tap target of a checkbox or a radio button.
        const toggle = element.matches('[type="checkbox"], [type="radio"]');
        const target = toggle ? (element.closest('label') ?? element) : element;
        const box = target.getBoundingClientRect();
        if (box.width <= 1 || box.height === 0 || box.height >= 43.5) return [];
        const name = (target.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
        return [`${element.tagName.toLowerCase()}.${element.className} "${name}"`];
      }),
    );
  const primaries = await extraPrimaryActions(page);
  return [
    ...geometry.findings.map((finding) => ({
      rule: `geometry/${finding.category}`,
      element: `${finding.element?.selector ?? ''} "${finding.element?.text.slice(0, 60) ?? ''}"`,
    })),
    ...axe.violations.flatMap((violation) =>
      violation.nodes.map((node) => ({
        rule: `axe/${violation.id}`,
        element: `${node.target.join(' ')} ${node.html.slice(0, 120)}`,
      })),
    ),
    ...lowTargets.map((element) => ({ rule: 'tap-target-44px', element })),
    ...primaries.map((element) => ({ rule: ONE_PRIMARY_RULE, element })),
  ];
}

/** Geometry, axe, tap targets and primary actions on each width and theme. */
export async function reportCells(
  page: Page,
  testInfo: TestInfo,
  cells: readonly Cell[],
): Promise<Finding[]> {
  const found = new Map<string, Finding>();
  let shot = false;
  for (const { theme, ...viewport } of cells) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await page.setViewportSize(viewport);
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    const cell = `${viewport.width}/${theme}`;
    const results = await analyze(page);
    for (const { rule, element } of results) {
      const key = `${rule} ${element}`;
      const finding = found.get(key) ?? { rule, element, cells: [] };
      if (!finding.cells.includes(cell)) finding.cells.push(cell);
      found.set(key, finding);
    }
    if (results.length > 0 && !shot) {
      shot = true;
      await testInfo.attach('defect.png', {
        body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
        contentType: 'image/png',
      });
    }
  }
  return [...found.values()];
}
