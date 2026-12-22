import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const scopes = ['recipes:read', 'batches:read', 'calc', 'recipes:draft', 'costs:read'];
const view = {
  client: {
    client_id: 'https://agent.example/oauth/client.json',
    client_name: 'Example Agent',
    client_id_host: 'agent.example',
    redirect_host: 'agent.example',
    localhost_redirect: false,
    verified: false,
  },
  resource: 'https://api.example/mcp',
  requested_scopes: scopes.map((scope) => ({ scope, write: scope === 'recipes:draft' })),
  workspaces: [
    {
      id: workspaceId,
      name: 'Home cellar',
      mode: 'home',
      eligible: true,
      allowed_scopes: scopes,
      granted_scopes: [],
    },
    {
      id: '87654321-1234-4234-8234-123456789abc',
      name: 'Taproom',
      mode: 'business',
      eligible: false,
      ineligible_reason: 'mcp_disabled',
      allowed_scopes: scopes,
      granted_scopes: [],
    },
  ],
};

for (const theme of ['light', 'dark'] as const) {
  test(`consent page, ${theme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
    await page.route('**/v1/me/session', (route) =>
      route.fulfill({ json: { workspaces: [{ id: workspaceId }] } }),
    );
    await page.route('**/v1/meta?*', (route) => route.fulfill({ json: { modules: [] } }));
    await page.route('**/v1/me/oauth/requests/req-1', (route) => route.fulfill({ json: view }));
    let decision: unknown;
    await page.route('**/v1/me/oauth/requests/req-1/decision', (route) => {
      decision = route.request().postDataJSON();
      return route.fulfill({ json: { redirect_to: 'http://localhost:4173/#/done' } });
    });

    await page.goto('/oauth/consent?request=req-1');
    await expect(page).toHaveURL(/#\/oauth\/consent\/req-1$/);
    await expect(page.getByRole('heading', { name: 'Example Agent' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Home cellar' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Taproom' })).toBeDisabled();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);

    await page.getByRole('checkbox', { name: /Create and edit draft/ }).focus();
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Approve' }).click();
    await expect(page).toHaveURL(/#\/done$/);
    expect(decision).toEqual({
      decision: 'approve',
      workspace_id: workspaceId,
      scopes: ['recipes:read', 'batches:read', 'calc', 'recipes:draft'],
    });
  });
}
