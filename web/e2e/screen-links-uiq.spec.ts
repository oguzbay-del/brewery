import { expect, test, type Page } from '@playwright/test';

const workspaceId = 'w1';
const recipeId = 'r1';
const batch = { id: 'b1', name: 'House IPA', code: 'B-0001', stage: 'brewing', version: 1 };

const answers: Record<string, unknown> = {
  '/v1/me/session': { workspaces: [{ id: workspaceId, permissions: [] }] },
  '/v1/meta': {
    modules: ['core', 'stock', 'production'].map((id) => ({ id, enabled: true, read_only: false })),
  },
  [`/v1/workspaces/${workspaceId}/recipes/${recipeId}`]: {
    id: recipeId,
    draft_version_id: null,
    approved_version_id: 'v1',
  },
  [`/v1/workspaces/${workspaceId}/recipes/${recipeId}/versions`]: {
    items: [{ id: 'v1', number: 1, status: 'approved' }],
    next_cursor: null,
  },
  [`/v1/workspaces/${workspaceId}/batches`]: { items: [batch], next_cursor: null },
  [`/v1/workspaces/${workspaceId}/batches/${batch.id}/summary`]: {
    plan: {},
    actual: {},
    steps: { done: 0, total: 0, items: [] },
  },
  [`/v1/workspaces/${workspaceId}/stock/totals`]: { items: [], warnings: [] },
  [`/v1/workspaces/${workspaceId}/stock/lots`]: {
    items: [{ id: 'lot-1', ingredient_name: 'Citra', lot_code: 'L1', quantity: 2, unit: 'kg' }],
    next_cursor: null,
  },
  [`/v1/workspaces/${workspaceId}/ingredients`]: { items: [], next_cursor: null },
  [`/v1/workspaces/${workspaceId}/mash-profiles`]: { items: [], next_cursor: null },
};

async function follow(page: Page, from: string, link: string, target: RegExp, heading: string) {
  await page.goto(`/${from}`);
  if (from === '#/batches') await page.getByRole('button', { name: batch.name }).click();
  const anchor = page.getByRole('link', { name: link, exact: true });
  expect((await anchor.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await anchor.click();
  await expect(page).toHaveURL(target);
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
}

test('each new link opens its screen', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 900 });
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/**', (route) => {
    const answer = answers[new URL(route.request().url()).pathname];
    return answer === undefined
      ? route.fulfill({ status: 403, json: { code: 'forbidden', status: 403 } })
      : route.fulfill({ json: answer });
  });

  const recipe = `#/recipes/${recipeId}`;
  await follow(page, recipe, 'Boil program', /#\/recipes\/v1\/boil$/, 'Boil program');
  await follow(page, recipe, 'Mash', /#\/recipes\/mash$/, 'Mash');
  await follow(page, '#/batches', 'Paper transfer', /#\/batches\/b1\/paper$/, 'Paper transfer');
  await follow(
    page,
    '#/batches',
    'Ingredient deviations',
    /#\/batches\/b1\/deviations$/,
    'Batch deviations',
  );
  await follow(
    page,
    '#/stock/inventory',
    'Trace lot L1',
    /#\/lots\/lot-1\/traceability\?name=L1$/,
    'Lot traceability',
  );
});
