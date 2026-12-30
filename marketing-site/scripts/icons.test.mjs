import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";

const ICON_DIR = path.resolve("public/icons");
const ICONS_FILE = path.resolve("src/data/icons.ts");
const FEATURES_EN = path.resolve("src/data/features.ts");
const FEATURES_TR = path.resolve("src/data/features.tr.ts");
const MODULES_FILE = path.resolve("src/data/modules.ts");

async function iconNames() {
  const entries = await readdir(ICON_DIR);
  return entries
    .filter((entry) => entry.endsWith(".svg"))
    .map((entry) => entry.slice(0, -".svg".length))
    .sort();
}

function quotedPairs(block) {
  const pairs = [];
  const pattern = /"?([A-Za-z0-9-]+)"?\s*:\s*"([a-z0-9-]+)"/g;
  for (const match of block.matchAll(pattern)) pairs.push([match[1], match[2]]);
  return pairs;
}

function blockOf(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `icons.ts must declare ${marker}`);
  const end = source.indexOf("};", start);
  assert.ok(end > start, `${marker} must be a closed object literal`);
  return source.slice(start, end);
}

function iconNamesFromList(source) {
  const start = source.indexOf("ICON_NAMES");
  assert.ok(start >= 0, "icons.ts must declare ICON_NAMES");
  const end = source.indexOf("] as const", start);
  assert.ok(end > start, "ICON_NAMES must be a closed array");
  return [...source.slice(start, end).matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]);
}

const iconsSource = await readFile(ICONS_FILE, "utf8");
const declared = iconNamesFromList(iconsSource);

test("every declared icon has an SVG file", async () => {
  const files = await iconNames();
  assert.equal(new Set(declared).size, declared.length, "ICON_NAMES has no duplicate entry");
  for (const icon of declared) {
    assert.ok(files.includes(icon), `public/icons/${icon}.svg exists`);
  }
  for (const icon of files) {
    assert.ok(declared.includes(icon), `public/icons/${icon}.svg is declared in ICON_NAMES`);
  }
});

test("every icon file follows the DS v2 normalisation rules", async () => {
  for (const icon of await iconNames()) {
    const svg = (await readFile(path.join(ICON_DIR, `${icon}.svg`), "utf8")).trim();
    const rootTag = svg.slice(0, svg.indexOf(">") + 1);
    assert.match(svg, /^<svg\s/, `${icon}.svg starts with a root svg element`);
    assert.match(rootTag, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, `${icon}.svg declares the SVG namespace`);
    assert.match(rootTag, /viewBox="0 0 24 24"/, `${icon}.svg uses a 24 by 24 viewBox`);
    assert.match(rootTag, /fill="none"/, `${icon}.svg is not filled`);
    assert.match(rootTag, /stroke="currentColor"/, `${icon}.svg takes the text colour`);
    assert.match(rootTag, /stroke-width="1\.5"/, `${icon}.svg uses a 1.5 stroke width`);
    assert.ok(!/\swidth="/.test(rootTag), `${icon}.svg has no width attribute`);
    assert.ok(!/\sheight="/.test(rootTag), `${icon}.svg has no height attribute`);
    assert.ok(!/style="/.test(svg), `${icon}.svg carries no inline style`);
    assert.ok(
      !/(#[0-9a-f]{3,8})\b|(rgba?|hsla?)\(/i.test(svg),
      `${icon}.svg holds no colour literal, it uses currentColor`,
    );
  }
});

test("the Lucide licence file is present and pins a release", async () => {
  const licence = await readFile(path.join(ICON_DIR, "LICENSE-lucide.txt"), "utf8");
  assert.match(licence, /Lucide/, "licence names Lucide");
  assert.match(licence, /ISC License/, "licence includes the ISC text");
  assert.match(licence, /lucide-static@\d+\.\d+\.\d+/, "licence pins an upstream release tag");
});

test("every feature and every module maps to a declared icon", async () => {
  const featureBlock = blockOf(iconsSource, "export const featureIcons");
  const moduleBlock = blockOf(iconsSource, "export const moduleIcons");
  const featurePairs = quotedPairs(featureBlock);
  const modulePairs = quotedPairs(moduleBlock);

  for (const file of [FEATURES_EN, FEATURES_TR]) {
    const source = await readFile(file, "utf8");
    const slugs = [...source.matchAll(/slug:\s*"([a-z0-9-]+)"/g)].map((match) => match[1]);
    assert.ok(slugs.length > 0, `${path.basename(file)} declares features`);
    for (const slug of slugs) {
      const found = featurePairs.find(([key]) => key === slug);
      assert.ok(found, `feature "${slug}" has an icon in ${path.basename(ICONS_FILE)}`);
      assert.ok(declared.includes(found[1]), `icon for "${slug}" is declared: ${found[1]}`);
    }
  }

  const modulesSource = await readFile(MODULES_FILE, "utf8");
  const moduleIds = [...modulesSource.matchAll(/\bid:\s*"([a-z-]+)"/g)].map((match) => match[1]);
  assert.ok(moduleIds.length > 0, "modules.ts declares modules");
  for (const id of moduleIds) {
    const found = modulePairs.find(([key]) => key === id);
    assert.ok(found, `module "${id}" has an icon in ${path.basename(ICONS_FILE)}`);
    assert.ok(declared.includes(found[1]), `icon for module "${id}" is declared: ${found[1]}`);
  }
});

test("every interface icon is a declared icon", () => {
  const pairs = quotedPairs(blockOf(iconsSource, "export const interfaceIcons"));
  assert.ok(pairs.length > 0, "icons.ts maps interface icons");
  for (const [, icon] of pairs) {
    assert.ok(declared.includes(icon), `interface icon "${icon}" is declared in ICON_NAMES`);
  }
});

test("the icon mapping is language neutral", () => {
  assert.ok(!/Tr\b|_tr\b|featuresTr/.test(iconsSource), "icons.ts holds no Turkish twin mapping");
  const names = new Set(declared);
  for (const [, icon] of [...quotedPairs(blockOf(iconsSource, "export const featureIcons")), ...quotedPairs(blockOf(iconsSource, "export const moduleIcons"))]) {
    assert.ok(names.has(icon), `mapped icon "${icon}" is declared in ICON_NAMES`);
  }
});
