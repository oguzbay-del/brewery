import type { Locale } from './catalog';
import { translate } from './catalog';

export const REASON_MAX = 500;
export const QUERY_MAX = 100;

export function validateReason(value: string, locale: Locale): string | null {
  const trimmed = value.trim();
  if (!trimmed) return translate(locale, 'validation.reasonRequired');
  if (Array.from(trimmed).length > REASON_MAX) return translate(locale, 'validation.reasonTooLong');
  return null;
}

export function validateQuery(value: string, locale: Locale): string | null {
  const trimmed = value.trim();
  if (!trimmed) return translate(locale, 'validation.queryRequired');
  if (Array.from(trimmed).length > QUERY_MAX) return translate(locale, 'validation.queryTooLong');
  return null;
}

export function parseRequestNumber(value: string, locale: Locale): number | string {
  const trimmed = value.trim();
  if (!trimmed) return translate(locale, 'validation.requestNumberRequired');
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return translate(locale, 'validation.requestNumberInvalid');
  }
  return parsed;
}
