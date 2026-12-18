import { defineMiddleware } from "astro:middleware";
import { features } from "./data/features";
import { featuresTr } from "./data/features.tr";
import { methodFamilies } from "./data/methods";
import { methodFamiliesTr } from "./data/methods.tr";
import { buildLanguageRoutes, getLanguageAlternates, insertLanguageAlternates } from "./data/languageAlternates";

// One place for the EN/TR hreflang links: every page gets them right after its canonical link.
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

  const alternates = getLanguageAlternates(context.url.pathname, {
    base: import.meta.env.BASE_URL,
    site: import.meta.env.SITE,
    routes,
  });
  if (alternates.length === 0) return response;

  const html = await response.text();
  return new Response(insertLanguageAlternates(html, alternates), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
});
