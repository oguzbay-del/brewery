// Approved brand and icon assets for social cards.
// Rule: never load a "*-draft.svg" file into a published asset.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(HERE, "..");
export const PUBLIC_DIR = path.join(ROOT_DIR, "public");
export const BRAND_DIR = path.join(PUBLIC_DIR, "brand");
export const ICON_DIR = path.join(PUBLIC_DIR, "icons");

export const APPROVED_LOGO = "gristora-logo-light.svg";

export function isDraftAsset(fileName) {
  return fileName.includes("draft");
}

function readSvgFile(filePath, label) {
  if (!existsSync(filePath)) {
    throw new Error(`Missing asset for social cards: ${label} (${filePath})`);
  }
  return readFileSync(filePath, "utf8");
}

// Returns the inner markup and the viewBox of an SVG file.
function readSvgParts(source, label) {
  const openTag = source.match(/<svg\b[^>]*>/i);
  if (!openTag) {
    throw new Error(`Not an SVG file: ${label}`);
  }
  const viewBox = openTag[0].match(/viewBox="([^"]+)"/i)?.[1] ?? "0 0 24 24";
  const closeIndex = source.lastIndexOf("</svg>");
  const body = source
    .slice(openTag.index + openTag[0].length, closeIndex === -1 ? source.length : closeIndex)
    .replace(/<\?xml[^>]*\?>/g, "")
    .replace(/<!DOCTYPE[^>]*>/g, "")
    .trim();
  return { body, viewBox, tag: openTag[0] };
}

export function loadApprovedLogo() {
  if (isDraftAsset(APPROVED_LOGO)) {
    throw new Error("Approved logo file name must not contain 'draft'.");
  }
  const filePath = path.join(BRAND_DIR, APPROVED_LOGO);
  const parts = readSvgParts(readSvgFile(filePath, APPROVED_LOGO), APPROVED_LOGO);
  const [minX, minY, vbW, vbH] = parts.viewBox.split(/\s+/).map(Number);
  return {
    ...parts,
    aspect: vbW > 0 && vbH > 0 ? vbW / vbH : 1,
  };
}

export function loadIcon(name) {
  const safe = String(name).replace(/[^a-z0-9-]/gi, "");
  const filePath = path.join(ICON_DIR, `${safe}.svg`);
  const raw = readSvgFile(filePath, `icon:${safe}`);
  const parts = readSvgParts(raw, `icon:${safe}`);
  return {
    ...parts,
    // Icons use currentColor. Cards need one fixed stroke colour.
    body: parts.body.replaceAll("currentColor", "{stroke}"),
  };
}

export function iconExists(name) {
  const safe = String(name).replace(/[^a-z0-9-]/gi, "");
  return existsSync(path.join(ICON_DIR, `${safe}.svg`));
}

export function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
