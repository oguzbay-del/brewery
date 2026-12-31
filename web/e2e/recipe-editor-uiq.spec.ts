import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';
const base = `**/v1/workspaces/${workspaceId}`;

test('E02 calculated values follow the API and a 412 shows the differences', async ({ page }) => {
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
  await page.route(`${base}/recipes/${recipeId}`, (route) =>
    route.fulfill({
      json: {
        id: recipeId,
        name: 'House pale ale',
        draft_version_id: versionId,
        tag_ids: [],
        version: 1,
      },
    }),
  );
  await page.route(`${base}/recipes/${recipeId}/edit-session`, (route) =>
    route.fulfill({ json: { id: 'session' } }),
  );
  const draft = {
    id: versionId,
    recipe_id: recipeId,
    version: 3,
    version_number: 1,
    status: 'draft',
    kind: 'all_grain',
    batch_volume_l: 20,
    fermentables: [],
    hops: [],
    yeasts: [],
    miscs: [],
    water_additions: [],
  };
  await page.route(`${base}/recipes/${recipeId}/versions*`, (route) =>
    route.fulfill({ json: { items: [draft], next_cursor: null } }),
  );
  // These panels are not the subject of the test.
  await page.route(`${base}/recipes/${recipeId}/style-fit*`, (route) =>
    route.fulfill({ status: 404, json: { code: 'not_found' } }),
  );
  await page.route(`${base}/recipe-versions/${versionId}/cost*`, (route) =>
    route.fulfill({ status: 404, json: { code: 'not_found' } }),
  );
  let saves = 0;
  await page.route(`${base}/recipe-versions/${versionId}`, (route) => {
    const version = draft;
    if (route.request().method() !== 'PATCH') {
      return route.fulfill({ json: version, headers: { etag: '"3"' } });
    }
    saves += 1;
    if (saves === 1) return route.fulfill({ json: version, headers: { etag: '"4"' } });
    return route.fulfill({
      status: 412,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        code: 'version_mismatch',
        status: 412,
        current: {
          ...version,
          version: 5,
          batch_volume_l: 25,
          conflicting_fields: ['batch_volume_l'],
        },
      }),
    });
  });
  await page.route(`${base}/recipe-versions/${versionId}/calculate`, (route) =>
    route.fulfill({ json: { og_sg: saves === 0 ? 1.048 : 1.061 } }),
  );

  await page.goto(`/#/recipes/${recipeId}`);
  const calculate = page.getByRole('button', { name: 'Calculate', exact: true });
  await calculate.click();
  const result = page.getByRole('region', { name: /calculat/i }).last();
  await expect(result).toContainText('1.048');

  const volume = page.locator('input[name="batch_volume_l"]');
  await volume.fill('22');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(calculate).toBeEnabled();
  await calculate.click();
  await expect(result).toContainText('1.061');

  await volume.fill('24');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const differences = page.getByRole('table', { name: 'Differences from the current draft' });
  await expect(differences).toContainText('24');
  await expect(differences).toContainText('25');
});
