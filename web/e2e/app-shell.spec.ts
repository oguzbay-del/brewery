import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { REPORT_VIEWPORTS } from './visual/route-fixtures';

const viewports = [
  ...REPORT_VIEWPORTS,
  { label: '1440x900', width: 1440, height: 900 },
  { label: '768x1060', width: 768, height: 1060 },
  { label: '390x844', width: 390, height: 844 },
  { label: '320x800', width: 320, height: 800 },
];
const routes = [
  ['/', 'Home'],
  ['/recipes', 'Recipes'],
  ['/batches', 'Batches'],
  ['/containers', 'Kegs'],
  ['/settings', 'Settings'],
] as const;
const screenshotWidths = [820, 1180, 1920];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('demleme.locale', 'en');
    localStorage.setItem('demleme.theme', 'light');
  });
  await page.route('**/v1/me/session', (route) =>
    route.fulfill({ json: { workspaces: [{ id: '12345678-1234-4234-8234-123456789abc' }] } }),
  );
  await page.route('**/v1/meta?*', (route) =>
    route.fulfill({
      json: {
        modules: ['core', 'production'].map((id) => ({ id, enabled: true, read_only: false })),
      },
    }),
  );
  await page.route(
    /\/v1\/workspaces\/[^/]+\/(batches|containers|package-types|recipes|folders|tags)(\?.*)?$/,
    (route) => route.fulfill({ json: { items: [], next_cursor: null, status_counts: [] } }),
  );
});

for (const { label, width, height } of viewports) {
  for (const [path, title] of routes) {
    test(`${title} shell at ${label}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      await page.goto(`/#${path}`);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: title })).toBeVisible();
      if (path === '/batches' || path === '/containers') {
        await expect(main.getByRole('status')).toHaveCount(0);
      }
      const nav = page.getByRole('navigation', { name: 'Main navigation' });
      const aside = page.getByRole('complementary', { name: 'Inspector' });
      await expect(nav).toHaveCount(width < 740 ? 0 : 1);
      await expect(aside).toHaveCount(width < 1060 ? 0 : 1);

      const overflow = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        content:
          document.querySelector('main')!.scrollWidth - document.querySelector('main')!.clientWidth,
      }));
      expect(overflow).toEqual({ page: 0, content: 0 });
      const content = (await main.boundingBox())!;
      const sidebar = width >= 740 ? await nav.boundingBox() : null;
      const inspector = width >= 1060 ? await aside.boundingBox() : null;
      if (sidebar) expect(sidebar.x + sidebar.width).toBeLessThanOrEqual(content.x);
      if (inspector) expect(content.x + content.width).toBeLessThanOrEqual(inspector.x);

      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
      ).toEqual([]);
      if (path === '/' && screenshotWidths.includes(width)) {
        if (width < 1060) await page.getByRole('button', { name: 'Inspector' }).click();
        const screenshot = await page.screenshot({ animations: 'disabled', fullPage: true });
        await info.attach(`app-shell-${label}`, { body: screenshot, contentType: 'image/png' });
      }
    });
  }
}

test('compact and medium overlays support keyboard navigation and restore focus', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const navigation = page.getByRole('button', { name: 'Open navigation' });
  await navigation.focus();
  await page.keyboard.press('Enter');
  const sidebar = page.getByRole('dialog', { name: 'Main navigation' });
  await expect(sidebar).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(navigation).toBeFocused();

  await navigation.click();
  await sidebar.getByRole('link', { name: 'Recipes' }).click();
  await expect(page).toHaveURL(/#\/recipes$/);
  await expect(sidebar).toHaveCount(0);

  const inspector = page.getByRole('button', { name: 'Inspector' });
  await inspector.click();
  const sheet = page.getByRole('dialog', { name: 'Inspector' });
  await expect(sheet.getByText('Recipes')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(inspector).toBeFocused();

  await page.setViewportSize({ width: 1059, height: 850 });
  await inspector.click();
  await expect(sheet).toBeVisible();
  await page.setViewportSize({ width: 1060, height: 850 });
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: 'Inspector' })).toBeVisible();
  await page.setViewportSize({ width: 1059, height: 850 });
  await expect(inspector).toBeVisible();
  await expect(sheet).toHaveCount(0);

  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page).toHaveURL(/#\/recipes$/);
});
