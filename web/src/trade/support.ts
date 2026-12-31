import { ApiError } from '../api/errors';
import type { StatusTone } from '../kit';
import { formatNumber, withUnit } from '../i18n/numbers';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

/** What the user may do. An unknown permission list hides nothing; the server decides. */
export interface TradeAccess {
  can: (permission: string) => boolean;
  /** False while the module is read-only. */
  canWrite: boolean;
  userId: string | null;
}

/** Issue codes of the trade operations that have their own text. */
const ISSUE_TEXT: Record<string, string> = {
  own_order: 'ui.purchasing.error_own_order',
  supplier_blocked: 'ui.purchasing.error_supplier_blocked',
  duplicate: 'ui.purchasing.error_duplicate',
  insufficient_stock: 'ui.purchasing.error_insufficient_stock',
  exceeds_received: 'ui.purchasing.error_exceeds_received',
  not_open_for_receipts: 'ui.purchasing.error_not_open',
  different_content: 'ui.purchasing.error_already_received',
  unit_mismatch: 'ui.purchasing.error_unit_mismatch',
  unknown_item_or_unit: 'ui.purchasing.error_unknown_unit',
};

/** The text key of a failed request. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ui.purchasing.error_other';
  for (const issue of error.errors) {
    const key = ISSUE_TEXT[issue.code];
    if (key) return key;
    if (issue.field === '/reason') return 'ui.purchasing.error_reason';
  }
  if (error.status === 401 || error.status === 403) return 'ui.purchasing.error_permission';
  if (error.status === 409 || error.status === 412) return 'ui.purchasing.error_conflict';
  if (error.status === 400 || error.status === 422) return 'ui.purchasing.error_invalid';
  return 'ui.purchasing.error_other';
}

/** True when a write has no clear answer: the server can have saved it. */
export function isUnknownResult(error: unknown): boolean {
  return Boolean(error) && (!(error instanceof ApiError) || error.status >= 500);
}

/** The props of a field that the server refused (`field` is a JSON pointer). */
export function invalid(
  error: unknown,
  field: string,
  t: Translate,
): { isInvalid?: true; errorMessage?: string; validationBehavior?: 'aria' } {
  if (!(error instanceof ApiError)) return {};
  const issue = error.errors.find((candidate) => candidate.field === field);
  if (!issue) return {};
  return {
    isInvalid: true,
    // With the browser validation, a marked field would block the next try of the form.
    validationBehavior: 'aria',
    errorMessage: t(ISSUE_TEXT[issue.code] ?? 'ui.purchasing.error_field'),
  };
}

/** Only the fields that the user changed. `undefined` and `null` are the same. */
export function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) {
      changed[key] = after[key];
    }
  }
  return changed;
}

/** An empty optional text is `null`. */
export function optional(value: string): string | null {
  return value.trim() || null;
}

/** An empty number field is `NaN`. */
export function optionalNumber(value: number): number | null {
  return Number.isNaN(value) ? null : value;
}

export function money(value: number, currency: string): string {
  return formatNumber(value, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

/** Unit codes that have a text of their own. Other units are text that the user typed. */
export function unitName(unit: string | null | undefined, t: Translate): string {
  if (unit === 'count') return t('ui.purchasing.unit_count');
  return unit === 'l' ? 'L' : (unit ?? '');
}

export function amount(value: number, unit: string | null | undefined, t: Translate): string {
  return withUnit(formatNumber(value, { maximumFractionDigits: 4 }), unitName(unit, t));
}

/** Today in local time, `YYYY-MM-DD`. */
export function today(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const SUPPLIER_STATUSES = ['candidate', 'approved', 'suspended', 'passive'] as const;
export const SUPPLIER_TONES: Record<string, StatusTone> = {
  approved: 'success',
  suspended: 'warning',
  candidate: 'info',
};

export const ORDER_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'sent',
  'confirmed',
  'partially_received',
  'received',
  'closed',
  'rejected',
  'cancelled',
] as const;
export const ORDER_TONES: Record<string, StatusTone> = {
  pending_approval: 'warning',
  approved: 'info',
  sent: 'info',
  confirmed: 'info',
  partially_received: 'info',
  received: 'success',
  rejected: 'error',
};

export const DOCUMENT_KINDS = [
  'tax_certificate',
  'trade_registry',
  'signature_circular',
  'iso_certificate',
  'contract',
  'insurance',
  'other',
] as const;

/** The option list with the current value, also when the list does not hold it. */
export function withCurrent(
  options: { value: string; label: string }[],
  value: string,
  label: string,
): { value: string; label: string }[] {
  if (!value || options.some((option) => option.value === value)) return options;
  return [{ value, label }, ...options];
}
