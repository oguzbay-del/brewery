import type { APIRoute } from "astro";
import { languageAlternatePairs } from "../data/languageAlternates";

/** Pages that are built but stay out of the sitemap. */
const EXCLUDED = new Set<string>(["styleguide/"]);

/**
 * One sitemap entry for one route path.
 */
function entryFor(path: string, base: string, site: string): string {
  const loc = new URL(`${base}${path}`, site).href;
  return `  <url><loc>${loc}</loc></url>`;
}

export const GET: APIRoute = () => {
  const site = import.meta.env.SITE;
  const base = import.meta.env.BASE_URL;

  const paths: string[] = [];
  for (const pair of languageAlternatePairs) {
    if (EXCLUDED.has(pair.en)) continue;
    for (const path of [pair.en, pair.tr]) {
      if (!paths.includes(path)) paths.push(path);
    }
  }
  paths.sort();

  const entries = paths.map((path) => entryFor(path, base, site));

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    "",
  ].join("\n");

  return new Response(body, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
