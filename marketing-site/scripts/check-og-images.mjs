#!/usr/bin/env node
// Validates social cards in a built site:
// - every HTML page has an og:image meta tag
// - every local og:image file exists in the build output
// - the card language matches the page language
// - every card in the manifest is used by at least one page
// Usage: node scripts/check-og-images.mjs [--dist dist]
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractOgImage } from "./og-html.mjs";
import { langFromRoute } from "./og-routes.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

const args = { dist: path.join(ROOT, "dist") };
for (let index = 0; index < process.argv.length - 1; index += 1) {
  if (process.argv[index] === "--dist") args.dist = path.resolve(process.argv[index + 1]);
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

function routeOf(distDir, filePath) {
  const relative = path.relative(distDir, filePath).replace(/\\/g, "/").replace(/index\.html$/, "");
  const route = `/${relative}`.replace(/\/{2,}/g, "/").replace(/\/$/, "");
  return route === "" ? "/" : route;
}

const errors = [];
const notes = [];
const used = new Set();
const cardFilesByLang = { en: new Set(), tr: new Set() };
let pngCount = 0;

if (!existsSync(args.dist)) {
  console.error(`[og-check] dist folder not found: ${args.dist}`);
  process.exit(1);
}

for (const file of collectHtml(args.dist)) {
  const route = routeOf(args.dist, file);
  const html = readFileSync(file, "utf8");
  const image = extractOgImage(html);
  if (!image) {
    errors.push(`${route}: missing og:image`);
    continue;
  }
  if (!image.startsWith("/")) {
    used.add(image);
    continue;
  }

  const parts = image.split("/").filter(Boolean);
  const cardLang = parts[0] === "og" ? parts[1] : undefined;
  const pageLang = langFromRoute(route);
  if (cardLang !== undefined && cardLang !== pageLang) {
    errors.push(`${route}: og:image is a "${cardLang}" card but the page language is "${pageLang}" (${image})`);
  }
  if (cardLang !== undefined && parts.length > 2) cardFilesByLang[cardLang].add(parts.slice(2).join("/"));

  if (image.endsWith(".png")) pngCount += 1;

  const target = path.join(args.dist, image.replace(/^\//, ""));
  if (!existsSync(target)) {
    errors.push(`${route}: og:image file not found in build output (${image})`);
    continue;
  }
  used.add(image);
}

for (const lang of ["en", "tr"]) {
  const other = lang === "en" ? "tr" : "en";
  for (const cardFile of cardFilesByLang[lang]) {
    if (!cardFilesByLang[other].has(cardFile)) {
      notes.push(`parity: ${lang} card has no ${other} counterpart (${cardFile})`);
    }
  }
}

const manifestPath = path.join(ROOT, "public", "og", "manifest.json");
if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  for (const card of manifest.cards ?? []) {
    for (const key of ["svg", "png"]) {
      const value = card[key];
      if (typeof value !== "string") continue;
      if (!existsSync(path.join(ROOT, "public", value.replace(/^\//, "")))) {
        errors.push(`manifest: card file missing (${value})`);
      }
    }
    if (!used.has(card.svg) && !used.has(card.png)) {
      notes.push(`manifest: card not referenced by any page (${card.svg})`);
    }
  }
  if (manifest.rasterizer === null || manifest.rasterizer === undefined) {
    notes.push("manifest: no rasterizer ran, so no 1200x630 PNG was produced for any card.");
  }
} else {
  notes.push("manifest: public/og/manifest.json not found (run scripts/build-og-images.mjs)");
}

for (const note of notes) console.warn(`[og-check] ${note}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`[og-check] ${error}`);
  console.error(`[og-check] ${errors.length} problem(s) found.`);
  process.exit(1);
}
console.log(`[og-check] ${used.size} page(s) have a valid og:image (${pngCount} PNG).`);
