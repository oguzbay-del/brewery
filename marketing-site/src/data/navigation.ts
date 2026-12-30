/**
 * WP-10 navigation and sitemap data (owner decision D-02).
 *
 * The header menus, the compact mobile menu and the footer sitemap are all built from this
 * one file, so English and Turkish keep the same structure.
 *
 * Rules:
 * - `path` must be a route that the build produces. A planned page that is not built yet
 *   (a roadmap page, an About page, a calculation-methods index) is NOT listed here.
 *   D-06 is deferred, so no About link is added to the menu or the footer.
 * - Feature link labels are read from `features.ts` and `features.tr.ts`, so the two menus
 *   cannot drift from the feature pages.
 * - Turkish labels follow `TR-GLOSSARY.md`. This file adds no new feature, availability,
 *   plan or price claim.
 */

import { features } from "./features";
import { featuresTr } from "./features.tr";

export type NavigationLanguage = "en" | "tr";

/** Keys that mark the current navigation item. They match the SiteHeader `current` prop. */
export const NAV_IDS = [
  "product",
  "modules",
  "breweries",
  "homebrewers",
  "pricing",
  "how-it-works",
  "principles",
  "faq",
  "compare",
  "contact",
] as const;

export type NavId = (typeof NAV_IDS)[number];

export type NavLink = { path: string; label: string };

export type NavColumn = { title: string; links: readonly NavLink[] };

export type MegaMenuId = "product" | "resources";

export type MegaMenu = {
  id: MegaMenuId;
  /** Text on the disclosure trigger. */
  trigger: string;
  /** Accessible name of the link group inside the panel. */
  navLabel: string;
  /** "wide" is the four column product menu, "narrow" is the short resource menu. */
  width: "wide" | "narrow";
  columns: readonly NavColumn[];
  shortcuts: readonly NavLink[];
  /** Navigation ids whose pages live inside this menu. */
  covers: readonly NavId[];
};

export type PrimaryItem =
  | { kind: "menu"; menu: MegaMenu }
  | { kind: "link"; id: NavId; path: string; label: string };

export type MobileGroup = { id: string; label: string; links: readonly NavLink[] };

export type FooterGroup = { id: string; title: string; links: readonly NavLink[] };

export type FooterText = {
  tagline: string;
  madeFor: string;
  sitemapLabel: string;
};

/** Routes that are shared by the menus, the mobile menu and the footer. */
export const CORE_PATHS = {
  features: "features/",
  modules: "modules/",
  howItWorks: "how-it-works/",
  pricing: "pricing/",
  compare: "compare/",
  breweries: "breweries/",
  homebrewers: "homebrewers/",
  principles: "technical-principles/",
  faq: "faq/",
  contact: "contact/",
  earlyAccess: "early-access/",
  legal: "legal/",
  privacy: "privacy/",
  terms: "terms/",
} as const;

export type CoreKey = keyof typeof CORE_PATHS;

const CORE_LABELS: Record<NavigationLanguage, Record<CoreKey, string>> = {
  en: {
    features: "All features",
    modules: "Modules",
    howItWorks: "How it works",
    pricing: "Pricing",
    compare: "Compare paths",
    breweries: "Breweries",
    homebrewers: "Homebrewers",
    principles: "Technical principles",
    faq: "FAQ",
    contact: "Contact",
    earlyAccess: "Get early access",
    legal: "Legal and privacy",
    privacy: "App privacy",
    terms: "Terms of use",
  },
  tr: {
    features: "Tüm ürün özellikleri",
    modules: "Modüller",
    howItWorks: "Nasıl çalışır",
    pricing: "Fiyatlandırma",
    compare: "Karşılaştırma",
    breweries: "Bira üreticileri",
    homebrewers: "Ev biracıları",
    principles: "Teknik ilkeler",
    faq: "SSS",
    contact: "İletişim",
    earlyAccess: "Erken erişim",
    legal: "Yasal bilgiler ve gizlilik",
    privacy: "Uygulama gizliliği",
    terms: "Kullanım şartları",
  },
};

/** One shared route link with the label for the requested language. */
export function coreLink(lang: NavigationLanguage, key: CoreKey): NavLink {
  return { path: CORE_PATHS[key], label: CORE_LABELS[lang][key] };
}

