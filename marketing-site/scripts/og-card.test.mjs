import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { CARD, COLORS, buildOgCardSvg, layoutTitle } from "./og-card-layout.mjs";
import { escapeXml, iconExists, loadApprovedLogo } from "./og-assets.mjs";
import { eyebrowFor, iconFor, isCapabilityRoute, langFromRoute, routePath, routeType, shouldSkip, slugFromRoute } from "./og-routes.mjs";
import { extractHeadMeta, extractOgImage, stripSiteSuffix } from "./og-html.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(HERE, "..", "public");

test("card size is 1200x630", () => {
  assert.equal(CARD.width, 1200);
  assert.equal(CARD.height, 630);
});

test("logo used by the card is an approved file, not a draft", () => {
  const logo = loadApprovedLogo();
  assert.equal(typeof logo.viewBox, "string");
  assert.equal(existsSync(path.join(PUBLIC_DIR, "brand", "gristora-logo-light.svg")), true);
});

test("title wraps into at most two lines and shrinks to fit", () => {
  const short = layoutTitle("Batch records");
  assert.equal(short.lines.length, 1);
  assert.equal(short.size, CARD.titleSizeMax);
  assert.equal(short.lines[0], "Batch records");

  const long = layoutTitle("Record every batch from grain to glass with one shared data model");
  assert.ok(long.lines.length <= 2);
  assert.ok(long.size >= CARD.titleSizeMin);
  assert.ok(long.size < CARD.titleSizeMax);
});

test("a single long word is truncated with an ellipsis", () => {
  const result = layoutTitle("Kalibrasyonkalmadnyaveklemesbiradresi", { maxTitleWidth: 180 });
  assert.equal(result.lines.length, 1);
  assert.equal(result.lines[0].endsWith("…"), true);
});

test("empty title throws", () => {
  assert.throws(() => buildOgCardSvg({ title: "   " }), /title is required/);
});

test("card markup has the panel, eyebrow, title, icon and the site line", () => {
  const { svg, layout } = buildOgCardSvg({
    lang: "tr",
    title: "Fermantasyon kayıtları",
    eyebrow: "Ürün",
    icon: "flask-conical",
  });
  assert.match(svg, /width="1200" height="630"/);
  assert.match(svg, /lang="tr"/);
  assert.ok(svg.includes(COLORS.forest900));
  assert.ok(svg.includes(COLORS.amber500));
  assert.ok(svg.includes(">ÜRÜN</text>"));
  assert.ok(svg.includes(`>${layout.lines[0]}</text>`));
  assert.match(svg, /stroke-width="1\.5"/);
  assert.match(svg, /gristora\.com/);
  assert.doesNotMatch(svg, /draft/i);
});

test("unknown icon is a warning, not a failure", () => {
  const { warnings } = buildOgCardSvg({ title: "Pricing", icon: "not-a-real-icon" });
  assert.equal(warnings.length, 1);
});

test("route helpers map routes to language, slug and type", () => {
  assert.equal(langFromRoute("/"), "en");
  assert.equal(langFromRoute("/tr/"), "tr");
  assert.equal(langFromRoute("/tr/features/batch-tracking/"), "tr");
  assert.equal(routePath("/tr/features/batch-tracking/"), "/features/batch-tracking");
  assert.equal(slugFromRoute("/"), "index");
  assert.equal(slugFromRoute("/tr/features/batch-tracking/"), "features-batch-tracking");
  assert.equal(routeType("/"), "home");
  assert.equal(routeType("/features/"), "features");
  assert.equal(routeType("/features/batch-tracking/"), "feature");
  assert.equal(routeType("/product/brewery-operations/"), "category");
  assert.equal(routeType("/breweries/"), "audience");
  assert.equal(routeType("/pricing/"), "pricing");
  assert.equal(routeType("/roadmap/"), "roadmap");
  assert.equal(isCapabilityRoute("/features/batch-tracking/mash-steps/"), true);
  assert.equal(shouldSkip("/404"), true);
  assert.equal(shouldSkip("/tr/styleguide/"), true);
  assert.equal(shouldSkip("/breweries/"), false);
});

test("icons and eyebrows resolve per route type", () => {
  assert.equal(iconFor("/"), "workflow");
  assert.equal(iconFor("/breweries/"), "factory");
  assert.equal(iconFor("/features/"), "layers");
  assert.equal(iconFor("/pricing/"), "badge-check");
  assert.equal(iconFor("/roadmap/"), "calendar-days");
  for (const route of ["/", "/breweries/", "/homebrewers/", "/features/", "/product/brewery-operations/", "/pricing/", "/roadmap/"]) {
    assert.equal(iconExists(iconFor(route)), true);
  }
  assert.equal(eyebrowFor("/", "en"), "GRISTORA");
  assert.equal(eyebrowFor("/", "tr"), "GRISTORA");
  assert.equal(eyebrowFor("/breweries/", "tr"), "Hedef kitle");
  assert.equal(eyebrowFor("/roadmap/", "tr"), "Yol Haritası");
});

test("every route type has an eyebrow in both languages", () => {
  const routes = [
    "/",
    "/features/",
    "/product/brewery-operations/",
    "/breweries/",
    "/homebrewers/",
    "/pricing/",
    "/roadmap/",
  ];
  for (const route of routes) {
    const en = eyebrowFor(route, "en");
    const tr = eyebrowFor(route, "tr");
    assert.equal(en === undefined, tr === undefined, `eyebrow parity broken for ${route}`);
  }
});

test("head meta keeps the page title and drops the site suffix", () => {
  const html = `<!doctype html><html lang="tr"><head>
    <title>Fiyatlandırma | GRISTORA</title>
    <meta property="og:title" content="Fiyatlandırma | GRISTORA">
    <meta name="description" content="Paketler ve kapsam.">
    <meta property="og:image" content="/og/tr/pricing.svg">
  </head><body><p class="eyebrow">Paketler</p></body></html>`;
  const meta = extractHeadMeta(html);
  assert.equal(meta.title, "Fiyatlandırma");
  assert.equal(meta.description, "Paketler ve kapsam.");
  assert.equal(meta.eyebrow, "Paketler");
  assert.equal(extractOgImage(html), "/og/tr/pricing.svg");
  assert.equal(stripSiteSuffix("Roadmap — GRISTORA"), "Roadmap");
});

test("escapeXml escapes markup characters", () => {
  assert.equal(escapeXml(`<a href="x">&'</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;");
});
