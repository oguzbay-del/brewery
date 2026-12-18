// Route list for the browser QA suites, generated from the built site.
// Every dist/**/index.html is a published page, so new English and Turkish
// pages enter the accessibility and responsive gates without a manual edit.
// The browser job runs after `npm run build`, so dist/ exists here.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const distDir = fileURLToPath(new URL("../../dist/", import.meta.url));

function collectRoutes(dir, prefix = "/", fileName = "index.html") {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (entry === fileName) found.push(fileName === "index.html" ? prefix : `${prefix}${fileName}`);
    else if (statSync(full).isDirectory() && !entry.startsWith("_")) {
      found.push(...collectRoutes(full, `${prefix}${entry}/`, fileName));
    }
  }
  return found;
}

if (!existsSync(distDir)) {
  throw new Error("dist/ is missing. Run `npm run build` before `npm run test:browser`.");
}

export const siteRoutes = collectRoutes(distDir).sort((a, b) => a.localeCompare(b));

// A path with no page: the preview server answers with dist/404.html and HTTP 404.
export const notFoundRoute = "/qa-missing-page/";

// Each language's 404 page opened directly (/404.html, /tr/404.html), so the TR copy is audited too.
export const notFoundPages = collectRoutes(distDir, "/", "404.html").sort((a, b) => a.localeCompare(b));

export const isTurkishRoute = (route) => route === "/tr/" || route.startsWith("/tr/");

// Guard: every sitemap URL must be in the generated list, and Turkish pages must be present.
const sitemapPath = path.join(distDir, "sitemap.xml");
if (existsSync(sitemapPath)) {
  const locs = [...readFileSync(sitemapPath, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]).pathname);
  // The first entry is the site root; strip its base (for example /brewery/ on GitHub Pages).
  const base = locs[0] ?? "/";
  const sitemapRoutes = locs.map((route) => `/${route.slice(base.length)}`);
  const missing = sitemapRoutes.filter((route) => !siteRoutes.includes(route));
  if (missing.length > 0) {
    throw new Error(`Sitemap routes missing from built pages: ${missing.join(", ")}`);
  }
}
if (!siteRoutes.some((route) => isTurkishRoute(route) && route !== "/tr/")) {
  throw new Error("No Turkish inner pages found in dist/. The browser QA route list is incomplete.");
}
