import type { Page } from '@playwright/test';

export type GalleryTheme = 'light' | 'dark' | 'contrast' | 'contrast-dark';

const THEME_LABELS: Record<GalleryTheme, string> = {
  light: 'Açık / Light',
  dark: 'Koyu / Dark',
  contrast: 'Yüksek karşıtlık / High contrast',
  'contrast-dark': 'Koyu yüksek karşıtlık / Dark high contrast',
};

/** The gallery theme control is a React Aria select button with an option list. */
export async function selectGalleryTheme(page: Page, theme: GalleryTheme): Promise<void> {
  await page.getByRole('button', { name: /Tema \/ Theme/ }).click();
  await page.getByRole('option', { name: THEME_LABELS[theme] }).click();
}
