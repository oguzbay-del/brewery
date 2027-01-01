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
  batch_not_released: 'ui.finished_stock.error_batch_not_released',
  quality_result_failed: 'ui.finished_stock.error_quality_failed',
  package_type_mismatch: 'ui.finished_stock.error_package_type',
  recipe_mismatch: 'ui.finished_stock.error_recipe',
  lot_not_editable: 'ui.finished_stock.error_not_editable',
  lot_destroyed: 'ui.finished_stock.error_destroyed',
  customer_not_active: 'ui.sales_order.error_customer_not_active',
  customer_blocked: 'ui.sales_order.error_customer_blocked',
  licence_expired: 'ui.sales_order.error_licence_expired',
  currency_mismatch: 'ui.sales_order.error_currency',
  deposit_currency_mismatch: 'ui.sales_order.error_deposit_currency',
  free_line: 'ui.sales_order.error_free_line',
  product_mismatch: 'ui.complaint.error_product_mismatch',
  complaint_closed: 'ui.complaint.error_closed',
  return_open: 'ui.complaint.error_return_open',
  deviation_open: 'ui.complaint.error_deviation_open',
  lot_unknown: 'ui.complaint.error_lot_unknown',
  already_compensated: 'ui.complaint.error_compensated',
  own_request: 'ui.request.error_own',
  stop_empty: 'ui.shipment.error_stop_empty',
  no_stops: 'ui.shipment.error_no_stops',
  load_cannot_ship: 'ui.shipment.error_cannot_ship',
  kegs_not_scanned: 'ui.shipment.error_kegs_not_scanned',
  keg_not_full: 'ui.shipment.error_keg_not_full',
  wrong_product: 'ui.shipment.error_wrong_product',
  lot_not_loaded: 'ui.shipment.error_lot_not_loaded',
  more_than_loaded: 'ui.shipment.error_more_than_loaded',
  keg_count_mismatch: 'ui.shipment.error_keg_count',
  stop_open: 'ui.shipment.error_stop_open',
  own_shipment: 'ui.shipment.error_own',
  already_delivered: 'ui.shipment.error_already_delivered',
  keg_not_out: 'ui.keg_tracking.error_not_out',
  keg_on_shipment: 'ui.keg_tracking.error_on_shipment',
  keg_moved: 'ui.keg_tracking.error_moved',
  own_report: 'ui.keg_tracking.error_own_report',
  no_suggestion: 'ui.planning.error_no_suggestion',
  vessel_occupied: 'ui.planning.error_vessel_occupied',
  nothing_missing: 'ui.planning.error_nothing_missing',
  target_capacity_exceeded: 'ui.planning.error_capacity',
  not_at_customer: 'ui.service.error_not_at_customer',
  before_last_return: 'ui.service.error_before_last_return',
  draft_exists: 'ui.checklists.error_draft_exists',
  nothing_to_export: 'ui.accounting.error_nothing',
  too_many_rows: 'ui.accounting.error_too_many',
};

/** The text key of a failed request. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ui.purchasing.error_other';
  for (const issue of error.errors) {
    if (issue.code === 'insufficient_stock' && issue.field === '/used') {
      return 'ui.packaging_order.error_stock';
    }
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
  return (
    Boolean(error) &&
    (!(error instanceof ApiError) ||
      error.status >= 500 ||
      error.code === 'idempotency_in_progress')
  );
}

/** True when the server ran a write and refused it: an earlier try with this key saved nothing. */
export function isSettled(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    [400, 404, 409, 412, 422].includes(error.status) &&
    !isUnknownResult(error)
  );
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

