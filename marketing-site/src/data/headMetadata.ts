// Language metadata for the page heads, applied in one place by src/middleware.ts.
//
// - og:locale (en_US / tr_TR) on every page, and og:locale:alternate when the page has a pair.
// - Turkish pages share the Turkish social card (social-card-tr.png) with a Turkish alt text.
//
// Tags a page already writes stay as they are; only missing tags are added. This file has
// no value imports, so the unit tests can load it directly with Node.

import type { SiteLanguage } from "./languageAlternates";

export const ogLocales: Record<SiteLanguage, string> = { en: "en_US", tr: "tr_TR" };

export const socialCardFiles: Record<SiteLanguage, string> = { en: "social-card.png", tr: "social-card-tr.png" };

/** Alt text of the shared social card. "Brewing Intelligence" stays in English (TR-GLOSSARY). */
export const socialCardAlt: Record<SiteLanguage, string> = {
  en: "GRISTORA — Brewing Intelligence",
  tr: "GRISTORA — Brewing Intelligence · Bira üretim yazılımı",
};

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}

function metaTagPattern(attribute: "property" | "name", key: string): RegExp {
  return new RegExp(`<meta\\b[^>]*\\b${attribute}=["']${key.replaceAll(":", "\\:")}["'][^>]*>`, "gi");
}

function hasMeta(head: string, attribute: "property" | "name", key: string): boolean {
  return metaTagPattern(attribute, key).test(head);
}

function replaceContent(tag: string, update: (content: string) => string): string {
  return tag.replace(/\bcontent=(["'])([^"']*)\1/i, (_match, quote: string, content: string) => `content=${quote}${update(content)}${quote}`);
}

function replaceMetaContent(head: string, attribute: "property" | "name", key: string, update: (content: string) => string): string {
  return head.replace(metaTagPattern(attribute, key), (tag) => replaceContent(tag, update));
}

/**
 * Add the missing language metadata to an HTML document and point a Turkish page at the
 * Turkish social card. Only the head changes.
 */
export function localizeHeadMetadata(html: string, options: { language: SiteLanguage; hasPair: boolean }): string {
  const headEnd = html.search(/<\/head>/i);
  if (headEnd === -1) return html;
  let head = html.slice(0, headEnd);
  const rest = html.slice(headEnd);
  const { language, hasPair } = options;
  const other: SiteLanguage = language === "en" ? "tr" : "en";

  const additions: string[] = [];
  if (!hasMeta(head, "property", "og:locale")) additions.push(`<meta property="og:locale" content="${ogLocales[language]}">`);
  if (hasPair && !hasMeta(head, "property", "og:locale:alternate")) additions.push(`<meta property="og:locale:alternate" content="${ogLocales[other]}">`);
  if (additions.length > 0) {
    const ogUrl = metaTagPattern("property", "og:url").exec(head);
    if (ogUrl) {
      const end = ogUrl.index + ogUrl[0].length;
      head = head.slice(0, end) + additions.join("") + head.slice(end);
    } else {
      head += additions.join("");
    }
  }

  if (language === "tr") {
    const toTurkishCard = (content: string) => content.replace(/(^|\/)social-card\.png(?=$|[?#])/, `$1${socialCardFiles.tr}`);
    const toTurkishAlt = (content: string) => (content === socialCardAlt.en ? escapeAttribute(socialCardAlt.tr) : content);
    head = replaceMetaContent(head, "property", "og:image", toTurkishCard);
    head = replaceMetaContent(head, "name", "twitter:image", toTurkishCard);
    head = replaceMetaContent(head, "property", "og:image:alt", toTurkishAlt);
    head = replaceMetaContent(head, "name", "twitter:image:alt", toTurkishAlt);
  }

  return head + rest;
}
