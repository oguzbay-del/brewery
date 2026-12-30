import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('demleme.theme', 'light');
    const labels = {
      appName: 'GRISTORA',
      skipToContent: 'Skip to content',
      navigation: 'Primary navigation',
      home: 'Home',
      recipes: 'Recipes',
      batches: 'Batches',
      settings: 'Settings',
      theme: 'Theme',
      light: 'Light',
      dark: 'Dark',
      highContrast: 'High contrast',
    };
    const apply = (): boolean => {
      const root = document.getElementById('root');
      if (!root) return false;
      Object.assign(root.dataset, labels);
      return true;
    };
    if (!apply()) {
      const observer = new MutationObserver(() => {
        if (apply()) observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    }
  });
});

test('theme and skip link work', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Profile and preferences' }).click();
  const theme = page.getByRole('button', { name: /Theme$/ });
  const html = page.locator('html');
  await expect(theme).toBeVisible();
  const choose = async (name: string) => {
    await theme.click();
    await page.getByRole('option', { name, exact: true }).click();
  };

  await choose('Dark');
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await choose('High contrast');
  await expect(html).toHaveAttribute('data-theme-preference', 'high-contrast');
  await expect(html).toHaveAttribute('data-theme', /contrast/);

  await choose('Light');
  await expect(html).toHaveAttribute('data-theme', 'light');

  // Press on the select, because focus can still be moving back to it.
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await theme.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
});
