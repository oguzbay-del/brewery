import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WORKSPACE = '12345678-1234-4234-8234-123456789abc';
const SECOND = '22345678-1234-4234-8234-123456789abc';
const session = { id: 's-1', client: 'web', csrf_token: 'csrf-1' };
const user = { id: 'u-1' };

async function noViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/**', (route) =>
    route.fulfill({ status: 404, json: { status: 404, code: 'not_found' } }),
  );
  await page.route(/\/v1\/workspaces\/[^/]+\/(recipes|folders|tags|containers)(\?.*)?$/, (route) =>
    route.fulfill({ json: { items: [], next_cursor: null, status_counts: [] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'core', enabled: true, read_only: false }] } }),
  );
});

for (const [provider, label] of [
  ['apple', 'Sign in with Apple'],
  ['google', 'Sign in with Google'],
] as const) {
  test(`${label} starts the redirect flow`, async ({ page }) => {
    await page.route('**/v1/me/session', (route) =>
      route.fulfill({ status: 401, json: { status: 401 } }),
    );
    await page.route('**/v1/auth/*/start?*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>provider</title>' }),
    );
    // A 401 on a route without its own check also opens sign-in.
    await page.goto('/#/settings/data');
    await expect(page).toHaveURL(/#\/signin$/);
    await noViolations(page);
    const request = page.waitForRequest(`**/v1/auth/${provider}/start?*`);
    await page.getByRole('link', { name: label }).click();
    const url = new URL((await request).url());
    expect(url.pathname).toBe(`/v1/auth/${provider}/start`);
    expect(url.searchParams.get('return_to')).toBe('/#/settings/data');
    expect(url.searchParams.get('remember')).toBe('true');
  });
}

test('a new user creates a workspace and one equipment profile', async ({ page }) => {
  const workspaces: { id: string; name: string; mode: string }[] = [];
  const equipment: { id: string; name: string }[] = [];
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { session, user, workspaces } }),
  );
  await page.route('**/v1/workspaces', (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ name: 'Home brewery', mode: 'home' });
    workspaces.push({ id: WORKSPACE, name: 'Home brewery', mode: 'home' });
    return route.fulfill({ status: 201, json: workspaces[0] });
  });
  await page.route('**/me/settings', (route) =>
    route.fulfill({ json: { settings: {}, version: 1 } }),
  );
  await page.route('**/equipment/wizard', (route) => {
    expect(route.request().headers()['x-csrf-token']).toBe('csrf-1');
    expect(route.request().postDataJSON()).toMatchObject({ method: 'all_grain' });
    equipment.push({ id: 'e-1', name: 'My kettle' });
    return route.fulfill({ status: 201, json: equipment[0] });
  });
  await page.route('**/equipment', (route) => route.fulfill({ json: { items: equipment } }));

  await page.goto('/');
  await page.getByLabel('Workspace name').fill('Home brewery');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Your equipment' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Units' })).toBeVisible();
  await noViolations(page);
  await page.getByRole('button', { name: 'Create equipment' }).click();
  await expect(page).toHaveURL(/#\/recipes$/);
  await expect(page.getByText('Loading modules')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Recipes' })).toHaveCount(1);
  expect(equipment).toHaveLength(1);
  await page.goto('/#/settings/equipment');
  // The item also holds the edit and delete buttons of the profile.
  const profiles = page.getByRole('main').getByRole('listitem');
  await expect(profiles).toHaveCount(1);
  await expect(profiles).toContainText('My kettle');
});

test('the profile menu switches the workspace and signs out', async ({ page }) => {
  let signedIn = true;
  await page.route('**/v1/me/session', (route) => {
    if (route.request().method() === 'DELETE') {
      signedIn = false;
      return route.fulfill({ status: 204 });
    }
    if (!signedIn) return route.fulfill({ status: 401, json: { status: 401 } });
    const workspaces = [
      { id: WORKSPACE, name: 'Home brewery', mode: 'home' },
      { id: SECOND, name: 'Brewpub', mode: 'business' },
    ];
    return route.fulfill({ json: { session, user, workspaces } });
  });

  await page.goto('/#/containers');
  await page.getByRole('button', { name: 'Profile' }).click();
  await page.getByRole('button', { name: /Workspace/ }).click();
  await page.getByRole('option', { name: 'Brewpub' }).click();
  await expect(page).toHaveURL(/#\/$/);
  expect(await page.evaluate(() => sessionStorage.getItem('gristora.workspace_id'))).toBe(SECOND);

  const signOut = page.getByRole('button', { name: 'Sign out' });
  if (!(await signOut.isVisible())) {
    await page.getByRole('button', { name: 'Profile' }).click();
  }
  await noViolations(page);
  await signOut.click();
  await expect(page.getByRole('heading', { name: 'Sign in with email' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('gristora.workspace_id'))).toBeNull();
  await page.getByRole('button', { name: 'Profile' }).click();
  await expect(signOut).toHaveCount(0);
});
