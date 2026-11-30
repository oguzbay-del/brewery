import { expect, test } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';

// The route titles come from sozlesme/katalog/katalog.json:
// ui.nav.home = "Home" and ui.nav.settings = "Settings" (en).
const HOME_TITLE = 'Home';
const SETTINGS_TITLE = 'Settings';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/me/session', async (route) => {
    await route.fulfill({ json: { workspaces: [{ id: workspaceId }] } });
  });
  await page.route('**/v1/meta?*', async (route) => {
    await route.fulfill({
      json: {
        modules: [
          { id: 'core', enabled: true, read_only: false },
          { id: 'devices', enabled: true, read_only: false },
          { id: 'stock', enabled: true, read_only: false },
        ],
      },
    });
  });
});

test('an unknown hash route shows the home heading', async ({ page }) => {
  await page.goto('/#/unknown');
  await expect(page).toHaveURL(/#\/unknown$/);
  await expect(page.locator('h1#app-route-heading')).toHaveText(HOME_TITLE);
});

test('the settings hash route shows the settings heading', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.locator('h1#app-route-heading')).toHaveText(SETTINGS_TITLE);
});

test('browser back returns to the previous hash route', async ({ page }) => {
  await page.goto('/#/');
  await expect(page.locator('h1#app-route-heading')).toHaveText(HOME_TITLE);

  await page.goto('/#/settings');
  await expect(page.locator('h1#app-route-heading')).toHaveText(SETTINGS_TITLE);

  await page.goBack();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.locator('h1#app-route-heading')).toHaveText(HOME_TITLE);
});
