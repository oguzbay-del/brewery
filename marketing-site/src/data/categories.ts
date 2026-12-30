/**
 * WP-11 product categories for the feature catalogue.
 *
 * The four categories are the columns of the product menu in the design system v2
 * information architecture (section 4.1). They are also the four planned category pages
 * at `/product/<id>/` (section 4.2).
 *
 * English and Turkish labels live in this one file. Both languages read the same four
 * categories, the same titles and the same URL slugs, so they cannot drift apart.
 *
 * The category pages are not built yet. Nothing links to `categoryPath()` until that work
 * lands, so no page can point at a route that does not exist.
 *
 * Capability pages live in `./capability-slugs.ts`, which sets one slug rule for both
 * languages. This file sets one category rule for both languages.
 */

/** The four product categories, in menu order. */
export type FeatureCategoryId =
  | "recipes-and-process"
  | "brewing-and-fermentation"
  | "brewery-operations"
  | "platform-and-data";

/** One string in the two site languages. */
export type CategoryCopy = { en: string; tr: string };

export type FeatureCategory = {
  id: FeatureCategoryId;
  /** URL segment of the category page, without the site base path. */
  path: string;
  title: CategoryCopy;
  summary: CategoryCopy;
};

export const featureCategories: readonly FeatureCategory[] = [
  {
    id: "recipes-and-process",
    path: "recipes-and-process",
    title: { en: "Recipes & process", tr: "Reçete ve proses" },
    summary: {
      en: "Recipe design, brewing calculations, and the water, mash and yeast plan.",
      tr: "Reçete tasarımı, bira hesaplamaları; su, mayşe ve maya planı.",
    },
  },
  {
    id: "brewing-and-fermentation",
    path: "brewing-and-fermentation",
    title: { en: "Brewing & fermentation", tr: "Bira üretimi ve fermantasyon" },
    summary: {
      en: "Brew day and production records, fermentation and batch tracking, equipment and calibration, and connected devices.",
      tr: "Demleme günü ve üretim kayıtları, fermantasyon ve parti takibi, ekipman ve kalibrasyon, bağlı cihazlar.",
    },
  },
  {
    id: "brewery-operations",
    path: "brewery-operations",
    title: { en: "Brewery operations", tr: "Üretim operasyonu" },
    summary: {
      en: "Planning and scheduling, production, stock, quality, packaging and compliance, and teams and notifications.",
      tr: "Planlama ve çizelgeleme, üretim, stok, kalite, paketleme ve uyumluluk; ekipler ve bildirimler.",
    },
  },
  {
    id: "platform-and-data",
    path: "platform-and-data",
    title: { en: "Platform & data", tr: "Platform ve veri" },
    summary: {
      en: "Reports and insights, imports and exports, agent connections, and platform, security and data ownership.",
      tr: "Raporlar ve içgörüler, içe ve dışa aktarma, ajan bağlantıları; platform, güvenlik ve veri sahipliği.",
    },
  },
];

/**
 * One category per feature slug. Keys are the feature slugs of `./features.ts` and
 * `./features.tr.ts`. This map is the single source of the taxonomy: a feature carries the
 * same category in both languages.
 */
export const featureCategory: Readonly<Record<string, FeatureCategoryId>> = {
  "recipe-design": "recipes-and-process",
  "brewing-calculations": "recipes-and-process",
  "water-mash-yeast": "recipes-and-process",
  "brew-day": "brewing-and-fermentation",
  "fermentation-monitoring": "brewing-and-fermentation",
  "equipment-calibration": "brewing-and-fermentation",
  "connected-devices": "brewing-and-fermentation",
  "planning-scheduling": "brewery-operations",
  "inventory-costing": "brewery-operations",
  "production-management": "brewery-operations",
  "quality-laboratory": "brewery-operations",
  "packaging-compliance": "brewery-operations",
  "team-notifications": "brewery-operations",
  "analytics-reports": "platform-and-data",
  "imports-exports-tools": "platform-and-data",
  "connect-your-ai-agent": "platform-and-data",
  "platform-security-data": "platform-and-data",
};

export type CategoryGroup<TFeature> = {
  category: FeatureCategory;
  features: readonly TFeature[];
};

/**
 * One feature with its category added.
 *
 * `./features.ts` and `./features.tr.ts` do not store a category. `withCategory()` adds the
 * value from `featureCategory`, so the taxonomy has one source and the two languages cannot
 * drift apart.
 */
export type Categorized<TFeature> = Omit<TFeature, "category"> & { category: FeatureCategoryId };

const categoriesById = new Map<FeatureCategoryId, FeatureCategory>(
  featureCategories.map(
    (category): readonly [FeatureCategoryId, FeatureCategory] => [category.id, category],
  ),
);

/** The category of one id. It throws when the id is not in `featureCategories`. */
export function categoryById(id: FeatureCategoryId): FeatureCategory {
  const category = categoriesById.get(id);
  if (!category) throw new Error(`categories.ts: unknown category "${id}"`);
  return category;
}

/**
 * The category id of one feature slug. It throws, so a feature that is missing from
 * `featureCategory` fails the build instead of dropping out of every category list.
 */
export function featureCategoryId(featureSlug: string): FeatureCategoryId {
  const id: FeatureCategoryId | undefined = featureCategory[featureSlug];
  if (!id) {
    throw new Error(
      `categories.ts: feature "${featureSlug}" has no category. Add the slug to featureCategory in src/data/categories.ts.`,
    );
  }
  return id;
}

/** The category of one feature slug. */
export function categoryByFeatureSlug(featureSlug: string): FeatureCategory {
  return categoryById(featureCategoryId(featureSlug));
}

/** Path of one category page, without the site base path: `product/<id>/`. */
export function categoryPath(id: FeatureCategoryId): string {
  return `product/${categoryById(id).path}/`;
}

/**
 * Add the category of one feature. The rest of the object stays as it is, in the same order.
 */
export function withCategory<TFeature extends { slug: string }>(feature: TFeature): Categorized<TFeature> {
  return { ...feature, category: featureCategoryId(feature.slug) };
}

/**
 * Add the category to a whole feature list. The input order stays as it is, so the English
 * list and the Turkish list stay parallel.
 */
export function withCategories<TFeature extends { slug: string }>(
  features: readonly TFeature[],
): readonly Categorized<TFeature>[] {
  return features.map((feature) => withCategory(feature));
}

/**
 * Group features by category. The category order stays as written above. The feature order
 * stays as the order of the input list, so English and Turkish lists stay parallel.
 *
 * Pass `withCategories(features)` when the feature objects do not carry a category yet.
 */
export function groupFeaturesByCategory<TFeature extends { slug: string; category: FeatureCategoryId }>(
  features: readonly TFeature[],
): readonly CategoryGroup<TFeature>[] {
  return featureCategories.map((category) => ({
    category,
    features: features.filter((feature) => feature.category === category.id),
  }));
}
