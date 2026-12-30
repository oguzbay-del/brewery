/**
 * Coverage states for the module comparison table (WP-21).
 *
 * `./modules.ts` stores one raw value per workspace, for example "Included" or "—".
 * This file turns that raw value into the three things a page needs: a chip tone,
 * an icon and a label in each site language. A cell therefore never carries its
 * meaning on colour alone (DS v2 section 1).
 *
 * The icons resolve through `Icon.astro`: `check` and `timer` are files in
 * `public/icons/`, and `x` is an inline interface icon. The icon field is typed as
 * a plain string for that reason, so it does not use the `IconName` union.
 *
 * English and Turkish labels live in one record. The two pages cannot drift apart.
 */

/** The raw coverage values that `./modules.ts` may hold. */
export type CoverageValue = "Included" | "Simplified" | "Planned" | "Second release" | "—";

/** Chip tone of one coverage value. The value matches the `tone` prop of `Chip.astro`. */
export type CoverageTone = "neutral" | "amber" | "forest";

export type CoverageCopy = {
  tone: CoverageTone;
  /** Icon name, read by `Icon.astro`. */
  icon: string;
  en: string;
  tr: string;
};

/**
 * One entry per raw coverage value. "—" is shown as "Not included" so the cell
 * carries text and not only a dash.
 */
export const coverageCopy: Readonly<Record<CoverageValue, CoverageCopy>> = {
  Included: { tone: "forest", icon: "check", en: "Included", tr: "Dahil" },
  Simplified: { tone: "neutral", icon: "check", en: "Simplified", tr: "Sade kapsam" },
  Planned: { tone: "amber", icon: "timer", en: "Planned", tr: "Planlanan" },
  "Second release": { tone: "amber", icon: "timer", en: "Second release", tr: "İkinci sürüm" },
  "—": { tone: "neutral", icon: "x", en: "Not included", tr: "Dahil değil" },
};
