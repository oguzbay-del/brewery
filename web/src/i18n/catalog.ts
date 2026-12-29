import source from '../../../sozlesme/katalog/katalog.json?raw';
import type { UiKey } from '../../../sozlesme/istemci/typescript/src/katalog';

import shellText from './shell-text.json';

export type Locale = 'tr' | 'en';
export type TextKey =
  | `quantities.${string}`
  | `units.${string}.${'name' | 'symbol'}`
  | `fields.${string}.${'label' | 'hint'}`
  | `errors.${string}`
  | `ui.${UiKey | keyof typeof shellText.en}`;
export type TextParams = Record<string, string | number>;

interface LocaleCatalog {
  quantities: Record<string, string>;
  units: Record<string, { name: string; symbol: string }>;
  fields: Record<string, { label: string; hint?: string }>;
  errors: Record<string, string>;
  ui: Record<string, string>;
}

interface CatalogFile {
  texts: Record<Locale, LocaleCatalog>;
}

const catalog = JSON.parse(source) as CatalogFile;
for (const locale of ['en', 'tr'] as const) {
  Object.assign(catalog.texts[locale].ui, shellText[locale]);
}
const warnedKeys = new Set<string>();
export const LOCALE_STORAGE_KEY = 'demleme.locale';
// Set only when storage is unavailable, so that a choice still applies in this tab.
let sessionLocale: Locale | null = null;

export function setSessionLocale(locale: Locale | null): void {
  sessionLocale = locale;
}

function isLocale(value: string | null | undefined): value is Locale {
  return value === 'tr' || value === 'en';
}

export function resolveLocale(
  storage?: Pick<Storage, 'getItem'>,
  browserLanguage?: string,
): Locale {
  if (storage === undefined && sessionLocale !== null) return sessionLocale;
  try {
    const saved = (storage ?? globalThis.localStorage)?.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // Storage can be disabled by browser privacy settings.
  }

  let language = browserLanguage;
  if (language === undefined) {
    try {
      language = globalThis.navigator?.language;
    } catch {
      language = undefined;
    }
  }
  return language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

function lookup(locale: Locale, key: string): string | undefined {
  const texts = catalog.texts[locale];

  if (key.startsWith('quantities.')) return texts.quantities[key.slice(11)];
  if (key.startsWith('errors.')) return texts.errors[key.slice(7)];
  if (key.startsWith('ui.')) return texts.ui[key.slice(3)];
  if (key.startsWith('units.')) {
    const [, unit, property] = key.split('.');
    if (unit && (property === 'name' || property === 'symbol')) {
      return texts.units[unit]?.[property];
    }
  }
  if (key.startsWith('fields.')) {
    const rest = key.slice(7);
    const field = Object.keys(texts.fields).find((candidate) => rest.startsWith(`${candidate}.`));
    if (field) {
      const property = rest.slice(field.length + 1);
      if (property === 'label' || property === 'hint') {
        return texts.fields[field]?.[property];
      }
    }
  }
  return undefined;
}

export function getTextKeys(locale: Locale): string[] {
  const keys: string[] = [];
  const visit = (value: unknown, prefix: string): void => {
    if (typeof value === 'string') {
      keys.push(prefix);
      return;
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
    for (const [key, child] of Object.entries(value)) {
      visit(child, prefix ? `${prefix}.${key}` : key);
    }
  };
  visit(catalog.texts[locale], '');
  return keys.sort();
}

/** A space between a placeholder and a unit symbol (or a `{unit}` placeholder). */
const UNIT_SPACE = /(\{[a-zA-Z0-9_]+\}) (?=\{unit\}|(?:°C|L|ml|IBU|min|dk)(?![\p{L}\p{N}_]))/gu;

function interpolate(value: string, locale: Locale, params: TextParams): string {
  // A value and its unit stay on one line. A number gets the decimal separator of the locale, but
  // no groups: it can also be a version number.
  return value
    .replace(UNIT_SPACE, '$1\u00a0')
    .replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
      const replacement = params[name];
      if (replacement === undefined) return match;
      return typeof replacement === 'number'
        ? new Intl.NumberFormat(locale, {
            useGrouping: false,
            maximumFractionDigits: 20,
          }).format(replacement)
        : replacement;
    });
}

export function translate(key: string, locale: Locale, params: TextParams = {}): string {
  const value = lookup(locale, key);
  if (value === undefined) {
    if (!warnedKeys.has(key)) {
      warnedKeys.add(key);
      console.warn(`Missing text catalog key: ${key}`);
    }
    return key;
  }
  return interpolate(value, locale, params);
}
