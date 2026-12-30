import type { TradeSettingsLocale } from './texts';

const LOCALE_TAG: Record<TradeSettingsLocale, string> = {
  tr: 'tr-TR',
  en: 'en-US',
};

/**
 * Shows a decimal number of the server in the locale of the user.
 * An empty value, a value that is not a number and `null` show `fallback`, which comes
 * from the text module.
 */
export function formatDecimal(
  locale: TradeSettingsLocale,
  value: string | null,
  fallback: string,
): string {
  if (value === null) return fallback;
  const text = value.trim();
  if (text.length === 0) return fallback;
  const number = Number(text);
  if (!Number.isFinite(number)) return fallback;
  return new Intl.NumberFormat(LOCALE_TAG[locale]).format(number);
}
