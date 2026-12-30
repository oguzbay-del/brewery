// Optional PNG export. The repository has no image dependency, so a PNG file
// is written only when a rasterizer command is already on the machine.
// A rasterizer that exits 0 but writes the wrong pixel size is a failure: the
// PNG header is read back and checked before the file is accepted.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";

export const CARD_PNG_WIDTH = 1200;
export const CARD_PNG_HEIGHT = 630;

const PNG_SIGNATURE = Object.freeze([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const RASTERIZERS = Object.freeze([
  { name: "resvg", build: (input, output) => [input, output] },
  { name: "rsvg-convert", build: (input, output) => ["-w", "1200", "-h", "630", input, "-o", output] },
  // ImageMagick must be told the target size, or it renders the SVG at its own
  // default density and the PNG is not 1200x630.
  { name: "magick", build: (input, output) => ["-density", "192", input, "-resize", "1200x630", output] },
  { name: "convert", build: (input, output) => ["-density", "192", input, "-resize", "1200x630", output] },
]);

export function findRasterizer() {
  for (const candidate of RASTERIZERS) {
    const probe = spawnSync(candidate.name, ["--version"], { stdio: "ignore" });
    if (!probe.error && probe.status === 0) return candidate;
  }
  return undefined;
}

// Reads width and height from the PNG IHDR chunk. Returns undefined when the
// file is missing, truncated or is not a PNG at all.
export function pngDimensions(filePath) {
  if (!existsSync(filePath)) return undefined;
  const buffer = readFileSync(filePath);
  if (buffer.length < 24) return undefined;
  for (let index = 0; index < PNG_SIGNATURE.length; index += 1) {
    if (buffer[index] !== PNG_SIGNATURE[index]) return undefined;
  }
  if (buffer.toString("ascii", 12, 16) !== "IHDR") return undefined;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

export function isCardPng(filePath) {
  const size = pngDimensions(filePath);
  return (
    size !== undefined &&
    size.width === CARD_PNG_WIDTH &&
    size.height === CARD_PNG_HEIGHT
  );
}

export function convertToPng(candidate, svgPath, pngPath) {
  const args = candidate.build(svgPath, pngPath);
  const result = spawnSync(candidate.name, args, { stdio: "pipe" });
  if (result.error || result.status !== 0 || !existsSync(pngPath)) {
    return { ok: false, reason: `${candidate.name} failed for ${svgPath}` };
  }
  const size = pngDimensions(pngPath);
  if (
    size === undefined ||
    size.width !== CARD_PNG_WIDTH ||
    size.height !== CARD_PNG_HEIGHT
  ) {
    // Never keep a card that social platforms would stretch or crop.
    try {
      unlinkSync(pngPath);
    } catch {
      // The file may already be gone. Nothing else to do here.
    }
    const got = size === undefined ? "not a PNG" : `${size.width}x${size.height}`;
    return {
      ok: false,
      reason: `${candidate.name} wrote ${got}, expected ${CARD_PNG_WIDTH}x${CARD_PNG_HEIGHT} (${svgPath})`,
    };
  }
  return { ok: true, bytes: readFileSync(pngPath).length };
}

export function readManifest(manifestPath) {
  if (!existsSync(manifestPath)) return undefined;
  return JSON.parse(readFileSync(manifestPath, "utf8"));
}

export function writeManifest(manifestPath, manifest) {
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}
