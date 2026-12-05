import type { Locator, Page } from '@playwright/test';

export type GalleryTheme = 'light' | 'dark' | 'contrast' | 'contrast-dark';

const THEME_LABELS: Record<GalleryTheme, string> = {
  light: 'Açık / Light',
  dark: 'Koyu / Dark',
  contrast: 'Yüksek karşıtlık / High contrast',
  'contrast-dark': 'Koyu yüksek karşıtlık / Dark high contrast',
};

/**
 * The gallery theme control is a React Aria select. Its visible trigger is a
 * button and its native select has no accessible name, so selectOption on a
 * named combobox never resolves. Open the trigger and press the option.
 */
export function galleryThemeTrigger(page: Page): Locator {
  return page.getByRole('button', { name: /Tema \/ Theme/ });
}

export async function selectGalleryTheme(page: Page, theme: GalleryTheme): Promise<void> {
  await galleryThemeTrigger(page).click();
  await page.getByRole('option', { name: THEME_LABELS[theme], exact: true }).click();
}
