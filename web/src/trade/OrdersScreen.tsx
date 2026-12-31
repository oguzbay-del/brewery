import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { DataTable, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { NEW_PURCHASE_ORDER_HASH, purchaseOrderHash, supplierHash } from '../shell/screenLinks';
import { listOrders } from './api';
import { usePages } from './hooks';
import { LoadState, MoreButton, OrderStatus, TradePage } from './parts';
import { money, ORDER_STATUSES, type TradeAccess } from './support';

/** E75: the purchase orders, newest first. */
export function OrdersScreen({
  workspaceId,
  access,
  supplierId,
  initialStatus,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** The `supplier` query parameter: only the orders of this supplier. */
  supplierId?: string;
  /** The `status` query parameter. */
  initialStatus?: string;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState<string>(
    ORDER_STATUSES.find((value) => value === initialStatus) ?? 'all',
  );
  const orders = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listOrders(
          workspaceId,
          { status: status === 'all' ? undefined : status, supplier_id: supplierId, cursor },
          signal,
        ),
      [workspaceId, status, supplierId],
    ),
  );
  const newOrder = supplierId
    ? `${NEW_PURCHASE_ORDER_HASH}?${new URLSearchParams({ supplier: supplierId }).toString()}`
    : NEW_PURCHASE_ORDER_HASH;

  return (
    <TradePage
      title={t('ui.purchasing.title_orders')}
      actions={
        <>
          {supplierId && (
            <TextLink href={supplierHash(supplierId)}>{t('ui.purchasing.supplier')}</TextLink>
          )}
          {access.canWrite && access.can('purchasing.manage') && (
            <TextLink look="button" href={newOrder}>
              {t('ui.purchasing.new_order')}
            </TextLink>
          )}
        </>
      }
    >
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...ORDER_STATUSES.map((value) => ({
              value,
              label: t(`ui.purchasing.order_${value}`),
            })),
          ]}
        />
      </div>
      {orders.status !== 'ready' ? (
        <LoadState load={orders} />
      ) : (
        <DataTable
          aria-label={t('ui.purchasing.title_orders')}
          rows={orders.data}
          emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_orders')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.purchasing.order_number'),
              isRowHeader: true,
              render: (row) => (
                <TextLink href={purchaseOrderHash(row.id)}>{row.order_number}</TextLink>
              ),
            },
            {
              id: 'supplier',
              header: t('ui.purchasing.supplier'),
              render: (row) => row.supplier_name,
            },
            {
              id: 'date',
              header: t('ui.purchasing.order_date'),
              render: (row) => formatDay(row.order_date, locale),
            },
            {
              id: 'expected',
              header: t('ui.purchasing.expected_date'),
              render: (row) => (row.expected_date ? formatDay(row.expected_date, locale) : '—'),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <OrderStatus status={row.status} />,
            },
            {
              id: 'total',
              header: t('ui.purchasing.total'),
              numeric: true,
              render: (row) => money(row.total_amount, row.currency),
            },
          ]}
        />
      )}
      <MoreButton pages={orders} />
    </TradePage>
  );
}
