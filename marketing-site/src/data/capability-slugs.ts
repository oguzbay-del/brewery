/**
 * WP-11 capability slugs.
 *
 * DS v2 plan, section 4.3 moves each `sections[]` group of a feature onto a page of its own at
 * `/features/<feature-slug>/<capability-slug>/`. A group becomes a page only when it has at
 * least `CAPABILITY_MIN_ITEMS` items. Smaller groups stay as cards on the parent page, so the
 * site does not publish thin pages.
 *
 * One rule sets the slug: the heading text of the group, folded to lower case ASCII words.
 * The rule is pure. It holds no language and no page copy. So `./features.ts` and
 * `./features.tr.ts` can both call `capabilitySlugs()` with the English heading text and get
 * the same slug for the same group. One capability keeps one URL, and a `/tr/` link does not
 * break when the Turkish heading text changes.
 *
 * The two data files do not call this module yet. This file adds the rule, the path builder and
 * the parity checks only, so no page can link to a route that does not exist.
 *
 * Two checks guard the two languages. `assertParallelSections()` compares the shape of the two
 * group lists. `assertParallelCapabilities()` compares the slugs that the rule produced, so a
 * Turkish heading text cannot change a published URL.
 */

/** A group with fewer items stays on the parent page. DS v2 plan, section 4.3, rule 2. */
export const CAPABILITY_MIN_ITEMS = 3;

/** A URL segment holds lower case letters, digits and single hyphens. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Letters that the NFD step does not remove, and the ASCII letters that replace them. */
const FOLDED_LETTERS: Readonly<Record<string, string>> = {
  "ı": "i",
  "ß": "ss",
  "æ": "ae",
  "œ": "oe",
  "ø": "o",
  "đ": "d",
  "ð": "d",
  "ł": "l",
  "þ": "th",
};

/** Folded letters, in one character class for a single replace step. */
const FOLDED_PATTERN = /[ıßæœøđðłþ]/g;

/** Combining marks that the NFD step leaves behind. */
const COMBINING_MARKS = /[\u0300-\u036f]/g;

/** Runs of characters that are not a letter or a digit become one hyphen. */
const SEPARATORS = /[^a-z0-9]+/g;

/** Leading hyphens. */
const LEADING_HYPHENS = /^-+/;

/** Trailing hyphens. */
const TRAILING_HYPHENS = /-+$/;

function foldCharacter(character: string): string {
  const replacement: string | undefined = FOLDED_LETTERS[character];
  return replacement === undefined ? character : replacement;
}

function assertSegment(kind: string, value: string): void {
  if (!SLUG_PATTERN.test(value)) {
    throw new Error(`capability-slugs.ts: ${kind} "${value}" is not a URL segment.`);
  }
}

/**
 * Fold one heading text into a URL segment.
 *
 * Spaces and punctuation become one hyphen, so `Recipe design & management` becomes
 * `recipe-design-management`. The rule does not turn `&` into the word `and`, because that word
 * would depend on the language. Turkish letters fold too, so `Mayşe planı` becomes `mayse-plani`.
 * The result never starts or ends with a hyphen.
 */
export function slugify(value: string): string {
  const folded = value
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(FOLDED_PATTERN, foldCharacter);
  return folded.replace(SEPARATORS, "-").replace(LEADING_HYPHENS, "").replace(TRAILING_HYPHENS, "");
}

/** One `sections[]` group of a feature, reduced to what the slug rule needs. */
export type CapabilitySection = {
  /**
   * Heading text that sets the slug. Only this text sets the slug.
   *
   * Both language files must pass the English heading here, even when the page shows a Turkish
   * heading. This keeps one URL for one capability. Call `assertParallelCapabilities()` after
   * the two `capabilitySlugs()` calls to prove it.
   */
  heading: string;
  /** Number of items in the group. */
  itemCount: number;
};

/** One planned capability, in the order of the groups of the feature. */
export type Capability = {
  /** Heading text of the group. */
  heading: string;
  /** URL segment of the capability page. English and Turkish share this value. */
  slug: string;
  /** Number of items in the group. */
  itemCount: number;
  /** False when the group stays as a card on the parent feature page. */
  isPage: boolean;
};