type TitleSource = readonly { slug: string; title: string }[];

function titleMap(list: TitleSource, source: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of list) map.set(entry.slug, entry.title);
  if (map.size === 0) throw new Error(`navigation.ts: ${source} holds no features`);
  return map;
}

const FEATURE_TITLES: Record<NavigationLanguage, Map<string, string>> = {
  en: titleMap(features, "features.ts"),
  tr: titleMap(featuresTr, "features.tr.ts"),
};

function featureLinks(slugs: readonly string[], lang: NavigationLanguage): NavLink[] {
  const titles = FEATURE_TITLES[lang];
  return slugs.map((slug) => {
    const label = titles.get(slug);
    if (!label) throw new Error(`navigation.ts: no feature title for the slug "${slug}"`);
    return { path: `features/${slug}/`, label };
  });
}

/** The four product columns hold every feature of the catalogue, once each. */
const PRODUCT_COLUMNS = {
  recipes: ["recipe-design", "brewing-calculations", "water-mash-yeast"],
  brewing: ["brew-day", "fermentation-monitoring", "equipment-calibration", "connected-devices"],
  operations: [
    "planning-scheduling",
    "production-management",
    "inventory-costing",
    "quality-laboratory",
    "packaging-compliance",
    "team-notifications",
  ],
  platform: [
    "analytics-reports",
    "imports-exports-tools",
    "connect-your-ai-agent",
    "platform-security-data",
  ],
} as const;

type ProductColumnKey = keyof typeof PRODUCT_COLUMNS;

const PRODUCT_COLUMN_KEYS: readonly ProductColumnKey[] = [
  "recipes",
  "brewing",
  "operations",
  "platform",
];

const PRODUCT_COLUMN_TITLES: Record<NavigationLanguage, Record<ProductColumnKey, string>> = {
  en: {
    recipes: "Recipes & process",
    brewing: "Brewing & fermentation",
    operations: "Brewery operations",
    platform: "Platform & data",
  },
  tr: {
    recipes: "Reçete ve proses",
    brewing: "Bira üretimi ve fermantasyon",
    operations: "Üretim operasyonu",
    platform: "Platform ve veri",
  },
};

const TRIGGERS: Record<NavigationLanguage, Record<MegaMenuId, string>> = {
  en: { product: "Product", resources: "Resources" },
  tr: { product: "Ürün", resources: "Kaynaklar" },
};

const MENU_LABELS: Record<NavigationLanguage, string> = {
  en: " menu",
  tr: " menüsü",
};

const AUDIENCE_LABEL: Record<NavigationLanguage, string> = {
  en: "Who it\u2019s for",
  tr: "Kimler için?",
};

const PLANS_LABEL: Record<NavigationLanguage, string> = {
  en: "Plans and resources",
  tr: "Planlar ve kaynaklar",
};

const RESOURCE_COLUMN_TITLES: Record<NavigationLanguage, { guides: string; pages: string }> = {
  en: { guides: "Guides", pages: "Product pages" },
  tr: { guides: "Rehberler", pages: "Ürün sayfaları" },
};

type FooterGroupKey = "product" | "audience" | "resources" | "legal";

const FOOTER_TITLES: Record<NavigationLanguage, Record<FooterGroupKey, string>> = {
  en: { product: "Product", audience: "Who it\u2019s for", resources: "Resources", legal: "Legal" },
  tr: { product: "Ürün", audience: "Kimler için?", resources: "Kaynaklar", legal: "Yasal" },
};

/** The product mega menu, or the shorter resource menu. */
export function getMegaMenu(id: MegaMenuId, lang: NavigationLanguage): MegaMenu {
  const trigger = TRIGGERS[lang][id];

  if (id === "product") {
    return {
      id,
      trigger,
      navLabel: `${trigger}${MENU_LABELS[lang]}`,
      width: "wide",
      columns: PRODUCT_COLUMN_KEYS.map((key) => ({
        title: PRODUCT_COLUMN_TITLES[lang][key],
        links: featureLinks(PRODUCT_COLUMNS[key], lang),
      })),
      shortcuts: [
        coreLink(lang, "features"),
        coreLink(lang, "modules"),
        coreLink(lang, "howItWorks"),
      ],
      covers: ["product", "modules", "how-it-works"],
    };
  }

  return {
    id,
    trigger,
    navLabel: `${trigger}${MENU_LABELS[lang]}`,
    width: "narrow",
    columns: [
      {
        title: RESOURCE_COLUMN_TITLES[lang].guides,
        links: [coreLink(lang, "principles"), coreLink(lang, "faq")],
      },
      {
        title: RESOURCE_COLUMN_TITLES[lang].pages,
        links: [coreLink(lang, "features"), coreLink(lang, "modules"), coreLink(lang, "howItWorks")],
      },
    ],
    shortcuts: [coreLink(lang, "compare"), coreLink(lang, "contact")],
    covers: ["principles", "faq", "compare"],
  };
}

