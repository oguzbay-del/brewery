import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const calendarId = '11111111-1111-4111-8111-111111111111';
const driveId = '22222222-2222-4222-8222-222222222222';

test('settings lists connected apps and removes one through the API', async ({ page }) => {
  const deletedPaths: string[] = [];
  let grants = [
    {
      id: calendarId,
      client_id: 'calendar-client',
      client_name: 'Calendar',
      workspace_id: workspaceId,
      workspace_name: 'Acme',
      scopes: ['read', 'write'],
      resource: 'https://api.example.test/mcp',
      created_at: '2026-11-01T09:00:00Z',
      last_used_at: '2026-11-30T08:15:00Z',
      logo_uri: null,
    },
    {
      id: driveId,
      client_id: 'drive-client',
      client_name: 'Drive',
      workspace_id: workspaceId,
      workspace_name: 'Acme',
      scopes: ['read'],
      resource: 'https://api.example.test/v1',
      created_at: '2026-11-02T09:00:00Z',
      last_used_at: null,
      logo_uri: null,
    },
  ];

  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/me/session', async (route) => {
    await route.fulfill({ json: { workspaces: [{ id: workspaceId }] } });
  });
  await page.route('**/v1/meta?*', async (route) => {
    await route.fulfill({
      json: { modules: [{ id: 'core', enabled: true, read_only: false }] },
    });
  });
  await page.route('**/v1/me/connected-apps', async (route) => {
    expect(route.request().method()).toBe('GET');
    await route.fulfill({ json: { items: grants } });
  });
  await page.route('**/v1/me/connected-apps/*', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    const grantId = decodeURIComponent(
      new URL(route.request().url()).pathname.split('/').pop() ?? '',
    );
    deletedPaths.push(grantId);
    grants = grants.filter((grant) => grant.id !== grantId);
    await route.fulfill({ status: 204, body: '' });
  });

  await page.goto('/#/settings');

  const section = page.locator('section[aria-labelledby="connected-apps-title"]');
  await expect(section.getByRole('heading', { name: 'Connected apps' })).toBeVisible();
  const rows = section.getByRole('row');
  await expect(rows).toHaveCount(3);

  const calendarRow = section.getByRole('row', { name: /Calendar/ });
  await expect(calendarRow).toContainText('Acme');
  await expect(calendarRow).toContainText('read, write');
  await expect(calendarRow).toContainText('2026');

  const driveRow = section.getByRole('row', { name: /Drive/ });
  await expect(driveRow).toContainText('read');
  await expect(driveRow).toContainText('Never used');

  await driveRow.getByRole('button', { name: 'Remove' }).click();
  await driveRow.getByRole('button', { name: 'Cancel' }).click();
  await expect(section.getByRole('row', { name: /Drive/ })).toHaveCount(1);

  await section.getByRole('row', { name: /Drive/ }).getByRole('button', { name: 'Remove' }).click();
  await section.getByRole('row', { name: /Drive/ }).getByRole('button', { name: 'Remove' }).click();

  await expect(section.getByRole('row', { name: /Drive/ })).toHaveCount(0);
  await expect(section.getByRole('row', { name: /Calendar/ })).toHaveCount(1);
  expect(deletedPaths).toEqual([driveId]);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
