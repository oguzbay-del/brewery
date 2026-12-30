#!/usr/bin/env node
// Builds one social card per route into <dist>/og/<lang>/<slug>.svg (+ .png when a
// rasterizer is available) and mirrors the same files into public/og/.
// Run after `astro build`:  node scripts/build-og-images.mjs --dist dist
// Capability pages reuse the card of their feature page.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildOgCardSvg } from "./og-card-layout.mjs";
import { CARD_HEIGHT, CARD_WIDTH } from "./og-card.mjs";
import { eyebrowFor, iconFor, isCapabilityRoute, langFromRoute, routePath, shouldSkip, slugFromRoute } from "./og-routes.mjs";
import { extractHeadMeta } from "./og-html.mjs";
import { convertToPng, findRasterizer, writeManifest } from "./og-raster.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
// Cards must ship with the site, so the build output is the primary target.
// The public/ copy keeps the next build and the manifest in sync.
const PUBLIC_OG_DIR = path.join(ROOT, "public", "og");
const MANIFEST_PATH = path.join(PUBLIC_OG_DIR, "manifest.json");

function parseArgs(argv) {
  const args = { dist: path.join(ROOT, "dist"), clean: true };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--dist") {
      index += 1;
      args.dist = path.resolve(argv[index] ?? ".");
    } else if (value.startsWith("--dist=")) {
      args.dist = path.resolve(value.slice("--dist=".length));
    } else if (value === "--no-clean") {
      args.clean = false;
    }
  }
  return args;
}

function collectHtml(dir) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...collectHtml(full));
    else if (entry.endsWith(".html")) files.push(full);
  }
  return files;
}

function routeFromDistFile(distDir, filePath) {
  const relative = path.relative(distDir, filePath).replace(/\\/g, "/");
  const withoutIndex = relative.replace(/index\.html$/, "");
  const route = `/${withoutIndex}`.replace(/\/{2,}/g, "/");
  const trimmed = route.replace(/\/$/, "");
  return trimmed === "" ? "/" : trimmed;
}

const args = parseArgs(process.argv.slice(2));
if (!existsSync(args.dist)) {
  console.error(`[og] dist folder not found: ${args.dist}. Run the build first.`);
  process.exit(1);
}

const DIST_OG_DIR = path.join(args.dist, "og");
const OUTPUT_DIRS = [DIST_OG_DIR, PUBLIC_OG_DIR];
for (const dir of OUTPUT_DIRS) {
  if (args.clean && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

const rasterizer = findRasterizer();
if (!rasterizer) {
  console.warn(
    "[og] No rasterizer found (resvg, rsvg-convert, magick, convert). " +
      "Cards are written as SVG only; social platforms need a 1200x630 PNG.",
  );
}

const cards = [];
const skipped = [];
const warnings = [];
let pngCount = 0;

for (const file of collectHtml(args.dist)) {
  const route = routeFromDistFile(args.dist, file);
  if (shouldSkip(route)) {
    skipped.push(route);
    continue;
  }
  if (isCapabilityRoute(route)) {
    skipped.push(`${route} (reuses feature card)`);
    continue;
  }

  const html = readFileSync(file, "utf8");
  const meta = extractHeadMeta(html);
  if (meta.title === "") {
    warnings.push(`${route}: no title found, card skipped.`);
    continue;
  }

  const lang = langFromRoute(route);
  const eyebrow = meta.eyebrow ?? eyebrowFor(route, lang);
  const icon = iconFor(route);
  const card = buildOgCardSvg({ lang, title: meta.title, eyebrow, icon, urlLabel: "gristora.com" });
  for (const line of card.warnings) warnings.push(`${route}: ${line}`);

  const slug = slugFromRoute(route);
  const relativeSvg = `og/${lang}/${slug}.svg`;
  const relativePng = `og/${lang}/${slug}.png`;

  for (const dir of OUTPUT_DIRS) {
    const target = path.join(dir, relativeSvg);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, card.svg, "utf8");
  }

  const entry = {
    route,
    lang,
    slug,
    path: routePath(route),
    title: meta.title,
    eyebrow,
    icon,
    svg: `/${relativeSvg}`,
    png: undefined,
    titleFontSize: card.layout.size,
    titleLines: card.layout.lines.length,
  };

  if (rasterizer) {
    const pngPath = path.join(DIST_OG_DIR, relativePng);
    const outcome = convertToPng(rasterizer, path.join(DIST_OG_DIR, relativeSvg), pngPath);
    if (outcome.ok) {
      entry.png = `/${relativePng}`;
      pngCount += 1;
      const mirror = path.join(PUBLIC_OG_DIR, relativePng);
      mkdirSync(path.dirname(mirror), { recursive: true });
      writeFileSync(mirror, readFileSync(pngPath));
    } else {
      warnings.push(`${route}: ${outcome.reason}`);
    }
  }

  cards.push(entry);
}

cards.sort((a, b) => (a.lang === b.lang ? a.route.localeCompare(b.route) : a.lang.localeCompare(b.lang)));

writeManifest(MANIFEST_PATH, {
  generator: "scripts/build-og-images.mjs",
  size: { width: CARD_WIDTH, height: CARD_HEIGHT },
  rasterizer: rasterizer?.name ?? null,
  count: cards.length,
  pngCount,
  cards,
});

for (const line of warnings) console.warn(`[og] ${line}`);
console.log(
  `[og] ${cards.length} cards written to public/og, ${pngCount} PNG ` +
    `(rasterizer: ${rasterizer?.name ?? "none"}, ${skipped.length} routes skipped).`,
);