/**
 * Plan the capabilities of one feature.
 *
 * The result keeps the order of the input. A heading that appears twice in one feature gets a
 * `-2`, `-3` suffix in list order, so adding a group at the end does not change a slug that is
 * already published. A heading that folds to an empty text stops the build with a clear
 * message, because a page cannot get an empty URL segment.
 */
export function capabilitySlugs(
  featureSlug: string,
  sections: readonly CapabilitySection[],
): readonly Capability[] {
  assertSegment("feature slug", featureSlug);
  const used = new Set<string>();

  return sections.map((section) => {
    const base = slugify(section.heading);
    if (base === "") {
      throw new Error(
        `capability-slugs.ts: the heading "${section.heading}" of feature "${featureSlug}" folds to an empty text. Use words in the heading.`,
      );
    }

    let slug = base;
    let suffix = 2;
    while (used.has(slug)) {
      slug = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(slug);

    return {
      heading: section.heading,
      slug,
      itemCount: section.itemCount,
      isPage: section.itemCount >= CAPABILITY_MIN_ITEMS,
    };
  });
}

/** The capabilities that get a page, in the order of the groups. */
export function capabilityPages(capabilities: readonly Capability[]): readonly Capability[] {
  return capabilities.filter((capability) => capability.isPage);
}

/** The groups that stay as cards on the parent feature page, in the order of the groups. */
export function inlineCapabilities(capabilities: readonly Capability[]): readonly Capability[] {
  return capabilities.filter((capability) => !capability.isPage);
}

/** Path of one capability page, without the site base path: `features/<feature>/<capability>/`. */
export function capabilityPath(featureSlug: string, slug: string): string {
  assertSegment("feature slug", featureSlug);
  assertSegment("capability slug", slug);
  return `features/${featureSlug}/${slug}/`;
}

/** True when the value can be used as a URL segment of a capability path. */
export function isCapabilitySegment(value: string): boolean {
  return SLUG_PATTERN.test(value);
}

/**
 * Check that the Turkish group list and the English group list have the same shape.
 *
 * Slugs come from the English headings, so the check compares the number of groups and the
 * number of items per group. The heading texts differ between the two languages on purpose.
 */
export function assertParallelSections(
  featureSlug: string,
  english: readonly CapabilitySection[],
  turkish: readonly CapabilitySection[],
): void {
  if (english.length !== turkish.length) {
    throw new Error(
      `capability-slugs.ts: feature "${featureSlug}" has ${english.length} English groups and ${turkish.length} Turkish groups.`,
    );
  }

  for (let index = 0; index < english.length; index += 1) {
    const englishSection = english[index];
    const turkishSection = turkish[index];
    if (englishSection && turkishSection && englishSection.itemCount !== turkishSection.itemCount) {
      throw new Error(
        `capability-slugs.ts: feature "${featureSlug}" group ${index + 1} has ${englishSection.itemCount} English items and ${turkishSection.itemCount} Turkish items.`,
      );
    }
  }
}

/**
 * Check that both languages planned the same capability URLs.
 *
 * Call this after two `capabilitySlugs()` calls, one per language file. It compares the slug of
 * every group, in order, and it compares the page or card decision. This is the check that
 * proves one capability keeps one URL when a Turkish heading text changes, or when the Turkish
 * file folds its own headings by mistake.
 */
export function assertParallelCapabilities(
  featureSlug: string,
  english: readonly Capability[],
  turkish: readonly Capability[],
): void {
  if (english.length !== turkish.length) {
    throw new Error(
      `capability-slugs.ts: feature "${featureSlug}" has ${english.length} English capabilities and ${turkish.length} Turkish capabilities.`,
    );
  }

  for (let index = 0; index < english.length; index += 1) {
    const englishCapability = english[index];
    const turkishCapability = turkish[index];
    if (!englishCapability || !turkishCapability) {
      continue;
    }

    if (englishCapability.slug !== turkishCapability.slug) {
      throw new Error(
        `capability-slugs.ts: feature "${featureSlug}" group ${index + 1} has the slug "${englishCapability.slug}" in English and "${turkishCapability.slug}" in Turkish. Pass the English heading to capabilitySlugs() in both language files.`,
      );
    }

    if (englishCapability.isPage !== turkishCapability.isPage) {
      throw new Error(
        `capability-slugs.ts: feature "${featureSlug}" group ${index + 1} is a page in one language and a card in the other. Check the item counts of the two group lists.`,
      );
    }
  }
}
