// WP-20 — scroll story data helpers.
//
// The story copy already exists in src/data/productTour.ts, in English and in Turkish.
// This file only maps one tour step to the shape that src/components/ui/ScrollStory.astro
// reads. The two story pages hold no copy of their own, so no claim can drift between
// the English page, the Turkish page and the homepage.
//
// Screen titles, captions, sizes and frame labels stay in src/data/screenFrames.ts.

import type { TourLang, TourStep } from "./productTour";

export type ScrollStoryLang = TourLang;

export type ScrollStoryFocus = TourStep["focus"];

export interface ScrollStoryStep {
  /** Anchor id of one step. The index list links to it. */
  id: string;
  screen: TourStep["screen"];
  focus: ScrollStoryFocus;
  /** Link target without the base path, for example "features/brew-day/". */
  href: string;
  kicker: string;
  title: string;
  body: string;
  /** One line of the sample batch. It describes the scenario, not a capture. */
  sample?: string | undefined;
  linkLabel: string;
}

export interface ScrollStoryText {
  eyebrow: string;
  heading: string;
  /** One short phrase of `heading` that is rendered in <em>. It must be part of `heading`. */
  emphasis?: string | undefined;
  lead?: string | undefined;
  /** Accessible name of the step index list. */
  indexLabel: string;
  stepLabel: string;
  sampleLabel: string;
}

/** Map one language of the tour steps to the story shape. */
export function toStorySteps(steps: readonly TourStep[], lang: ScrollStoryLang): ScrollStoryStep[] {
  return steps.map((step) => {
    const copy = step[lang];
    const mapped: ScrollStoryStep = {
      id: step.id,
      screen: step.screen,
      focus: step.focus,
      href: step.href,
      kicker: copy.kicker,
      title: copy.title,
      body: copy.body,
      linkLabel: copy.link,
    };
    if (copy.sample !== undefined) mapped.sample = copy.sample;
    return mapped;
  });
}

/**
 * "01 · PROFESSIONAL BREWERIES" becomes "PROFESSIONAL BREWERIES".
 *
 * Each path now has its own page, so the old 01 / 02 marker is no longer a sequence
 * marker on a page (DS v2 section 6).
 */
export function stripStepIndex(value: string): string {
  return value.replace(/^\d{2}\s+·\s+/, "");
}
