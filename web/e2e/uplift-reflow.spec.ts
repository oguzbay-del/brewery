import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectGeometryFindings } from './screen-geometry';

/**
 * UPLIFT-13 (#2177): a blocking check of the screens of the UI uplift. At 320 and 640 CSS px,
 * in Turkish (the longer texts) and English, a screen has no horizontal scroll, no overlap of
 * controls and no axe violation (WCAG 2.2 AA).
 */

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const widths = [320, 640];
const routes = ['/', '/settings', '/batches', '/production'];
const blocking = ['document-horizontal-overflow', 'interactive-overlap'];

async function mockApi(page: Page): Promise<void> {
  // Registered first, so that the specific routes below win.
  await page.route('**/v1/**', (route) =>
    route.fulfill({ json: { items: [], next_cursor: null, status_counts: [] } }),
  );
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({
      json: {
        workspaces: [
          { id: workspaceId, name: 'Uzun Adlı Deneme Bira Üretim Atölyesi', mode: 'business' },
        ],
      },
    }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({
      json: {
        modules: ['core', 'stock', 'production'].map((id) => ({
          id,
          enabled: true,
          read_only: false,
        })),
      },
    }),
  );
  await page.route('**/v1/workspaces/*/today*', (route) =>
    route.fulfill({
      json: {
        date: '2026-12-28',
        brew_days: [],
        active_batches: [],
        due_tasks: [],
        notifications: [],
        unread_notification_count: 0,
      },
    }),
  );
  await page.route('**/v1/workspaces/*/production/board', (route) =>
    route.fulfill({
      json: {
        columns: [
          {
            stage: 'fermenting',
            batches: [
              {
                batch_id: 'b1',
                recipe_name: 'Kavrulmuş Maltlı Uzun Adlı Kış Birası Denemesi',
                day: 5,
                next_step: 'dry_hop',
                due_at: '2026-12-29T09:00:00Z',
                last_reading_at: '2026-12-26T09:00:00Z',
                reading_stale: true,
                vessel: { id: 'v1', name: 'Fermentör 1' },
              },
            ],
          },
        ],
        unassigned_vessels: [{ id: 'v2', name: 'Parlak tank 2' }],
      },
    }),
  );
}

for (const locale of ['tr', 'en']) {
  for (const width of widths) {
    for (const path of routes) {
      test(`${path} reflows at ${width}px in ${locale}`, async ({ page }, info) => {
        await page.addInitScript((value) => {
          localStorage.setItem('demleme.locale', value);
          localStorage.setItem('demleme.theme', 'light');
        }, locale);
        await mockApi(page);
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/#${path}`);
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { level: 1 }).first()).toBeVisible();
        // Loading states end before the measurement.
        await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);

        const { findings } = await collectGeometryFindings(page);
        await info.attach('geometry', {
          body: JSON.stringify(findings, null, 2),
          contentType: 'application/json',
        });
        expect(findings.filter((finding) => blocking.includes(finding.category))).toEqual([]);

        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(
          violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
        ).toEqual([]);
      });
    }
  }
}
