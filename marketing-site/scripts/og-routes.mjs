// Maps a route to the card recipe: language, slug, route type, eyebrow, icon.
// Eyebrows come from the page markup when it exists. The labels below are a
// fallback for pages that have no eyebrow element yet.
export const LANG_PREFIX = "tr";

export const SKIP_ROUTES = Object.freeze(["/404", "/styleguide", "/tr/404", "/tr/styleguide"]);

export function langFromRoute(route) {
  const clean = `/${route.replace(/^\/+|\/+$/g, "")}`;
  return clean === `/${LANG_PREFIX}` || clean.startsWith(`/${LANG_PREFIX}/`) ? "tr" : "en";
}

export function routePath(route) {
  const lang = langFromRoute(route);
  const clean = `/${route.replace(/^\/+|\/+$/g, "")}`;
  if (lang === "en") return clean === "/" ? "/" : clean;
  const withoutLang = clean.slice(LANG_PREFIX.length + 1) || "/";
  return withoutLang === "" ? "/" : withoutLang;
}

export function slugFromRoute(route) {
  const segments = routePath(route)
    .split("/")
    .filter(Boolean)
    .filter((segment) => segment !== "index");
  if (segments.length === 0) return "index";
  return segments.join("-");
}

export function routeType(route) {
  const segments = routePath(route).split("/").filter(Boolean);
  if (segments.length === 0) return "home";
  const [first] = segments;
  if (first === "features") {
    if (segments.length === 1) return "features";
    if (segments.length === 2) return "feature";
    return "capability";
  }
  if (first === "product") return "category";
  if (first === "breweries" || first === "homebrewers") return "audience";
  if (first === "pricing") return "pricing";
  if (first === "roadmap") return "roadmap";
  return "other";
}

export function isCapabilityRoute(route) {
  return routeType(route) === "capability";
}

export function shouldSkip(route) {
  const clean = `/${route.replace(/^\/+|\/+$/g, "")}`;
  if (SKIP_ROUTES.includes(clean)) return true;
  return routePath(route) === "/og/" || route.startsWith("/og/");
}

const ROUTE_META = Object.freeze({
  home: { icon: "workflow", eyebrow: { en: "GRISTORA", tr: "GRISTORA" } },
  features: { icon: "layers", eyebrow: { en: "Features", tr: "Özellikler" } },
  feature: { icon: "flask-conical", eyebrow: { en: undefined, tr: undefined } },
  category: { icon: "workflow", eyebrow: { en: "Product", tr: "Ürün" } },
  audience: { icon: "factory", eyebrow: { en: "Audience", tr: "Hedef kitle" } },
  pricing: { icon: "badge-check", eyebrow: { en: "Pricing", tr: "Fiyatlandırma" } },
  roadmap: { icon: "calendar-days", eyebrow: { en: "Roadmap", tr: "Yol Haritası" } },
  capability: { icon: undefined, eyebrow: { en: undefined, tr: undefined } },
  other: { icon: undefined, eyebrow: { en: undefined, tr: undefined } },
});

export function routeMeta(route) {
  return ROUTE_META[routeType(route)] ?? ROUTE_META.other;
}

export function eyebrowFor(route, lang) {
  return routeMeta(route).eyebrow[lang];
}

export function iconFor(route) {
  return routeMeta(route).icon;
}
