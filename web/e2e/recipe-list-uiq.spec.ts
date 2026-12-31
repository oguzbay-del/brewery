import { expect, test, type Page } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

async function mockApi(page: Page, names: string[]) {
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
  await page.route(`**/v1/workspaces/${workspaceId}/recipes?*`, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const items = names
      .filter((name) => name.toLowerCase().includes((query.get('q') ?? '').toLowerCase()))
      .filter((name) => query.get('favorite') !== 'true' || name.startsWith('House'))
      .map((name) => ({ id: name, name }));
    return route.fulfill({ json: { items, next_cursor: null } });
  });
}

test('E11 search and filter change the recipe list; the active batch is on top', async ({
  page,
}) => {
  await mockApi(page, ['House pale ale', 'Winter stout']);
  await page.route(`**/v1/workspaces/${workspaceId}/batches?*`, (route) =>
    route.fulfill({
      json: {
        items: [{ id: 'b1', code: 'B-0001', name: 'Spring saison', stage: 'fermenting' }],
        next_cursor: null,
      },
    }),
  );
  await page.goto('/#/recipes');
  await expect(page.getByRole('region', { name: 'Active batch' })).toContainText('Spring saison');
  await expect(page.getByRole('button', { name: 'Winter stout' })).toBeVisible();

  await page.getByRole('searchbox').fill('stout');
  await expect(page.getByRole('button', { name: 'House pale ale' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Winter stout' })).toBeVisible();

  await page.getByRole('searchbox').fill('');
  await page.getByRole('checkbox').check();
  await expect(page.getByRole('button', { name: 'Winter stout' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'House pale ale' })).toBeVisible();
});

test('E11 an empty workspace shows the empty state', async ({ page }) => {
  await mockApi(page, []);
  await page.goto('/#/recipes');
  await expect(page.getByText('No recipes', { exact: false })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Active batch' })).toHaveCount(0);
});
