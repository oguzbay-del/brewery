import { defineMiddleware } from "astro:middleware";
import { features } from "./data/features";
import { featuresTr } from "./data/features.tr";
import { localizeHeadMetadata } from "./data/headMetadata";
import { methodFamilies } from "./data/methods";
import { methodFamiliesTr } from "./data/methods.tr";
import { buildLanguageRoutes, getLanguageAlternates, getPageLanguage, insertLanguageAlternates } from "./data/languageAlternates";

// One place for the EN/TR head metadata: hreflang links right after the canonical link,
// og:locale / og:locale:alternate, and the Turkish social card on Turkish pages.
// The pages are static, so this runs once per page during the build.
const routes = buildLanguageRoutes(
  features.map((feature) => feature.slug),
  featuresTr.map((feature) => feature.slug),
  methodFamilies.map((family) => family.slug),
  methodFamiliesTr.map((family) => family.slug),
);

export const onRequest = defineMiddleware(async (context, next) => {
  const response = await next();
  if (!(response.headers.get("content-type") ?? "").includes("text/html")) return response;

  const base = import.meta.env.BASE_URL;
  const page = getPageLanguage(context.url.pathname, { base, routes });
  if (!page) return response;

  const alternates = getLanguageAlternates(context.url.pathname, { base, site: import.meta.env.SITE, routes });
  const html = await response.text();
  return new Response(localizeHeadMetadata(insertLanguageAlternates(html, alternates), page), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
});
