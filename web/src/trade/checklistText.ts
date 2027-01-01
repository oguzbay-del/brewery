import { formatNumber } from '../i18n/numbers';
import type { Translate } from './support';

export function plainNumber(value: number): string {
  return formatNumber(value, { maximumFractionDigits: 10 });
}

/** The limits of a number step, or `null` without limits. */
export function stepLimits(
  step: { min_value?: number | null; max_value?: number | null },
  t: Translate,
): string | null {
  const min = step.min_value == null ? null : plainNumber(step.min_value);
  const max = step.max_value == null ? null : plainNumber(step.max_value);
  if (min !== null && max !== null) return t('ui.checklists.limits', { min, max });
  if (min !== null) return t('ui.checklists.limit_min', { min });
  return max === null ? null : t('ui.checklists.limit_max', { max });
}
