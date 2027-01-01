import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';

async function stubShell(page: Page) {
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({
      json: {
        workspaces: [{ id: workspaceId, mode: 'home', permissions: ['users.manage'] }],
      },
    }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
  );
  await page.route(`**/v1/workspaces/${workspaceId}/recipes/${recipeId}`, (route) =>
    route.fulfill({
      json: { id: recipeId, name: 'Pale Ale', draft_version_id: null, approved_version_id: null },
    }),
  );
  await page.route(new RegExp(`/recipes/${recipeId}/versions(\\?.*)?$`), (route) =>
    route.fulfill({ json: { items: [], next_cursor: null } }),
  );
}

test('T3.25 a new event shows in the bell without a reload', async ({ page }) => {
  await stubShell(page);
  let created = false;
  await page.route(`**/v1/workspaces/${workspaceId}/events`, (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      // The stream ends after each answer; the browser connects again after `retry`.
      body: created ? 'retry: 200\n\nevent: notification.created\ndata: {}\n\n' : 'retry: 200\n\n',
    }),
  );
  await page.route(`**/v1/workspaces/${workspaceId}/notifications?*`, (route) =>
    route.fulfill({
      json: {
        items: created
          ? [
              {
                id: '0192f1c0-7a3b-7000-8000-00000000000a',
                text_key: 'notification.alert.threshold',
                params: { rule_name: 'Too warm', value: 23.4, threshold: 22 },
                status: 'open',
                priority: 1,
                created_at: '2026-12-30T10:00:00Z',
              },
            ]
          : [],
        next_cursor: null,
      },
    }),
  );
  await page.goto(`/#/recipes/${recipeId}`);
  await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible();
  await page.evaluate(() => Object.assign(window, { sameDocument: true }));

  created = true;

  const bell = page.getByRole('button', { name: 'Notifications, 1 unread' });
  await expect(bell).toBeVisible();
  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  await bell.click();
  const popover = page.getByRole('dialog', { name: 'Notifications' });
  await expect(popover.getByText(/Too warm/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('.kit-popover').analyze();
  expect(axe.violations).toEqual([]);
});

test('T3.26 share a recipe from the recipe page', async ({ page }) => {
  await stubShell(page);
  let body: unknown;
  await page.route(`**/v1/workspaces/${workspaceId}/shares`, (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { email_sent: true } });
  });
  await page.goto(`/#/recipes/${recipeId}`);
  await page.getByRole('button', { name: 'Share recipe' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share recipe' });
  await dialog.getByLabel('E-mail address of your friend').fill('friend@example.com');
  const axe = await new AxeBuilder({ page }).include('.kit-dialog').analyze();
  expect(axe.violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Send invitation' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Invitation sent.');
  expect(body).toEqual({
    kind: 'recipe',
    id: recipeId,
    access: 'viewer',
    email: 'friend@example.com',
  });
});

test('T3.26 the invited user opens the shared recipe', async ({ page }) => {
  await stubShell(page);
  await page.route('**/v1/invitations/preview', (route) =>
    route.fulfill({
      json: {
        workspace_name: 'Home brewery',
        role_name: 'Viewer',
        status: 'pending',
        expires_at: '2027-01-06T10:00:00Z',
      },
    }),
  );
  await page.route('**/v1/invitations/accept', (route) =>
    route.fulfill({
      json: {
        workspace_id: workspaceId,
        member_id: 'm',
        role_id: 'r',
        scope_kind: 'recipe',
        scope_id: recipeId,
      },
    }),
  );
  await page.goto('/#/invite/token-1');
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await page.getByRole('button', { name: 'Open the shared recipe' }).click();
  await expect(page).toHaveURL(new RegExp(`#/recipes/${recipeId}$`));
  await expect(page.getByRole('heading', { name: 'Pale Ale' }).first()).toBeVisible();
});

const batchId = '0192f1c0-7a3b-7000-8000-000000000002';

/** The session of a friend: no permission in the workspace, only one share. */
async function stubFriend(page: Page, share: { kind: string; id: string; permissions: string[] }) {
  await stubShell(page);
  // The server refuses every route that is not a part of the share.
  await page.route(`**/v1/workspaces/${workspaceId}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const collection = share.kind === 'recipe' ? 'recipes' : 'batches';
    return pathname.includes(`/${collection}/${share.id}`)
      ? route.fallback()
      : route.fulfill({
          status: 403,
          contentType: 'application/problem+json',
          json: { type: '/errors/forbidden', title: 'Forbidden', status: 403, code: 'forbidden' },
        });
  });
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({
      json: { workspaces: [{ id: workspaceId, mode: 'home', permissions: [], shares: [share] }] },
    }),
  );
}

test('T3.26 the invited user opens the shared batch', async ({ page }) => {
  await stubFriend(page, { kind: 'batch', id: batchId, permissions: ['recipe.view'] });
  await page.route(`**/v1/workspaces/${workspaceId}/batches/${batchId}/summary`, (route) =>
    route.fulfill({
      json: {
        batch: { id: batchId, code: 'B-7', version: 1, tasting_note: 'Dry and bright' },
        plan: { volume_l: 20 },
        actual: { volume_l: 19 },
        steps: { done: 0, total: 0, items: [] },
      },
    }),
  );
  await page.route('**/v1/invitations/preview', (route) =>
    route.fulfill({
      json: {
        workspace_name: 'Home brewery',
        role_name: 'Viewer',
        status: 'pending',
        expires_at: '2027-01-06T10:00:00Z',
      },
    }),
  );
  await page.route('**/v1/invitations/accept', (route) =>
    route.fulfill({
      json: {
        workspace_id: workspaceId,
        member_id: 'm',
        role_id: 'r',
        scope_kind: 'batch',
        scope_id: batchId,
      },
    }),
  );
  await page.goto('/#/invite/token-1');
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await page.getByRole('button', { name: 'Open the shared batch' }).click();
  await expect(page).toHaveURL(new RegExp(`#/batches/${batchId}$`));
  await expect(page.getByText('Dry and bright').first()).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('.batches__summary-flow').analyze();
  expect(axe.violations).toEqual([]);
});

test('T3.26 an editor can start a draft of the shared recipe', async ({ page }) => {
  await stubFriend(page, {
    kind: 'recipe',
    id: recipeId,
    permissions: ['batch.record', 'recipe.edit', 'recipe.view'],
  });
  await page.goto(`/#/recipes/${recipeId}`);
  await expect(page.getByRole('button', { name: 'Start a new draft' })).toBeEnabled();
  await expect(page.getByRole('tab')).toHaveCount(1);
});
