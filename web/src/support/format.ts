import { translate, type Locale } from './catalog';

export function formatTimestamp(value: string | null | undefined, locale: Locale): string {
  if (!value) return translate(locale, 'common.notAvailable');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return translate(locale, 'common.notAvailable');
  return new Intl.DateTimeFormat(locale === 'tr' ? 'tr-TR' : 'en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function yesNo(value: boolean, locale: Locale): string {
  return translate(locale, value ? 'common.yes' : 'common.no');
}
