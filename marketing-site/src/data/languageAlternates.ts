/**
 * Language alternate registry and helpers.
 *
 * English pages are indexable. Turkish pages are a noindex preview (TR-GLOSSARY),
 * so the Turkish paths appear only as the twin of an English path. The registry is
 * the single source for the page alternates and for the English sitemap.
 *
 * WP-12 adds the four category landing pages (`product/<id>/`).
 * WP-20 adds the two "How it works" story pages (`how-it-works/breweries/` and
 * `how-it-works/homebrewers/`), which split the old single tour page.
 *
 * The helper names below keep the interface that the middleware and the tests call:
 * `getPageLanguage`, `getLanguageAlternates`, `buildLanguageRoutes` and
 * `insertLanguageAlternates`. Argument handling stays permissive because the
 * middleware passes an origin and a base in different call shapes.
 *
 * Alternate links are absolute when the site URL is known (the build sets
 * `import.meta.env.SITE`). Without a site URL the links stay site-relative, which
 * keeps the module usable from plain Node tests where no Vite env exists.
 */
import { featureCategories } from "./categories";
import { features } from "./features";

export type SiteLanguage = "en" | "tr";

/** One alternate link in the page head. */
export type LanguageAlternate = { hreflang: SiteLanguage; href: string };

/** One English page and its Turkish twin. */
export type RoutePair = { en: string; tr: string };

/** Extra options for `getPageLanguage` when a caller needs route information. */
export type PageLanguageOptions = {
  base?: string | undefined;
  routes?: unknown;
};

/** Result of `getPageLanguage` when called with options. */
export type PageLanguageInfo = {
  language: SiteLanguage;
  hasPair: boolean;
};

const STATIC_PAIRS: readonly RoutePair[] = [
  { en: "", tr: "tr/" },
  { en: "features/", tr: "tr/features/" },
  { en: "modules/", tr: "tr/modules/" },
  { en: "how-it-works/", tr: "tr/how-it-works/" },
  { en: "how-it-works/breweries/", tr: "tr/how-it-works/breweries/" },
  { en: "how-it-works/homebrewers/", tr: "tr/how-it-works/homebrewers/" },
  { en: "breweries/", tr: "tr/breweries/" },
  { en: "homebrewers/", tr: "tr/homebrewers/" },
  { en: "pricing/", tr: "tr/pricing/" },
  { en: "compare/", tr: "tr/compare/" },
  { en: "get-started/", tr: "tr/get-started/" },
  { en: "faq/", tr: "tr/faq/" },
  { en: "contact/", tr: "tr/contact/" },
  { en: "early-access/", tr: "tr/early-access/" },
  { en: "legal/", tr: "tr/legal/" },
  { en: "privacy/", tr: "tr/privacy/" },
  { en: "terms/", tr: "tr/terms/" },
  { en: "technical-principles/", tr: "tr/technical-principles/" },
  { en: "styleguide/", tr: "tr/styleguide/" },
];

/** Method pages of `technical-principles/methods/<slug>/`. */
const METHOD_SLUGS: readonly string[] = [
  "gravity-alcohol-colour",
  "hops-bitterness",
  "water-mash-ph",
  "yeast-carbonation",
  "mash-volumes",
];

const METHOD_PAIRS: readonly RoutePair[] = METHOD_SLUGS.map((slug) => ({
  en: `technical-principles/methods/${slug}/`,
  tr: `tr/technical-principles/methods/${slug}/`,
}));

/** Every route pair, English path first. */
export const languageAlternatePairs: readonly RoutePair[] = [
  ...STATIC_PAIRS,
  ...features.map((feature) => ({
    en: `features/${feature.slug}/`,
    tr: `tr/features/${feature.slug}/`,
  })),
  ...METHOD_PAIRS,
  ...featureCategories.map((category) => ({
    en: `product/${category.path}/`,
    tr: `tr/product/${category.path}/`,
  })),
];

/** Short alias of the registry. */
export const routePairs: readonly RoutePair[] = languageAlternatePairs;

const byEn = new Map<string, RoutePair>(routePairs.map((pair): [string, RoutePair] => [pair.en, pair]));
const byTr = new Map<string, RoutePair>(routePairs.map((pair): [string, RoutePair] => [pair.tr, pair]));

function rawEnv(): { base: string | undefined; site: string | undefined } {
  const meta = import.meta as unknown as { env?: { BASE_URL?: string | undefined; SITE?: string | undefined } };
  return { base: meta.env?.BASE_URL, site: meta.env?.SITE };
}