/** The day of a time in local time, `YYYY-MM-DD`. */
export function localDay(time: string | number): string {
  const now = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The local day that is `days` after today; a negative number goes back. */
export function dayFromToday(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return localDay(day.getTime());
}

/** Today in local time, `YYYY-MM-DD`. */
export function today(): string {
  return localDay(Date.now());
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

export const CUSTOMER_KINDS = [
  'dealer',
  'distributor',
  'bar',
  'restaurant',
  'hotel',
  'market',
  'event',
] as const;
export const CUSTOMER_STATUSES = ['candidate', 'active', 'blocked', 'passive'] as const;
export const CUSTOMER_TONES: Record<string, StatusTone> = {
  candidate: 'info',
  active: 'success',
  blocked: 'error',
};

export const VISIT_STATUSES = ['planned', 'done', 'cancelled'] as const;
export const VISIT_TONES: Record<string, StatusTone> = { planned: 'info', done: 'success' };

export const LOT_STATUSES = ['quarantine', 'sellable', 'blocked', 'destroyed'] as const;
export const LOT_TONES: Record<string, StatusTone> = {
  quarantine: 'warning',
  sellable: 'success',
  blocked: 'error',
};

export const PACKAGING_STATUSES = ['open', 'in_progress', 'done', 'cancelled'] as const;
export const PACKAGING_TONES: Record<string, StatusTone> = {
  open: 'info',
  in_progress: 'warning',
  done: 'success',
};

export const SALES_ORDER_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'picking',
  'loaded',
  'in_transit',
  'partially_delivered',
  'delivered',
  'closed',
  'rejected',
  'cancelled',
] as const;
export const SALES_ORDER_TONES: Record<string, StatusTone> = {
  pending_approval: 'warning',
  approved: 'info',
  picking: 'info',
  loaded: 'info',
  in_transit: 'info',
  partially_delivered: 'warning',
  delivered: 'success',
  rejected: 'error',
};

export const COMPLAINT_KINDS = [
  'taste',
  'carbonation',
  'cloudiness',
  'leak',
  'damage',
  'delivery',
  'other',
] as const;
export const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export const SEVERITY_TONES: Record<string, StatusTone> = {
  medium: 'info',
  high: 'warning',
  critical: 'error',
};
/** In the order of the steps: a complaint goes one step at a time. */
export const COMPLAINT_STATUSES = ['new', 'reviewing', 'decision', 'applying', 'closed'] as const;
export const COMPLAINT_TONES: Record<string, StatusTone> = {
  new: 'warning',
  reviewing: 'info',
  decision: 'info',
  applying: 'info',
  closed: 'success',
};
export const RETURN_STATUSES = ['expected', 'received', 'decided', 'cancelled'] as const;
export const RETURN_TONES: Record<string, StatusTone> = {
  expected: 'info',
  received: 'warning',
  decided: 'success',
};

export const REQUEST_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'converted',
  'cancelled',
] as const;
export const REQUEST_TONES: Record<string, StatusTone> = {
  submitted: 'warning',
  approved: 'info',
  rejected: 'error',
  converted: 'success',
};

export const SHIPMENT_STATUSES = [
  'planned',
  'loading',
  'in_transit',
  'returned',
  'closed',
  'cancelled',
] as const;
export const SHIPMENT_TONES: Record<string, StatusTone> = {
  planned: 'info',
  loading: 'info',
  in_transit: 'info',
  returned: 'warning',
  closed: 'success',
};
export const DELIVERY_REASONS = [
  'refused',
  'customer_closed',
  'not_visited',
  'damaged',
  'wrong_goods',
  'other',
] as const;

export const LOSS_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const LOSS_TONES: Record<string, StatusTone> = { pending: 'warning', approved: 'info' };

export const EQUIPMENT_KINDS = ['cooler', 'tower', 'tap', 'co2_cylinder', 'regulator'] as const;
/** The statuses that a person sets; `assigned` comes from a handover. */
export const FREE_EQUIPMENT_STATUSES = ['in_stock', 'maintenance', 'retired', 'lost'] as const;
export const EQUIPMENT_TONES: Record<string, StatusTone> = {
  in_stock: 'success',
  assigned: 'info',
  maintenance: 'warning',
  lost: 'error',
};
/** In the order of the steps. */
export const TICKET_STATUSES = ['open', 'assigned', 'visited', 'resolved', 'closed'] as const;
export const TICKET_TONES: Record<string, StatusTone> = {
  open: 'warning',
  assigned: 'info',
  visited: 'info',
  resolved: 'success',
};

export const TASK_TONES: Record<string, StatusTone> = {
  open: 'info',
  started: 'info',
  done: 'success',
};
export const RUN_STATUSES = ['in_progress', 'completed', 'abandoned'] as const;
export const RUN_TONES: Record<string, StatusTone> = { in_progress: 'info', completed: 'success' };
export const VERSION_TONES: Record<string, StatusTone> = { draft: 'warning', approved: 'success' };

/** Who plans, cancels and closes the trips, and keeps the vehicles. */
export function plansTrips(access: TradeAccess): boolean {
  return (
    access.can('delivery.perform') &&
    (access.can('sales.approve') || access.can('warehouse.manage'))
  );
}

/** Who reads the customers: not a driver, who sees only the stops of a trip (`exceptDriver`). */
export function seesCustomers(access: TradeAccess): boolean {
  return (
    access.can('sales.view') &&
    (!access.can('delivery.perform') ||
      access.can('sales.manage') ||
      access.can('warehouse.manage'))
  );
}

/** Field sales: the server gives only the records of its own customers. */
export function ownOnly(access: TradeAccess): boolean {
  return access.can('sales.manage') && !access.can('sales.approve');
}

/** The sales roles. The server gives other readers no contact data, no notes and no visits. */
export function seesPersonal(access: TradeAccess): boolean {
  return access.can('sales.manage') || access.can('sales.approve');
}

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
