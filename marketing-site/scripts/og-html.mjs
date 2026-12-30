// Reads card inputs from built HTML files. Titles and eyebrows are taken from
// the page itself, so cards never add copy that is not on the site.
const ENTITIES = Object.freeze({
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
});

export function decodeEntities(value) {
  return String(value).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, entity) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    }
    return ENTITIES[entity] ?? match;
  });
}

export function stripTags(value) {
  return decodeEntities(String(value).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

export function stripSiteSuffix(title, siteName = "GRISTORA") {
  const escaped = siteName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return String(title)
    .replace(new RegExp(`\\s*[|·—–-]\\s*${escaped}\\s*$`, "i"), "")
    .replace(/\s+/g, " ")
    .trim();
}

function metaTag(html, key, value) {
  const pattern = new RegExp(
    `<meta\\b[^>]*\\b(?:property|name)=["']${key}["'][^>]*\\bcontent=["']([^"']*)["'][^>]*/?>|<meta\\b[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b(?:property|name)=["']${key}["'][^>]*/?>`,
    "i",
  );
  const match = html.match(pattern);
  if (!match) return undefined;
  return decodeEntities(match[1] ?? match[2] ?? "");
}

const EYEBROW_CLASS = /\b(?:eyebrow|sx-kicker|kicker)\b/;

// Picks the eyebrow that belongs to the page hero: the last one before the H1.
// A header kicker or a card kicker must not end up on a social card.
function readEyebrow(html) {
  const pattern = /<[a-zA-Z]+[^>]*class="([^"]*)"[^>]*>([\s\S]*?)<\/[a-zA-Z]+>/g;
  const eyebrows = [...html.matchAll(pattern)].filter((match) => EYEBROW_CLASS.test(match[1]));
  if (eyebrows.length === 0) return undefined;
  const h1Index = html.search(/<h1\b/i);
  const beforeH1 = h1Index === -1 ? eyebrows : eyebrows.filter((match) => match.index < h1Index);
  const chosen = beforeH1.length > 0 ? beforeH1[beforeH1.length - 1] : eyebrows[eyebrows.length - 1];
  const value = stripTags(chosen[2]);
  return value === "" ? undefined : value;
}

export function extractHeadMeta(html) {
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitle = metaTag(html, "og:title");
  const description = metaTag(html, "description") ?? metaTag(html, "og:description");
  return {
    title: stripSiteSuffix(ogTitle ?? stripTags(titleTag?.[1] ?? "")),
    description: description ? stripTags(description) : undefined,
    eyebrow: readEyebrow(html),
  };
}

export function extractOgImage(html) {
  return metaTag(html, "og:image");
}