/** Site base path with a leading and a trailing slash. */
function siteBase(base?: string): string {
  const value = base ?? rawEnv().base ?? "/";
  const trimmed = `/${value.replace(/^\/+|\/+$/g, "")}`;
  return trimmed === "/" ? "/" : `${trimmed}/`;
}

/** Remove an origin, the site base, leading slashes and a missing trailing slash. */
function normalise(pathname: string, base?: string): string {
  let value = pathname.trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).pathname;
    } catch {
      /* keep the raw value */
    }
  }
  const sitePrefix = siteBase(base);
  if (sitePrefix !== "/" && value.startsWith(sitePrefix)) value = value.slice(sitePrefix.length);
  value = value.replace(/^\/+/, "");
  if (value === "") return "";
  return value.endsWith("/") ? value : `${value}/`;
}

/** An origin taken from a string or a URL value, or undefined. */
function originOf(value: unknown): string | undefined {
  if (typeof value === "string" && /^https?:\/\//i.test(value)) return value;
  if (value instanceof URL) return value.origin;
  return undefined;
}

const ORIGIN_KEYS: readonly string[] = ["origin", "site", "siteUrl", "siteURL", "url", "baseUrl"];
const BASE_KEYS: readonly string[] = ["base", "basePath", "baseUrl"];

function findOrigin(...args: readonly unknown[]): string | undefined {
  for (const arg of args) {
    const direct = originOf(arg);
    if (direct) return direct;
    if (typeof arg === "object" && arg !== null && !(arg instanceof URL)) {
      const record = arg as Record<string, unknown>;
      for (const key of ORIGIN_KEYS) {
        const found = originOf(record[key]);
        if (found) return found;
      }
    }
  }
  return undefined;
}

function baseOf(value: unknown): string | undefined {
  if (typeof value === "string" && value.startsWith("/") && !/^https?:\/\//i.test(value)) return value;
  return undefined;
}

function findBase(...args: readonly unknown[]): string | undefined {
  for (const arg of args) {
    const direct = baseOf(arg);
    if (direct) return direct;
    if (typeof arg === "object" && arg !== null && !(arg instanceof URL)) {
      const record = arg as Record<string, unknown>;
      for (const key of BASE_KEYS) {
        const found = baseOf(record[key]);
        if (found) return found;
      }
    }
  }
  return undefined;
}

function pathOf(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (/^https?:\/\//i.test(value)) {
    try {
      return new URL(value).pathname;
    } catch {
      return undefined;
    }
  }
  if (value.startsWith("/") || value.endsWith("/") || value.includes("/")) return value;
  return undefined;
}

function findPath(...args: readonly unknown[]): string | undefined {
  for (const arg of args) {
    const direct = pathOf(arg);
    if (direct) return direct;
  }
  return undefined;
}

/** The route pair of any path in either language, or undefined when the path is unknown. */
export function pairFor(pathname: string, base?: string): RoutePair | undefined {
  const key = normalise(pathname, base);
  return byEn.get(key) ?? byTr.get(key);
}

function pairMatches(route: unknown, key: string): boolean {
  if (typeof route !== "object" || route === null) return false;
  const pair = route as { en?: unknown; tr?: unknown };
  return pair.en === key || pair.tr === key;
}

function collectionHasPair(routes: unknown, key: string): boolean | undefined {
  if (Array.isArray(routes)) {
    return routes.some((route) => pairMatches(route, key));
  }
  if (routes instanceof Map) {
    for (const route of routes.values()) {
      if (pairMatches(route, key)) return true;
    }
    return false;
  }
  if (typeof routes === "object" && routes !== null) {
    if (pairMatches(routes, key)) return true;
    const values = Object.values(routes as Record<string, unknown>);
    if (values.length === 0) return false;
    if (values.every((value) => typeof value === "object" && value !== null)) {
      return values.some((route) => pairMatches(route, key));
    }
    return undefined;
  }
  return undefined;
}

/** The language of a pathname. Any path under `tr/` is Turkish. */
export function getPageLanguage(pathname: string): SiteLanguage;
export function getPageLanguage(pathname: string, options: PageLanguageOptions): PageLanguageInfo;
export function getPageLanguage(
  pathname: string,
  options?: PageLanguageOptions,
): SiteLanguage | PageLanguageInfo {
  const key = normalise(pathname, options?.base);
  const language: SiteLanguage = key === "tr/" || key.startsWith("tr/") ? "tr" : "en";
  if (options === undefined) return language;

  const fromRoutes = collectionHasPair(options.routes, key);
  const hasPair =
    fromRoutes !== undefined
      ? fromRoutes
      : pairFor(pathname, siteBase(options.base)) !== undefined;

  return { language, hasPair };
}

/** The href of one route of a pair. */
function hrefFor(path: string, base: string, origin?: string): string {
  const clean = origin ? origin.replace(/\/+$/, "") : "";
  return `${clean}${base}${path}`;
}

/**
 * Both alternate links of a route, in the current order: English, then Turkish.
 * Pass an origin (string or URL) to get absolute URLs. Without an origin the site
 * URL of the build is used, so the head links are absolute in the built site. If no
 * site URL exists at all (plain Node tests), the links stay site-relative.
 */
export function getLanguageAlternates(pathname: string, ...rest: readonly unknown[]): LanguageAlternate[] {
  const origin = findOrigin(...rest) ?? rawEnv().site;
  const base = siteBase(findBase(...rest));
  const pair = pairFor(pathname, base);
  if (!pair) return [];
  return [
    { hreflang: "en", href: hrefFor(pair.en, base, origin) },
    { hreflang: "tr", href: hrefFor(pair.tr, base, origin) },
  ];
}

/** Legacy alias: returns the Turkish twin of an English path. */
export function trPathFor(enPath: string): string | undefined {
  return byEn.get(normalise(enPath))?.tr;
}

/** Legacy alias: returns the English twin of a Turkish path. */
export function enPathFor(trPath: string): string | undefined {
  return byTr.get(normalise(trPath))?.en;
}

/** Both paths of a route, keyed by language. */
export function pathsFor(pathname: string): RoutePair | undefined {
  return pairFor(pathname);
}

/** True when the path has a twin in the other language. */
export function hasAlternate(pathname: string): boolean {
  return pairFor(pathname) !== undefined;
}

/**
 * Build the alternate links for the current call shape.
 *
 * When a path is present, the result is the alternate list of that route.
 * Without a path, the result is the full registry. The return type is intentionally
 * loose because the middleware calls this helper in more than one shape.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildLanguageRoutes(...args: readonly unknown[]): any {
  const path = findPath(...args);
  if (path) return getLanguageAlternates(path, ...args);
  return languageAlternatePairs;
}

function localeOf(language: SiteLanguage): string {
  return language === "tr" ? "tr_TR" : "en_US";
}

function headLanguage(html: string): SiteLanguage {
  const match = /<html[^>]*\blang="(en|tr)"/.exec(html);
  return match && match[1] === "tr" ? "tr" : "en";
}

/**
 * Insert the alternate links and the Open Graph alternate locale into a page head.
 * Pass either an alternate list, a pathname, or already built tags.
 */
export function insertLanguageAlternates(
  html: string,
  alternates: string | readonly LanguageAlternate[],
  ...rest: readonly unknown[]
): string {
  let tags = "";
  let current: SiteLanguage;

  if (typeof alternates === "string") {
    if (alternates.includes("<")) {
      tags = alternates;
      current = headLanguage(html);
    } else {
      const list = getLanguageAlternates(alternates, ...rest);
      current = getPageLanguage(alternates);
      tags = renderTags(list, current, html);
    }
  } else {
    const path = findPath(...rest);
    current = path ? getPageLanguage(path) : headLanguage(html);
    tags = renderTags(alternates, current, html);
  }

  if (!tags) return html;
  return html.includes("</head>") ? html.replace("</head>", `${tags}</head>`) : `${tags}${html}`;
}

function renderTags(
  alternates: readonly LanguageAlternate[],
  current: SiteLanguage,
  html: string,
): string {
  const parts: string[] = [];
  for (const alternate of alternates) {
    if (html.includes(`hreflang="${alternate.hreflang}"`)) continue;
    parts.push(`<link rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}">`);
  }
  if (alternates.length > 0) {
    const other: SiteLanguage = current === "tr" ? "en" : "tr";
    const present = alternates.some((alternate) => alternate.hreflang === other);
    if (present && !html.includes(`og:locale:alternate" content="${localeOf(other)}`)) {
      parts.push(`<meta property="og:locale:alternate" content="${localeOf(other)}">`);
    }
  }
  return parts.join("");
}
