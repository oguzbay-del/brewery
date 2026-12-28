import { resolveLocale } from './catalog';

/** No-break space: a value and its unit stay on one line. */
export const NBSP = '\u00a0';

type NumberLocale = string;

/**
 * Locale format for a server number: decimal comma in Turkish, decimal point in English.
 * It rounds only for display; do not use the text again as a number.
 */
export function formatNumber(
  value: number,
  options: Intl.NumberFormatOptions = { maximumFractionDigits: 3 },
  locale: NumberLocale = resolveLocale(),
): string {
  return new Intl.NumberFormat(locale, options).format(value);
}

/** A specific gravity always has three decimals: 1.048, and 1.050 instead of 1.05. */
export function formatGravity(value: number, locale: NumberLocale = resolveLocale()): string {
  return formatNumber(value, { minimumFractionDigits: 3, maximumFractionDigits: 3 }, locale);
}

/** Joins a value text and its unit with a no-break space. Without a unit it returns the value. */
export function withUnit(value: string, unit: string | null | undefined): string {
  return unit ? `${value}${NBSP}${unit}` : value;
}

/** True for the unit or kind codes of the server that mean specific gravity. */
export function isGravityCode(code: string): boolean {
  return code.toLowerCase() === 'sg';
}
