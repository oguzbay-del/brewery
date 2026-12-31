import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

test('E01 the start options "existing recipe" and "import" make a draft', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/**', (route) =>
    route.fulfill({ json: { items: [], next_cursor: null } }),
  );
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { workspaces: [{ id: workspaceId }] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
  );
  let created: unknown;
  await page.route(`**/v1/workspaces/${workspaceId}/recipes`, (route) => {
    if (route.request().method() !== 'POST') {
      return route.fulfill({
        json: { items: [{ id: 'r1', name: 'Pale', tag_ids: [] }], next_cursor: null },
      });
    }
    created = route.request().postDataJSON();
    return route.fulfill({ status: 201, json: { id: 'r2', name: 'Pale (copy)' } });
  });

  await page.goto('/#/recipes/new');
  await page.getByRole('button', { name: 'Start from an existing recipe' }).click();
  await page.getByRole('button', { name: 'Copy Pale' }).click();
  await expect.poll(() => created).toMatchObject({ name: 'Pale (copy)' });
  // The next `goto` must wait for the new recipe screen (a lazy chunk).
  await expect(page.getByRole('heading', { name: 'Style ranges' })).toBeVisible();

  await page.goto('/#/recipes/new');
  await page.getByRole('link', { name: 'Import a recipe file' }).click();
  await expect(page).toHaveURL(/#\/import$/);
});
