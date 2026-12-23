/**
 * Reads an amount that the user typed. The decimal separator of the locale is always valid.
 * The other separator is also valid, unless the text then looks like a thousands group
 * (`1.250` in Turkish, `1,250` in English). Such a text is not accepted, so that an amount
 * never changes by a factor of one thousand.
 */
export function parseAmount(text: string, locale: 'tr' | 'en'): number | null {
  const match = /^(\d*)(?:([.,])(\d*))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole = '', separator, fraction = ''] = match;
  if (whole === '' && fraction === '') return null;
  const localeSeparator = locale === 'tr' ? ',' : '.';
  const looksGrouped = fraction.length === 3 && whole !== '' && !whole.startsWith('0');
  if (separator !== undefined && separator !== localeSeparator && looksGrouped) return null;
  const value = Number(`${whole || '0'}.${fraction || '0'}`);
  return Number.isFinite(value) ? value : null;
}
