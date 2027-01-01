import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { packagingOrderHash } from '../shell/screenLinks';
import { listPackagingOrders } from './api';
import { useLoad } from './hooks';
import { PackagingOrderForm } from './PackagingOrderForm';
import { LoadState, RecordStatus, TradePage } from './parts';
import { PACKAGING_STATUSES, type TradeAccess } from './support';

/** The server gives at most this number of orders. */
const ORDER_LIMIT = 500;

/** E77: the packaging work orders. */
export function PackagingOrdersScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (orderId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [creating, setCreating] = useState(false);
  const orders = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        listPackagingOrders(workspaceId, status === 'all' ? undefined : status, signal),
      [workspaceId, status],
    ),
  );
  const canManage = access.canWrite && access.can('packaging.manage');
  return (
    <TradePage
      title={t('ui.packaging_order.title')}
      description={t('ui.packaging_order.body')}
      actions={
        canManage &&
        !creating && (
          <Button onPress={() => setCreating(true)}>{t('ui.packaging_order.new')}</Button>
        )
      }
    >
      {creating && (
        <PackagingOrderForm
          workspaceId={workspaceId}
          canReadItems={access.can('purchasing.view')}
          onSaved={(order) => onOpen(order.id)}
          onCancel={() => setCreating(false)}
        />
      )}
      <div className="trade-filters">
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...PACKAGING_STATUSES.map((value) => ({
              value,
              label: t(`ui.packaging_order.status_${value}`),
            })),
          ]}
        />
      </div>
      {orders.status !== 'ready' ? (
        <LoadState load={orders} />
      ) : (
        <>
          {orders.data.length >= ORDER_LIMIT && (
            <Callout tone="info" title={t('ui.sales.list_limit', { count: ORDER_LIMIT })} />
          )}
          <DataTable
            aria-label={t('ui.packaging_order.title')}
            rows={orders.data}
            emptyState={<StateView kind="empty" title={t('ui.packaging_order.empty')} />}
            columns={[
              {
                id: 'code',
                header: t('ui.packaging_order.code'),
                isRowHeader: true,
                render: (row) => <TextLink href={packagingOrderHash(row.id)}>{row.code}</TextLink>,
              },
              {
                id: 'product',
                header: t('ui.finished_stock.product'),
                render: (row) => row.product_name,
              },
              {
                id: 'status',
                header: t('ui.purchasing.status'),
                render: (row) => <RecordStatus of="packaging_order" status={row.status} />,
              },
              {
                id: 'planned_on',
                header: t('ui.packaging_order.planned_on'),
                render: (row) => (row.planned_on ? formatDay(row.planned_on, locale) : '—'),
              },
              {
                id: 'planned',
                header: t('ui.packaging_order.planned_quantity'),
                numeric: true,
                render: (row) => formatNumber(row.planned_quantity),
              },
              {
                id: 'actual',
                header: t('ui.packaging_order.actual_quantity'),
                numeric: true,
                render: (row) =>
                  row.actual_quantity == null ? '—' : formatNumber(row.actual_quantity),
              },
            ]}
          />
        </>
      )}
    </TradePage>
  );
}
