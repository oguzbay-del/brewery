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
    const note = page.getByRole('textbox', { name: 'Partiye not / Batch note' });
    await expect(note).toHaveAttribute('aria-invalid', 'true');
    await expect(note).toHaveAccessibleDescription(
      'Ekipçe görülür. / Visible to the team. Not boş olamaz. / The note cannot be empty.',
    );
    const settings = page.getByRole('group', {
      name: 'Fermantasyon ayarları / Fermentation settings',
    });
    await expect(settings).toBeVisible();
    await expect(settings).toHaveAccessibleDescription(
      'Bu değerler partiye uygulanır. / These values apply to the batch.',
    );
    await expect(page.getByRole('rowheader', { name: 'FV1' })).toBeVisible();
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

test('Kit gallery navigation and form controls update their accessible state', async ({ page }) => {
  await page.goto('/kit.html');

  const tabs = page.getByRole('tablist', { name: 'Parti bölümleri / Batch sections' });
  const overview = tabs.getByRole('tab', { name: 'Özet / Overview' });
  const readings = tabs.getByRole('tab', { name: 'Ölçümler / Readings' });
  await expect(overview).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.getByRole('tab', { name: 'Notlar / Notes' })).toBeDisabled();
  await overview.focus();
  await page.keyboard.press('ArrowRight');
  await expect(readings).toBeFocused();
  await expect(readings).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveText('Ölçüm listesi / Reading list');

  const reminder = page.getByRole('checkbox', { name: 'Ölçüm hatırlatıcısı / Reading reminder' });
  await expect(reminder).toBeChecked();
  await reminder.focus();
  await page.keyboard.press('Space');
  await expect(reminder).not.toBeChecked();

  const selectRow = page.getByRole('checkbox', { name: /Satırı seç \/ Select row: FV1/ });
  const row = page.getByRole('row', { name: 'FV1' });
  await row.focus();
  await expect(row).toBeFocused();
  await page.keyboard.press('Space');
  await expect(selectRow).toBeChecked();
  await page.keyboard.press('Space');
  await expect(selectRow).not.toBeChecked();

  await page.getByRole('button', { name: 'Parti işlemleri / Batch actions' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Kilitli işlem / Locked action' }),
  ).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Dışa aktar / Export' }).click();
  await expect(page.getByText('Menü eylemi / Menu action: Dışa aktar / Export')).toBeVisible();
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
  await expect(page.getByRole('button', { name: 'Parti ayrıntısı / Batch details' })).toBeFocused();

  await page.getByRole('button', { name: 'Maya listesini aç / Open yeast list' }).click();
  await expect(page.getByRole('listbox')).toBeVisible();
  // React Aria temporarily hides the rest of the page while the list is open,
  // although Tab closes the list before moving focus back to those controls.
  result = await new AxeBuilder({ page })
    .withTags(tags)
    .disableRules(['aria-hidden-focus'])
    .analyze();
  expect(result.violations).toEqual([]);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(page.getByRole('spinbutton', { name: /month/i })).toBeFocused();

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
