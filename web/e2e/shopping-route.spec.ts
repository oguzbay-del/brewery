import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const shoppingPath = `**/v1/workspaces/${workspaceId}/shopping-list`;
const emptyPage = { items: [], next_cursor: null };
const shoppingPage = {
  ...emptyPage,
  items: [{ id: 'item-1', ingredient_name: 'Pilsner', quantity: 2, unit: 'kg', checked: false }],
};

async function mockWorkspace(page: Page, { enabled = true, readOnly = false } = {}) {
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { workspaces: [{ id: workspaceId }] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({ json: { modules: [{ id: 'stock', enabled, read_only: readOnly }] } }),
  );
}

test.use({ locale: 'en-US' });

test('Stock navigation opens the workspace shopping list and shows loading then empty', async ({
  page,
}) => {
  await mockWorkspace(page);
  let releaseResponse = () => {};
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  await page.route(shoppingPath, async (route) => {
    await responseGate;
    await route.fulfill({ json: emptyPage });
  });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Stock', exact: true }).click();
  await expect(page).toHaveURL(/#\/stock$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Stock' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Loading shopping list' })).toBeVisible();
  releaseResponse();
  await expect(page.getByText('The shopping list is empty.')).toBeVisible();
});

test('Stock reports read failure, retries, and distinguishes a forbidden response', async ({
  page,
}) => {
  await mockWorkspace(page);
  let requests = 0;
  await page.route(shoppingPath, (route) => {
    requests += 1;
    return route.fulfill({ status: requests === 1 ? 500 : 403, json: {} });
  });
  await page.goto('/#/stock');
  await expect(page.getByRole('alert')).toHaveText(/The shopping list could not be loaded/);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveText(/permission to view this shopping list/);
  expect(requests).toBe(2);
});

test('Stock module off keeps the list and API request out of the route', async ({ page }) => {
  await mockWorkspace(page, { enabled: false });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith('/shopping-list')) requests.push(request.url());
  });
  await page.goto('/#/stock');
  await expect(page.getByRole('heading', { name: /module is off/i })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Stock' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Shopping list' })).toHaveCount(0);
  expect(requests).toEqual([]);
});

for (const { theme, preference, colorScheme, locale, width } of [
  { theme: 'light', preference: 'light', colorScheme: 'light', locale: 'en', width: 1366 },
  { theme: 'dark', preference: 'dark', colorScheme: 'dark', locale: 'tr', width: 820 },
  {
    theme: 'contrast',
    preference: 'high-contrast',
    colorScheme: 'light',
    locale: 'tr',
    width: 320,
  },
  {
    theme: 'contrast-dark',
    preference: 'high-contrast',
    colorScheme: 'dark',
    locale: 'en',
    width: 320,
  },
] as const) {
  test(`read-only Stock is usable at ${width}px in ${theme} and ${locale}`, async ({ page }) => {
    await mockWorkspace(page, { readOnly: true });
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      ({ preference, locale }) => {
        localStorage.setItem('demleme.theme', preference);
        localStorage.setItem('demleme.locale', locale);
      },
      { preference, locale },
    );
    // A next cursor shows the pager.
    await page.route(`${shoppingPath}*`, (route) =>
      route.fulfill({ json: { ...shoppingPage, next_cursor: 'next' } }),
    );
    await page.goto('/#/stock');
    const region = page.getByRole('region', {
      name: locale === 'tr' ? 'Alışveriş listesi' : 'Shopping list',
    });
    await expect(region.getByText(/Pilsner: 2[\s\u00a0]kg/)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const pager = region.getByRole('button', {
      name: locale === 'tr' ? /^(Önceki|Sonraki)/ : /^(Previous|Next)/,
    });
    await expect(pager).toHaveCount(2);
    for (const button of await pager.all()) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    const geometry = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      viewport: document.documentElement.clientWidth,
    }));
    expect(geometry.scroll).toBeLessThanOrEqual(geometry.viewport);
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
}
