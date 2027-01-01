import {
  CHECKLIST_TASKS_HASH,
  CLEANING_PLANS_HASH,
  complaintHash,
  customerKegsHash,
  finishedLotHash,
  purchaseOrderHash,
  returnHash,
  salesOrderHash,
  supplierHash,
} from '../../shell/screenLinks';
import type { Notification } from './api';

/** The screen of the record of each business alert; `null` when the web has no screen for it. */
const TRADE_NOTICES: Record<string, ((id: string) => string) | null> = {
  'approval.purchase_order': purchaseOrderHash,
  'approval.sales_order': salesOrderHash,
  'approval.keg_loss': () => customerKegsHash(),
  'approval.customer_return': returnHash,
  'supplier.delivery_late': purchaseOrderHash,
  'supplier.document_expiring': supplierHash,
  'sales.stock_short': salesOrderHash,
  'sales.delivery_problem': salesOrderHash,
  'finished_lot.expiring': finishedLotHash,
  'keg.overdue': (id) => customerKegsHash({ customer: id }),
  'service.cleaning_late': () => CLEANING_PLANS_HASH,
  'complaint.new': complaintHash,
  // The open tasks, the oldest first: a list is filled on the iPad or iPhone.
  'checklist.late': () => CHECKLIST_TASKS_HASH,
};

export function isTradeNotice(item: Notification): boolean {
  return item.kind in TRADE_NOTICES;
}

/** The link to the record of a business alert. */
export function noticeHash(item: Notification): string | null {
  const id = (item.params as unknown as Record<string, unknown>).entity_id;
  return typeof id === 'string' ? (TRADE_NOTICES[item.kind]?.(id) ?? null) : null;
}
