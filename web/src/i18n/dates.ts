/**
 * Locale format for server dates. A value without a time of day is a calendar day; it must not
 * move with the time zone. A value that is not a date stays as it is.
 */
export function formatDay(value: string, locale: string): string {
  const calendarDay = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    ...(calendarDay ? { timeZone: 'UTC' } : {}),
  }).format(date);
}

export function formatDateTime(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
