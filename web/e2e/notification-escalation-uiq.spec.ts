import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const memberId = '0192f1c0-7a3b-7000-8000-00000000aaaa';
const shiftId = '0192f1c0-7a3b-7000-8000-000000000011';
const ruleId = '0192f1c0-7a3b-7000-8000-000000000021';

const scenarios = [
  {
    locale: 'en',
    heading: 'Notification routing',
    editShifts: 'Edit shifts',
    shiftsForm: 'Edit shifts',
    saveShifts: 'Save shifts',
    end: 'End',
    endError: 'The end must differ from the start.',
    editChain: 'Edit escalation',
    addStep: 'Add step',
    saveChain: 'Save escalation',
    minutesError: 'Enter a whole number from 1 to 1440.',
  },
  {
    locale: 'tr',
    heading: 'Bildirim yönlendirme',
    editShifts: 'Vardiyaları düzenle',
    shiftsForm: 'Vardiyaları düzenle',
    saveShifts: 'Vardiyaları kaydet',
    end: 'Bitiş',
    endError: 'Bitiş, başlangıçtan farklı olmalı.',
    editChain: 'Yükseltmeyi düzenle',
    addStep: 'Basamak ekle',
    saveChain: 'Yükseltmeyi kaydet',
    minutesError: '1 ile 1440 arasında tam sayı gir.',
  },
] as const;

for (const scenario of scenarios) {
  for (const width of [400, 1280]) {
    test(`E57 edits shifts and escalation (${scenario.locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(
        (locale) => localStorage.setItem('demleme.locale', locale),
        scenario.locale,
      );
      await page.route('**/v1/me/session', (route) =>
        route.fulfill({
          json: {
            workspaces: [
              {
                id: workspaceId,
                mode: 'business',
                permissions: ['workspace.manage', 'batch.record', 'recipe.view'],
              },
            ],
          },
        }),
      );
      await page.route('**/v1/meta?*', (route) =>
        route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
      );
      const base = `**/v1/workspaces/${workspaceId}`;
      await page.route(`${base}/me/notification-preferences`, (route) =>
        route.fulfill({
          json: {
            timezone: 'Europe/London',
            push_enabled: true,
            email_enabled: false,
            daily_summary: true,
            summary_time: '17:30',
            quiet_start: '22:00',
            quiet_end: '07:00',
          },
        }),
      );
      await page.route(`${base}/members`, (route) =>
        route.fulfill({
          json: {
            items: [
              {
                id: memberId,
                user_id: 'user-1',
                status: 'active',
                assignments: [{ role_id: 'role-1' }],
              },
            ],
          },
        }),
      );
      await page.route(`${base}/roles`, (route) =>
        route.fulfill({
          json: { items: [{ id: 'role-1', name: 'Brewmaster', template_key: 'brewmaster' }] },
        }),
      );
      await page.route(`${base}/alert-rules`, (route) =>
        route.fulfill({
          json: [
            {
              id: ruleId,
              name: 'FV1 > 24 °C',
              priority: 1,
              version: 2,
              escalation: [
                { after_minutes: 10, notify: 'role', target_id: 'brewmaster', channel: 'push' },
                { after_minutes: 20, notify: 'group', target_id: shiftId, channel: 'email' },
              ],
            },
          ],
        }),
      );
      await page.route(`${base}/notification-shifts`, (route) => {
        if (route.request().method() === 'PUT') {
          return route.fulfill({
            status: 422,
            json: {
              type: '/errors/validation_failed',
              title: 'Validation failed',
              status: 422,
              code: 'validation_failed',
              request_id: 'request',
              errors: [{ field: '/shifts/0/end', code: 'invalid_value' }],
            },
          });
        }
        return route.fulfill({
          headers: { ETag: '"3"' },
          json: [
            {
              id: shiftId,
              name: 'Night',
              days: [1, 2, 3, 4, 5],
              start: '22:00',
              end: '06:00',
              timezone: 'Europe/London',
              member_ids: [memberId],
            },
          ],
        });
      });

      await page.goto('/#/settings/notifications');
      const screen = page.getByRole('region', { name: scenario.heading, exact: true });
      await screen.getByRole('button', { name: scenario.editShifts }).click();
      const shifts = screen.getByRole('form', { name: scenario.shiftsForm });
      await shifts.getByRole('button', { name: scenario.saveShifts }).click();
      await expect(shifts.getByText(scenario.endError)).toBeVisible();
      await expect(shifts.getByLabel(scenario.end, { exact: true })).toHaveAttribute(
        'aria-invalid',
        'true',
      );

      await screen.getByRole('button', { name: scenario.editChain }).click();
      const chain = screen.getByRole('form', { name: 'FV1 > 24 °C' });
      await chain.getByRole('button', { name: scenario.addStep }).click();
      await chain.getByRole('button', { name: scenario.saveChain }).click();
      await expect(chain.getByText(scenario.minutesError)).toBeVisible();

      // React Aria keeps a native select off screen for the browser autofill.
      await page.addStyleTag({
        content: '[data-testid="hidden-select-container"] { display: none !important; }',
      });
      const geometry = await collectGeometryFindings(page);
      const axe = await new AxeBuilder({ page })
        .include('.web06-screen')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const screenshot = testInfo.outputPath(`e57-${scenario.locale}-${width}.png`);
      await page.screenshot({ path: screenshot, fullPage: true, animations: 'disabled' });
      await testInfo.attach(`e57-${scenario.locale}-${width}.png`, {
        path: screenshot,
        contentType: 'image/png',
      });
      expect(geometry.findings).toEqual([]);
      expect(axe.violations).toEqual([]);
    });
  }
}
