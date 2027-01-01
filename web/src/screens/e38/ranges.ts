import { formatNumber } from '../../i18n/numbers';

/** The text of a style range. An open end stays empty. */
export function range(
  min: number | null | undefined,
  max: number | null | undefined,
  format: (value: number) => string = (value) => formatNumber(value),
): string {
  if (min == null && max == null) return '';
  const show = (value: number | null | undefined) => (value == null ? '' : format(value));
  return `${show(min)}–${show(max)}`;
}
