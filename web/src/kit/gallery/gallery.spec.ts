import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const themes = ['light', 'dark', 'contrast', 'contrast-dark'] as const;
const themeLabels = {
  light: 'Açık / Light',
  dark: 'Koyu / Dark',
  contrast: 'Yüksek karşıtlık / High contrast',
  'contrast-dark': 'Koyu yüksek karşıtlık / Dark high contrast',
} as const;

for (const theme of themes) {
  test(`Kit gallery: ${theme}`, async ({ page }, testInfo) => {
    await page.goto('/kit.html');
    await expect(page.getByRole('heading', { level: 1, name: 'GRISTORA UI Kit' })).toBeVisible();
    await page.getByRole('button', { name: /Tema \/ Theme/ }).click();
    await page.getByRole('option', { name: themeLabels[theme] }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('[data-case]')).toHaveCount(5);
    const icons = page.getByRole('region', { name: 'İkonlar / Icons' });
    await expect(icons.getByRole('listitem')).toHaveCount(72);
    await expect(icons.getByRole('img', { name: 'Tank, 20 px' })).toBeVisible();
    await expect(icons.getByRole('button', { name: 'Tarif ara / Search recipes' })).toBeVisible();
    const typography = page.locator('[data-gallery="typography"]');
    await expect(typography.locator('[data-style]')).toHaveCount(6);
    await expect(typography.getByRole('gridcell', { name: '1,050' })).toBeVisible();
    await expect(typography.getByRole('gridcell', { name: '1.050' })).toBeVisible();
    await typography.screenshot({
      path: testInfo.outputPath(`typography-${theme}.png`),
      animations: 'disabled',
    });
    await page.screenshot({
      path: testInfo.outputPath(`kit-${theme}.png`),
      animations: 'disabled',
      caret: 'hide',
      fullPage: true,
    });
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(result.violations).toEqual([]);
  });
}

test('Kit controls support keyboard navigation and activation', async ({ page }) => {
  await page.goto('/kit.html');

  const theme = page.getByRole('button', { name: /Tema \/ Theme/ });
  await theme.focus();
  await page.keyboard.press('Tab');
  const primary = page.getByRole('button', { name: 'Kaydı doğrula / Validate record' });
  await expect(primary).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByText('Kayıt doğrulandı / Record validated')).toBeVisible();

  const toggle = page.getByRole('switch', {
    name: 'Bildirimleri etkinleştir / Enable notifications',
  });
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toBeChecked();

  await theme.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  const dialogTrigger = page.getByRole('button', {
    name: 'Arşivleme örneği / Confirmation example',
  });
  await dialogTrigger.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Partiyi arşivle? / Archive batch?' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(dialogTrigger).toBeFocused();
});

test('Kit form and navigation components pass axe, including open overlays', async ({ page }) => {
  await page.goto('/kit.html');
  await expect(
    page.getByRole('heading', {
      level: 2,
      name: 'Form ve gezinme bileşenleri / Form and navigation components',
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('tablist', { name: 'Parti bölümleri / Batch sections' }),
  ).toBeVisible();
  await expect(page.getByRole('grid', { name: 'Fermentörler / Fermenters' })).toBeVisible();
  const tags = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

  let result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);

  await page.getByRole('button', { name: 'Parti işlemleri / Batch actions' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Parti ayrıntısı / Batch details' }).click();
  await expect(page.getByRole('dialog', { name: 'Parti ayrıntısı / Batch details' })).toBeVisible();
  result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Maya listesini aç / Open yeast list' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  // React Aria hides the page behind the open list with aria-hidden but keeps it tabbable
  // while focus stays in the input; that rule is expected to fire only for this state.
  result = await new AxeBuilder({ page })
    .withTags(tags)
    .disableRules(['aria-hidden-focus'])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Takvimi aç / Open calendar' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('grid', { name: /./ }).first()).toBeVisible();
  result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Hedef sıcaklık / Target temperature' }).focus();
  await expect(page.getByRole('tooltip')).toBeVisible();
  result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(result.violations).toEqual([]);
});
