import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Callout, DataTable, SelectField, StateView, StatusBadge } from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { finishedLotHash, PACKAGING_RECORD_HASH } from '../shell/screenLinks';
import {
  listFinishedLots,
  listFinishedStock,
  listProducts,
  listWarehouses,
  readAll,
  type Warehouse,
} from './api';
import { useLoad } from './hooks';
import { LoadState, RecordStatus, TradePage } from './parts';
import { LOT_STATUSES, today, type TradeAccess, type Translate } from './support';

/** The server gives at most this number of lots. */
const LOT_LIMIT = 500;

/** The name of a warehouse on a stock row or a lot. */
export function warehouseName(
  warehouses: Warehouse[],
  id: string | null | undefined,
  t: Translate,
): string {
  if (!id) return t('ui.finished_stock.no_warehouse');
  return warehouses.find((item) => item.id === id)?.name ?? '—';
}

/** E68: the finished goods by product and warehouse, and their lots. */
export function FinishedStockScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [status, setStatus] = useState('all');
  const [product, setProduct] = useState('all');
  const stock = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [rows, warehouses, products] = await Promise.all([
          listFinishedStock(workspaceId, signal),
          readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal)),
          readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        return { rows, warehouses, products };
      },
      [workspaceId],
    ),
  );
  const lots = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        listFinishedLots(
          workspaceId,
          {
            status: status === 'all' ? undefined : status,
            product_id: product === 'all' ? undefined : product,
          },
          signal,
        ),
      [workspaceId, status, product],
    ),
  );
  const warehouses = stock.status === 'ready' ? stock.data.warehouses : [];
  const products = stock.status === 'ready' ? stock.data.products : [];
  const productName = (name: string | null | undefined) =>
    name ?? t('ui.finished_stock.no_product');
  const day = today();

  return (
    <TradePage
      title={t('ui.finished_stock.title')}
      description={t('ui.finished_stock.body')}
      actions={
        access.canWrite &&
        access.can('packaging.manage') && (
          <TextLink href={PACKAGING_RECORD_HASH}>{t('ui.finished_stock.record_filling')}</TextLink>
        )
      }
    >
      <section className="trade-section">
        <Heading level={2}>{t('ui.finished_stock.stock')}</Heading>
        {stock.status !== 'ready' ? (
          <LoadState load={stock} />
        ) : (
          <DataTable
            aria-label={t('ui.finished_stock.stock')}
            rows={stock.data.rows.map((row) => ({
              ...row,
              id: `${row.finished_product_id ?? ''}:${row.warehouse_id ?? ''}`,
            }))}
            emptyState={<StateView kind="empty" title={t('ui.finished_stock.empty_stock')} />}
            columns={[
              {
                id: 'product',
                header: t('ui.finished_stock.product'),
                isRowHeader: true,
                render: (row) => productName(row.product_name),
              },
              {
                id: 'warehouse',
                header: t('ui.finished_stock.warehouse'),
                render: (row) => warehouseName(warehouses, row.warehouse_id, t),
              },
              ...(['sellable', 'quarantine', 'blocked'] as const).map((field) => ({
                id: field,
                header: t(`ui.finished_stock.status_${field}`),
                numeric: true,
                render: (row: { sellable: number; quarantine: number; blocked: number }) =>
                  formatNumber(row[field]),
              })),
            ]}
          />
        )}
      </section>
      <section className="trade-section">
        <Heading level={2}>{t('ui.finished_stock.lots')}</Heading>
        <div className="trade-filters">
          <SelectField
            label={t('ui.finished_stock.status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: t('ui.finished_stock.status_all') },
              ...LOT_STATUSES.map((value) => ({
                value,
                label: t(`ui.finished_stock.status_${value}`),
              })),
            ]}
          />
          <SelectField
            label={t('ui.finished_stock.product')}
            value={product}
            onChange={setProduct}
            options={[
              { value: 'all', label: t('ui.finished_stock.status_all') },
              ...products.map((item) => ({ value: item.id, label: item.name })),
            ]}
          />
        </div>
        {lots.status !== 'ready' ? (
          <LoadState load={lots} />
        ) : (
          <>
            {lots.data.length >= LOT_LIMIT && (
              <Callout tone="info" title={t('ui.sales.list_limit', { count: LOT_LIMIT })} />
            )}
            <DataTable
              aria-label={t('ui.finished_stock.lots')}
              rows={lots.data}
              emptyState={<StateView kind="empty" title={t('ui.finished_stock.empty_lots')} />}
              columns={[
                {
                  id: 'lot',
                  header: t('ui.finished_stock.lot_code'),
                  isRowHeader: true,
                  render: (row) => (
                    <TextLink href={finishedLotHash(row.id)}>{row.lot_code}</TextLink>
                  ),
                },
                {
                  id: 'product',
                  header: t('ui.finished_stock.product'),
                  render: (row) => productName(row.product_name),
                },
                {
                  id: 'status',
                  header: t('ui.finished_stock.status'),
                  render: (row) => <RecordStatus of="finished_stock" status={row.status} />,
                },
                {
                  id: 'quantity',
                  header: t('ui.finished_stock.quantity'),
                  numeric: true,
                  render: (row) => formatNumber(row.quantity),
                },
                {
                  id: 'warehouse',
                  header: t('ui.finished_stock.warehouse'),
                  render: (row) => warehouseName(warehouses, row.warehouse_id, t),
                },
                {
                  id: 'packaged',
                  header: t('ui.finished_stock.packaged_at'),
                  render: (row) => formatDay(row.packaged_at, locale),
                },
                {
                  id: 'expires',
                  header: t('ui.finished_stock.expires_on'),
                  render: (row) =>
                    row.expires_on ? (
                      <>
                        {formatDay(row.expires_on, locale)}{' '}
                        {row.expires_on < day && row.quantity > 0 && (
                          <StatusBadge tone="warning" label={t('ui.purchasing.expired')} />
                        )}
                      </>
                    ) : (
                      '—'
                    ),
                },
              ]}
            />
          </>
        )}
      </section>
    </TradePage>
  );
}
