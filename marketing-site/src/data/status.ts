/**
 * One status message for the whole site (owner decision D-03, 2026-12-30).
 *
 * Each page that describes the product shows this one line under the header. The page
 * body copy does not repeat the same caveat. The sentence states the product stage only.
 * It adds no claim about features, availability, customers, prices or dates.
 *
 * Both languages live in this one file, in the same shape as `./moduleStates.ts`, so an
 * English page cannot print the Turkish sentence and the two lines cannot drift apart.
 */

/** The two site languages. */
export type StatusLang = "en" | "tr";

/** The single status sentence, one per language. */
export const statusBarCopy: Readonly<Record<StatusLang, string>> = {
  en: "In development · GRISTORA is not live yet. The screens on this site show the planned product direction.",
  tr: "Geliştirme aşamasında · GRISTORA henüz yayında değil. Bu sitedeki ekranlar planlanan ürün yönünü gösterir.",
};

/**
 * Return the status sentence for one language.
 *
 * The argument is the union type, so a caller cannot pass a language that has no copy.
 */
export function statusMessage(lang: StatusLang): string {
  return statusBarCopy[lang];
}
