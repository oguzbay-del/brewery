import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { DataTable, SearchField, SelectField, StateView, type DataTableColumn } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import {
  customerHash,
  NEW_SALES_ORDER_HASH,
  newSalesOrderHash,
  salesOrderHash,
  salesOrdersHash,
} from '../shell/screenLinks';
import { listSalesOrders, type SalesOrder } from './api';
import { usePages } from './hooks';
import { DayField, LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { money, ownOnly, SALES_ORDER_STATUSES, type TradeAccess } from './support';

/** E67: the sales orders, newest first. */
export function SalesOrdersScreen({
  workspaceId,
  access,
  customerId,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** The `customer` query parameter: only the orders of this customer. */
  customerId?: string;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const orders = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listSalesOrders(
          workspaceId,
          {
            q,
            status: status === 'all' ? undefined : status,
            customer_id: customerId,
            requested_from: from,
            requested_until: until,
            cursor,
          },
          signal,
        ),
      [workspaceId, q, status, customerId, from, until],
    ),
  );
  // The server sends no price to a role that only reads.
  const seesPrices = access.can('sales.manage');
  const columns: DataTableColumn<SalesOrder>[] = [
    {
      id: 'number',
      header: t('ui.purchasing.order_number'),
      isRowHeader: true,
      render: (row) => <TextLink href={salesOrderHash(row.id)}>{row.order_number}</TextLink>,
    },
    { id: 'customer', header: t('ui.customer.customer'), render: (row) => row.customer_name },
    {
      id: 'date',
      header: t('ui.purchasing.order_date'),
      render: (row) => formatDay(row.order_date, locale),
    },
    {
      id: 'requested',
      header: t('ui.sales_order.requested_date'),
      render: (row) => (row.requested_date ? formatDay(row.requested_date, locale) : '—'),
    },
    {
      id: 'status',
      header: t('ui.purchasing.status'),
      render: (row) => <RecordStatus of="sales_order" status={row.status} />,
    },
  ];
  if (seesPrices) {
    columns.push({
      id: 'total',
      header: t('ui.purchasing.total'),
      numeric: true,
      render: (row) => (row.total_amount == null ? '—' : money(row.total_amount, row.currency)),
    });
  }

  return (
    <TradePage
      title={t('ui.sales_order.title')}
      description={ownOnly(access) ? t('ui.sales_order.own_only') : undefined}
      actions={
        <>
          {customerId && (
            <>
              <TextLink href={customerHash(customerId)}>{t('ui.customer.customer')}</TextLink>
              <TextLink href={salesOrdersHash()}>{t('ui.sales_order.show_all')}</TextLink>
            </>
          )}
          {access.canWrite && access.can('sales.manage') && (
            <TextLink
              look="button"
              href={customerId ? newSalesOrderHash(customerId) : NEW_SALES_ORDER_HASH}
            >
              {t('ui.sales_order.new')}
            </TextLink>
          )}
        </>
      }
    >
      <div className="trade-filters">
        <SearchField
          label={t('ui.sales_order.search')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...SALES_ORDER_STATUSES.map((value) => ({
              value,
              label: t(`ui.sales_order.status_${value}`),
            })),
          ]}
        />
        <DayField label={t('ui.sales_order.requested_from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.sales_order.requested_until')} value={until} onChange={setUntil} />
      </div>
      {orders.status !== 'ready' ? (
        <LoadState load={orders} />
      ) : (
        <DataTable
          aria-label={t('ui.sales_order.title')}
          rows={orders.data}
          emptyState={<StateView kind="empty" title={t('ui.sales_order.empty')} />}
          columns={columns}
        />
      )}
      <MoreButton pages={orders} />
    </TradePage>
  );
}
