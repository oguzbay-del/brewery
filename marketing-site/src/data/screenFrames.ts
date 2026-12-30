/**
 * Shared product screen frame copy and helpers (WP-08).
 *
 * `./productScreens.ts` owns the screen keys, the declared sizes and the bilingual
 * title and caption. This file owns the frame labels that every page repeats:
 * the concept chip, the Turkish interface chip, the full-size link and the
 * horizontal scroll hint. Page components read from here so one screen keeps
 * one title, one size, one caption and one set of labels on every page in
 * every language.
 *
 * All 16 concept captures show the Turkish interface (owner decision, #465).
 * Keep the same capture in both locales and label it. Do not fake an English screen.
 *
 * Rules for components (DS v2 section 2.8):
 *  - never give a screen a second size or a second caption of your own;
 *  - never cut a screen without the 48px bottom fade;
 *  - a wide screen is a scrollable detail view, not a shrunk screenshot.
 */
import { screens } from "./productScreens";

export type ScreenKey = keyof typeof screens;
export type ScreenLang = "en" | "tr";

/**
 * A screen wider than this value is shown as one horizontally scrollable detail
 * view on narrow screens. Wide captures are not legible at a fitted width.
 */
export const wideScreenThreshold = 1500;

export function isWideScreen(key: ScreenKey): boolean {
  return screens[key].width > wideScreenThreshold;
}

/** The visible title of a screen. It is also the alt text of the image. */
export function screenTitle(key: ScreenKey, lang: ScreenLang): string {
  return screens[key][lang][0];
}

/** The one-sentence caption that sits under the image. */
export function screenCaption(key: ScreenKey, lang: ScreenLang): string {
  return screens[key][lang][1];
}

/**
 * The one size of a screen. Components must not declare a width or a height of
 * their own, otherwise one capture gets two sizes on two pages.
 */
export function screenSize(key: ScreenKey): { width: number; height: number } {
  return { width: screens[key].width, height: screens[key].height };
}

/** Path of the capture without the site base URL. */
export function screenFile(key: ScreenKey): string {
  return `images/product/${key}.webp`;
}

/**
 * Full path of the capture. `base` must end with "/" (use `import.meta.env.BASE_URL`).
 * The full-size link and the image tag always use this one helper.
 */
export function screenSrc(key: ScreenKey, base: string): string {
  return `${base}${screenFile(key)}`;
}

export const screenFrame = {
  en: {
    concept: "Concept",
    turkishInterface: "Turkish interface",
    openFull: "Open full size",
    scrollHint: "Scroll the screen horizontally for details.",
    openFullLabel: (title: string) => `${title} · Open full size`,
    galleryEyebrow: "FROM THE PRODUCT DESIGN",
    galleryTitle: "The workflow on screen",
    galleryIntro: "Concept preview. These captures show the Turkish interface.",
    moreScreens: "More concept screens:",
  },
  tr: {
    concept: "Konsept",
    turkishInterface: "Türkçe arayüz",
    openFull: "Tam boy aç",
    scrollHint: "Ayrıntılar için ekranı yatay kaydırın.",
    openFullLabel: (title: string) => `${title} · Tam boy aç`,
    galleryEyebrow: "ÜRÜN TASARIMINDAN",
    galleryTitle: "Ekranlarda iş akışı",
    galleryIntro: "Konsept önizleme. Bu ekran görüntüleri Türkçe arayüzle çekildi.",
    moreScreens: "Diğer konsept ekranlar:",
  },
} as const;
