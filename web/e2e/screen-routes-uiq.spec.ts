import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const vesselId = '0192f1c0-7a3b-7000-8000-000000000002';
const at = '2026-12-01T08:00:00Z';

const answers: Record<string, unknown> = {
  '/v1/me/session': {
    session: { csrf_token: 'token' },
    user: { id: 'u1' },
    workspaces: [
      {
        id: workspaceId,
        mode: 'business',
        permissions: ['billing.manage', 'container.status', 'reports.export'],
      },
    ],
  },
  '/v1/meta': {
    modules: [
      { id: 'core', enabled: true, read_only: false },
      { id: 'production', enabled: true, read_only: false },
    ],
  },
  [`/v1/workspaces/${workspaceId}/cip-runs`]: {
    items: [
      {
        id: 'c1',
        program: 'Caustic 2 %',
        started_at: at,
        ended_at: at,
        result: 'pass',
        target_ids: [vesselId],
        target_kind: 'vessel',
        created_by: 'u1',
        concentration: 2,
        temperature: 70,
      },
    ],
    next_cursor: null,
  },
  [`/v1/workspaces/${workspaceId}/vessels/${vesselId}`]: {
    id: vesselId,
    name: 'FV 1',
    code: 'FV-1',
    kind: 'fermenter',
    capacity_l: 1000,
    max_pressure_bar: 1,
    cleaning_status: 'clean',
    version: 2,
    created_at: at,
    updated_at: at,
  },
  [`/v1/workspaces/${workspaceId}/vessels/${vesselId}/history`]: {
    items: [
      { id: 'h1', record_version: 2, created_at: at, previous_value: { cleaning_status: 'dirty' } },
    ],
    next_cursor: null,
  },
  '/v1/billing': {
    subscription: {
      access: 'full',
      access_source: 'trial',
      trial_ends_at: '2027-01-01T08:00:00Z',
      subscriptions: [],
    },
    web_billing_available: true,
  },
  [`/v1/workspaces/${workspaceId}/dashboard-views`]: {
    views: [
      {
        id: 'd1',
        name: 'Brew day',
        scope: 'user',
        page: 'today',
        cards: [
          { card_type: 'tasks', position: 0, config: {} },
          { card_type: 'vessels', position: 1, config: {} },
        ],
        is_default: true,
        version: 1,
      },
    ],
  },
};

const routes = [
  { key: 'e22', hash: `/production/cip?vessel=${vesselId}`, ready: 'Caustic 2 %' },
  { key: 'e49', hash: `/vessels/${vesselId}`, ready: 'FV 1' },
  { key: 'e35', hash: '/settings/subscription', ready: { en: 'Trial end', tr: 'Deneme bitişi' } },
  { key: 'e56', hash: '/today/layout', ready: { en: 'Save view', tr: 'Görünümü kaydet' } },
] as const;

for (const route of routes) {
  for (const locale of ['en', 'tr'] as const) {
    for (const width of [400, 1280]) {
      test(`${route.key} renders in the shell (${locale}, ${width}px)`, async ({
        page,
      }, testInfo) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
        await page.route('**/v1/**', (request) => {
          const answer = answers[new URL(request.request().url()).pathname];
          return answer === undefined
            ? request.fulfill({ status: 404, json: { code: 'not_found' } })
            : request.fulfill({ json: answer });
        });
        await page.goto(`/#${route.hash}`);

        const main = page.getByRole('main');
        const ready = typeof route.ready === 'string' ? route.ready : route.ready[locale];
        await expect(main.getByText(ready, { exact: true }).first()).toBeVisible();

        // React Aria keeps a visually hidden native select for form autofill. The geometry
        // collector reads it as a visible control, so take it out of the layout first.
        await page.addStyleTag({
          content: '[data-testid="hidden-select-container"] { display: none !important; }',
        });
        const geometry = await collectGeometryFindings(page);
        const axe = await new AxeBuilder({ page })
          .include('main')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const body = await page.screenshot({
          fullPage: true,
          animations: 'disabled',
          path: testInfo.outputPath(`${route.key}-${locale}-${width}.png`),
        });
        await testInfo.attach(`${route.key}-${locale}-${width}.png`, {
          body,
          contentType: 'image/png',
        });
        expect.soft(geometry.findings).toEqual([]);
        expect.soft(axe.violations).toEqual([]);
      });
    }
  }
}
