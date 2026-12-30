import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

for (const theme of ['light', 'dark'] as const) {
  test(`workspace MCP switch, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
    await page.route('**/v1/me/session', (route) =>
      route.fulfill({
        json: {
          session: { csrf_token: 'csrf' },
          workspaces: [
            {
              id: workspaceId,
              name: 'Taproom',
              mode: 'business',
              permissions: ['workspace.manage'],
            },
          ],
        },
      }),
    );
    await page.route('**/v1/meta?*', (route) => route.fulfill({ json: { modules: [] } }));
    await page.route('**/v1/me/connected-apps', (route) =>
      route.fulfill({ json: { items: [], mcp_url: 'https://api.example/mcp' } }),
    );
    let change: unknown;
    await page.route(`**/v1/workspaces/${workspaceId}/mcp`, (route) => {
      const put = route.request().method() === 'PUT';
      if (put) change = route.request().postDataJSON();
      return route.fulfill({ json: { enabled: !put, revoked_grants: put ? 3 : 0 } });
    });

    await page.goto('/#/settings/connected-apps');
    const toggle = page.getByRole('switch', { name: 'Allow assistant access' });
    await expect(toggle).toBeChecked();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByText('Allow assistant access').click();
    const dialog = page.getByRole('dialog', { name: 'Turn off assistant access?' });
    await expect(dialog).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await dialog.getByRole('button', { name: 'Turn off' }).click();

    await expect(page.getByText('Connections removed: 3.')).toBeVisible();
    await expect(toggle).not.toBeChecked();
    expect(change).toEqual({ enabled: false });
  });
}