/** The primary CTA. It keeps the current target: no early access route exists yet. */
export function getHeaderCta(lang: NavigationLanguage): NavLink {
  return {
    path: CORE_PATHS.breweries,
    label: lang === "en" ? "Explore breweries" : "Bira üreticileri için",
  };
}

/** Header order: Product menu, Breweries, Homebrewers, Pricing, Resources menu. */
export function getPrimaryNav(lang: NavigationLanguage): readonly PrimaryItem[] {
  return [
    { kind: "menu", menu: getMegaMenu("product", lang) },
    { kind: "link", id: "breweries", ...coreLink(lang, "breweries") },
    { kind: "link", id: "homebrewers", ...coreLink(lang, "homebrewers") },
    { kind: "link", id: "pricing", ...coreLink(lang, "pricing") },
    { kind: "menu", menu: getMegaMenu("resources", lang) },
  ];
}

/** Compact menu groups. Every desktop link stays reachable without JavaScript. */
export function getMobileNav(lang: NavigationLanguage): readonly MobileGroup[] {
  const product = getMegaMenu("product", lang);
  return [
    {
      id: "product",
      label: product.trigger,
      links: [...product.columns.flatMap((column) => column.links), ...product.shortcuts],
    },
    {
      id: "audience",
      label: AUDIENCE_LABEL[lang],
      links: [coreLink(lang, "breweries"), coreLink(lang, "homebrewers")],
    },
    {
      id: "plans",
      label: PLANS_LABEL[lang],
      links: [
        coreLink(lang, "pricing"),
        coreLink(lang, "howItWorks"),
        coreLink(lang, "modules"),
        coreLink(lang, "principles"),
        coreLink(lang, "compare"),
        coreLink(lang, "faq"),
      ],
    },
  ];
}

/** Sitemap columns of the footer. There is no About column: D-06 is deferred. */
export function getFooterSitemap(lang: NavigationLanguage): readonly FooterGroup[] {
  const titles = FOOTER_TITLES[lang];
  return [
    {
      id: "product",
      title: titles.product,
      links: [
        coreLink(lang, "features"),
        coreLink(lang, "modules"),
        coreLink(lang, "howItWorks"),
        coreLink(lang, "pricing"),
      ],
    },
    {
      id: "audience",
      title: titles.audience,
      links: [coreLink(lang, "breweries"), coreLink(lang, "homebrewers"), coreLink(lang, "compare")],
    },
    {
      id: "resources",
      title: titles.resources,
      links: [coreLink(lang, "principles"), coreLink(lang, "faq"), coreLink(lang, "contact")],
    },
    {
      id: "legal",
      title: titles.legal,
      links: [coreLink(lang, "legal"), coreLink(lang, "privacy"), coreLink(lang, "terms")],
    },
  ];
}

export function getFooterText(lang: NavigationLanguage): FooterText {
  return {
    tagline:
      lang === "en"
        ? "Brewing software for professional breweries, with a separate Homebrewers path."
        : "Profesyonel bira üreticileri için bira üretim yazılımı; ev biracıları için ayrı bir yol.",
    madeFor: lang === "en" ? "Made for the craft of brewing." : "Bira yapma zanaatı için.",
    sitemapLabel: lang === "en" ? "Sitemap" : "Site haritası",
  };
}

/** "page" for the exact page, "location" for a section link. Keeps the previous behaviour. */
export function navState(pathname: string, root: string, path: string): "page" | "location" {
  return pathname === `${root}${path}` ? "page" : "location";
}
