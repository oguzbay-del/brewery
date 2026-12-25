import { readFileSync } from 'node:fs';

// Catalog texts for the readiness checks. `src/i18n/catalog.ts` imports with `?raw`, which the
// Playwright runner cannot load, so this reads the same two files.

export type Locale = 'tr' | 'en';
/** A catalog key under `ui.`, or the two texts of a screen that has its own text file. */
export type Text = string | { en: string; tr: string };

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

const catalog = read('../../../../sozlesme/katalog/katalog.json') as {
  texts: Record<Locale, { ui: Record<string, string> }>;
};
const shell = read('../../../src/i18n/shell-text.json') as Record<Locale, Record<string, string>>;

export function textOf(text: Text, locale: Locale): string {
  if (typeof text !== 'string') return text[locale];
  if (!text.startsWith('ui.')) return text;
  const key = text.slice(3);
  const found = shell[locale][key] ?? catalog.texts[locale].ui[key];
  if (found === undefined) throw new Error(`Unknown catalog key ${text}`);
  return found;
}
