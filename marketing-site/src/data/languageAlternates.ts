// hreflang alternates for the English and Turkish pages.
//
// Every English page lives at `<base><route>` and its Turkish pair at `<base>tr/<route>`.
// `getLanguageAlternates` derives the pair from the page path and only links a pair that
// really exists in the route table. A pair that breaks the path rule goes in
// `languagePairOverrides`. This file has no value imports, so the unit tests can load it
// directly with Node.

export type SiteLanguage = "en" | "tr";

export type LanguageAlternate = {
  hreflang: "en" | "tr" | "x-default";
  href: string;
};

export type LanguageRoutes = {
  en: ReadonlySet<string>;
  tr: ReadonlySet<string>;
};

/** Static routes without the base path. "" is the home page; every other route ends in "/". */
export const staticEnglishRoutes = [
  "",
  "homebrewers/",
  "breweries/",
  "how-it-works/",
  "technical-principles/",
  "faq/",
  "pricing/",
  "get-started/",
  "compare/",
  "modules/",
  "features/",
  "contact/",
  "legal/",
  "privacy/",
  "terms/",
] as const;

export const staticTurkishRoutes = staticEnglishRoutes.map((route) => `tr/${route}`);

/**
 * Pairs that do not follow the "tr/" path rule, as English route → Turkish route.
 * Empty today: every Turkish page sits at the English path under "tr/".
 */
export const languagePairOverrides: Readonly<Record<string, string>> = {};

/**
 * Build the route table from the static routes, the feature page slugs and the method
 * reference subpage slugs (/technical-principles/methods/<slug>/) of each language.
 */
export function buildLanguageRoutes(
  englishFeatureSlugs: readonly string[],
  turkishFeatureSlugs: readonly string[],
  englishMethodSlugs: readonly string[] = [],
  turkishMethodSlugs: readonly string[] = [],
): LanguageRoutes {
  return {
    en: new Set([
      ...staticEnglishRoutes,
      ...englishFeatureSlugs.map((slug) => `features/${slug}/`),
      ...englishMethodSlugs.map((slug) => `technical-principles/methods/${slug}/`),
    ]),
    tr: new Set([
      ...staticTurkishRoutes,
      ...turkishFeatureSlugs.map((slug) => `tr/features/${slug}/`),
      ...turkishMethodSlugs.map((slug) => `tr/technical-principles/methods/${slug}/`),
    ]),
  };
}

function normalizeBase(base: string): string {
  if (!base) return "/";
  const withLeading = base.startsWith("/") ? base : `/${base}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

/** Return the route without the base path, or undefined when the path is outside the base. */
export function routeFromPathname(pathname: string, base = "/"): string | undefined {
  const normalizedBase = normalizeBase(base);
  if (pathname === normalizedBase.slice(0, -1)) return "";
  if (!pathname.startsWith(normalizedBase)) return undefined;
  return pathname.slice(normalizedBase.length);
}

function pairFor(route: string, language: SiteLanguage, overrides: Readonly<Record<string, string>>): string {
  if (language === "en") return overrides[route] ?? `tr/${route}`;
  const overridden = Object.entries(overrides).find(([, turkish]) => turkish === route)?.[0];
  return overridden ?? route.replace(/^tr\//, "");
}

/** Return the page language and whether its pair exists, or undefined for a path outside the route table. */
export function getPageLanguage(
  pathname: string,
  options: { base?: string; routes: LanguageRoutes; overrides?: Readonly<Record<string, string>> },
): { language: SiteLanguage; hasPair: boolean } | undefined {
  const route = routeFromPathname(pathname, normalizeBase(options.base ?? "/"));
  if (route === undefined) return undefined;
  const language: SiteLanguage | undefined = options.routes.tr.has(route) ? "tr" : options.routes.en.has(route) ? "en" : undefined;
  if (!language) return undefined;
  const pair = pairFor(route, language, options.overrides ?? languagePairOverrides);
  return { language, hasPair: language === "en" ? options.routes.tr.has(pair) : options.routes.en.has(pair) };
}

/**
 * Return the hreflang links for one page, in the order en, tr, x-default.
 *
 * A page with a pair gets en, tr and x-default (the English page). A page without a pair
 * gets only its own language. A path that is not in the route table gets nothing.
 */
export function getLanguageAlternates(
  pathname: string,
  options: { base?: string; site: string | URL; routes: LanguageRoutes; overrides?: Readonly<Record<string, string>> },
): LanguageAlternate[] {
  const base = normalizeBase(options.base ?? "/");
  const overrides = options.overrides ?? languagePairOverrides;
  const route = routeFromPathname(pathname, base);
  if (route === undefined) return [];

  const language: SiteLanguage | undefined = options.routes.tr.has(route) ? "tr" : options.routes.en.has(route) ? "en" : undefined;
  if (!language) return [];

  const pair = pairFor(route, language, overrides);
  const pairExists = language === "en" ? options.routes.tr.has(pair) : options.routes.en.has(pair);
  const toHref = (target: string) => new URL(`${base}${target}`, options.site).href;

  if (!pairExists) return [{ hreflang: language, href: toHref(route) }];

  const englishRoute = language === "en" ? route : pair;
  const turkishRoute = language === "tr" ? route : pair;
  return [
    { hreflang: "en", href: toHref(englishRoute) },
    { hreflang: "tr", href: toHref(turkishRoute) },
    { hreflang: "x-default", href: toHref(englishRoute) },
  ];
}

/** Render the links as HTML `<link rel="alternate">` tags. */
export function renderLanguageAlternates(alternates: readonly LanguageAlternate[]): string {
  return alternates.map(({ hreflang, href }) => `<link rel="alternate" hreflang="${hreflang}" href="${href.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">`).join("");
}

const canonicalLinkPattern = /<link\b[^>]*\brel=["']canonical["'][^>]*>/i;

/**
 * Insert the links right after the canonical link of an HTML document.
 * A document without a canonical link, or one that already has hreflang links, stays as it is.
 */
export function insertLanguageAlternates(html: string, alternates: readonly LanguageAlternate[]): string {
  if (alternates.length === 0) return html;
  if (/<link\b[^>]*\bhreflang=/i.test(html.split(/<\/head>/i)[0] ?? "")) return html;
  const match = canonicalLinkPattern.exec(html);
  if (!match) return html;
  const end = match.index + match[0].length;
  return html.slice(0, end) + renderLanguageAlternates(alternates) + html.slice(end);
}
