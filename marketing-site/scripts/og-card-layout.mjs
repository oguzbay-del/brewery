// Pure layout and SVG text functions for social cards. No file system access.
import { escapeXml, iconExists, loadApprovedLogo, loadIcon } from "./og-assets.mjs";

export const CARD = Object.freeze({
  width: 1200,
  height: 630,
  paddingX: 88,
  paddingY: 72,
  iconSize: 160,
  logoHeight: 40,
  eyebrowSize: 24,
  eyebrowTracking: 3.4,
  // Long kickers are cut, so the eyebrow can never run into the icon.
  eyebrowMaxLength: 34,
  urlSize: 26,
  titleMaxLines: 2,
  titleSizeMax: 82,
  titleSizeMin: 40,
  titleLineHeight: 1.08,
  titleLetterSpacing: -0.022,
  // Approximate advance widths for a bold geometric sans (weight 650).
  charWidth: 0.545,
  spaceWidth: 0.28,
});

export const COLORS = Object.freeze({
  forest900: "#0B2F26",
  forest800: "#123E33",
  forest700: "#1C4D40",
  forest100: "#E3EBE7",
  amber500: "#F4A261",
  stone0: "#F7F6F3",
});

export const FONTS = Object.freeze({
  display: '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif',
  body: '"Inter Variable", "Inter", system-ui, sans-serif',
});

export const DEFAULT_TITLE_WIDTH = 800;

function textWidth(text, size) {
  const tracking = size * CARD.titleLetterSpacing;
  let width = 0;
  for (const char of text) {
    width += char === " " ? CARD.spaceWidth : CARD.charWidth;
  }
  return width * size + Math.max(text.length - 1, 0) * tracking;
}

function wrapWords(words, size, maxWidth) {
  const lines = [];
  let current = "";
  for (const word of words) {
    const candidate = current === "" ? word : `${current} ${word}`;
    if (current !== "" && textWidth(candidate, size) > maxWidth) {
      lines.push(current);
      current = word;
      continue;
    }
    current = candidate;
  }
  if (current !== "") lines.push(current);
  return lines;
}

function truncateLine(line, size, maxWidth) {
  if (textWidth(line, size) <= maxWidth) return line;
  const ellipsis = "…";
  let kept = line;
  while (kept.length > 1) {
    kept = kept.slice(0, -1);
    if (textWidth(`${kept}${ellipsis}`, size) <= maxWidth) return `${kept}${ellipsis}`;
  }
  return ellipsis;
}

// Chooses the largest font size that keeps the title inside maxLines.
// A single long word is cut with an ellipsis so it always fits on one line.
export function layoutTitle(input, overrides = {}) {
  const maxWidth = overrides.maxTitleWidth ?? DEFAULT_TITLE_WIDTH;
  const maxLines = overrides.titleMaxLines ?? CARD.titleMaxLines;
  const sizeMax = overrides.titleSizeMax ?? CARD.titleSizeMax;
  const sizeMin = overrides.titleSizeMin ?? CARD.titleSizeMin;

  const words = String(input ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

  if (words.length === 0) {
    return { lines: [], size: sizeMin, lineHeight: sizeMin * CARD.titleLineHeight };
  }

  for (let size = sizeMax; size >= sizeMin; size -= 2) {
    const lines = wrapWords(words, size, maxWidth);
    if (lines.length <= maxLines) {
      return {
        lines: lines.map((line) => truncateLine(line, size, maxWidth)),
        size,
        lineHeight: size * CARD.titleLineHeight,
      };
    }
  }

  const size = sizeMin;
  const lines = wrapWords(words, size, maxWidth)
    .slice(0, maxLines)
    .map((line) => truncateLine(line, size, maxWidth));
  return { lines, size, lineHeight: size * CARD.titleLineHeight };
}

function logoBlock() {
  const logo = loadApprovedLogo();
  const height = CARD.logoHeight;
  const width = Math.round(height * logo.aspect);
  return `<svg x="${CARD.paddingX}" y="${CARD.paddingY}" width="${width}" height="${height}" viewBox="${logo.viewBox}" role="presentation">${logo.body}</svg>`;
}

function iconBlock(name) {
  if (!name || !iconExists(name)) return "";
  const icon = loadIcon(name);
  const size = CARD.iconSize;
  const x = CARD.width - CARD.paddingX - size;
  const y = Math.round((CARD.height - size) / 2) - 12;
  const body = icon.body.replaceAll("{stroke}", COLORS.amber500);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${icon.viewBox}" fill="none" stroke="${COLORS.amber500}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" role="presentation">${body}</svg>`;
}

// Builds the card markup. Returns the SVG text, warnings and the title layout.
export function buildOgCardSvg(spec) {
  const warnings = [];
  const lang = spec.lang === "tr" ? "tr" : "en";
  const title = String(spec.title ?? "").replace(/\s+/g, " ").trim();
  if (title === "") {
    throw new Error("buildOgCardSvg: title is required.");
  }
  const eyebrowRaw = spec.eyebrow ? String(spec.eyebrow).replace(/\s+/g, " ").trim() : "";
  const eyebrow =
    eyebrowRaw.length > CARD.eyebrowMaxLength
      ? `${eyebrowRaw.slice(0, CARD.eyebrowMaxLength - 1).trimEnd()}…`
      : eyebrowRaw;
  const urlLabel = spec.urlLabel ?? "gristora.com";
  const layout = layoutTitle(title);
  if (spec.icon && !iconExists(spec.icon)) {
    warnings.push(`Unknown icon "${spec.icon}". The card is drawn without an icon.`);
  }

  const left = CARD.paddingX;
  const eyebrowY = 232;
  const firstTitleBaseline = eyebrow === "" ? 268 : eyebrowY + 68;

  const eyebrowText =
    eyebrow === ""
      ? ""
      : `\n    <text x="${left}" y="${eyebrowY}" font-family="${FONTS.body}" font-size="${CARD.eyebrowSize}" font-weight="650" letter-spacing="${CARD.eyebrowTracking}" fill="${COLORS.amber500}">${escapeXml(eyebrow.toUpperCase())}</text>`;

  const titleText = layout.lines
    .map((line, index) => {
      const y = Math.round(firstTitleBaseline + index * layout.lineHeight);
      return `<text x="${left}" y="${y}" font-family="${FONTS.display}" font-size="${layout.size}" font-weight="650" letter-spacing="${(layout.size * CARD.titleLetterSpacing).toFixed(2)}" fill="${COLORS.stone0}">${escapeXml(line)}</text>`;
    })
    .join("\n    ");

  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.width}" height="${CARD.height}" viewBox="0 0 ${CARD.width} ${CARD.height}" lang="${lang}" role="img">
  <title>${escapeXml(title)}</title>
  <rect width="${CARD.width}" height="${CARD.height}" fill="${COLORS.forest900}"/>
  <rect x="0" y="0" width="${CARD.width}" height="6" fill="${COLORS.amber500}"/>
  ${logoBlock()}${eyebrowText}
  ${titleText}
  ${iconBlock(spec.icon)}
  <line x1="${left}" y1="520" x2="${CARD.width - left}" y2="520" stroke="${COLORS.forest700}" stroke-width="1"/>
  <text x="${left}" y="566" font-family="${FONTS.body}" font-size="${CARD.urlSize}" font-weight="600" letter-spacing="1.2" fill="${COLORS.forest100}">${escapeXml(urlLabel)}</text>
</svg>
`,
    warnings,
    layout,
  };
}
