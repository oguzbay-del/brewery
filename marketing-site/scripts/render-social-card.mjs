import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";

// English card (required) and Turkish card (rendered when its source exists).
const cards = [
  { source: "public/social-card-source.svg", destination: "public/social-card.png", required: true },
  { source: "public/social-card-source.tr.svg", destination: "public/social-card-tr.png", required: false },
];

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function render(sourcePath, destinationPath) {
  const source = path.resolve(sourcePath);
  const destination = path.resolve(destinationPath);
  const svg = await readFile(source, "utf8");
  if (!/<svg\b[^>]*\bwidth=["']1200["'][^>]*\bheight=["']630["']/.test(svg)) {
    throw new Error(`Social card source must declare a 1200×630 SVG canvas: ${sourcePath}`);
  }
  const renderer = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: { loadSystemFonts: true, defaultFontFamily: "DejaVu Sans" },
    textRendering: 1,
  });
  const png = renderer.render().asPng();
  if (png.length === 0) throw new Error("Social card renderer returned an empty PNG");
  if (png.length < 24 || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) {
    throw new Error("Social card renderer must produce a 1200×630 PNG");
  }
  return { destination, png };
}

// Render every card first, then write, so one bad source leaves every existing PNG unchanged.
const rendered = [];
for (const card of cards) {
  if (!card.required && !(await exists(path.resolve(card.source)))) continue;
  rendered.push(await render(card.source, card.destination));
}
for (const { destination, png } of rendered) {
  await writeFile(destination, png);
  process.stdout.write(`Rendered ${destination} (${png.length} bytes, 1200×630)\n`);
}
