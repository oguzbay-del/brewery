import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable } from '../kit';
import { DescList, Detail, Heading, Term, TextLink } from '../kit/Elements/Elements';
import { purchaseOrdersHash, receivingHash, supplierHash } from '../shell/screenLinks';
import { getOrder, getOrderPdf, listItems, listReceipts, readAll, type PurchaseOrder } from './api';
import { DownloadButton } from './files';
import { useLoad } from './hooks';
import { OrderActions } from './OrderActions';
import { OrderForm } from './OrderForm';
import { LoadState, OrderStatus, StaleDraft, TradePage } from './parts';
import { ReceiptList } from './ReceiptList';
import { amount, money, type TradeAccess } from './support';

function OrderSummary({ order }: { order: PurchaseOrder }) {
  const t = useTranslate();
  const locale = useLocale();
  const day = (value: string | null | undefined) => (value ? formatDay(value, locale) : null);
  const foreign = order.currency !== order.base_currency;
  const fields: [string, string | null | undefined][] = [
    ['order_date', day(order.order_date)],
    ['expected_date', day(order.expected_date)],
    ['confirmed_date', day(order.confirmed_date)],
    ['payment_terms', order.payment_terms],
    ['delivery_terms', order.delivery_terms],
    ['notes', order.notes],
    ['subtotal', money(order.subtotal, order.currency)],
    ['tax_total', money(order.tax_total, order.currency)],
    ['total', money(order.total_amount, order.currency)],
    ['base_total', foreign ? money(order.base_amount, order.base_currency) : null],
  ];
  return (
    <DescList>
      <Term>{t('ui.purchasing.status')}</Term>
      <Detail>
        <OrderStatus status={order.status} />
      </Detail>
      <Term>{t('ui.purchasing.supplier')}</Term>
      <Detail>
        <TextLink href={supplierHash(order.supplier_id)}>{order.supplier_name}</TextLink>
      </Detail>
      {fields
        .filter(([, value]) => value)
        .flatMap(([field, value]) => [
          <Term key={`${field}-term`}>{t(`ui.purchasing.${field}`)}</Term>,
          <Detail key={field}>{value}</Detail>,
        ])}
    </DescList>
  );
}

function OrderLines({ workspaceId, order }: { workspaceId: string; order: PurchaseOrder }) {
  const t = useTranslate();
  // A line with an item can have no text of its own; then the name of the item shows.
  const nameless = order.lines.some((line) => !line.description && line.item_id);
  const items = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        nameless
          ? readAll((cursor) => listItems(workspaceId, { limit: 200, cursor }, signal))
          : Promise.resolve([]),
      [workspaceId, nameless],
    ),
  );
  const names = new Map(
    items.status === 'ready' ? items.data.map((item) => [item.id, item.name]) : [],
  );
  return (
    <DataTable
      aria-label={t('ui.purchasing.lines')}
      rows={order.lines.map((line) => ({
        ...line,
        text: line.description || names.get(line.item_id ?? '') || t('ui.purchasing.item'),
      }))}
      columns={[
        {
          id: 'item',
          header: t('ui.purchasing.item'),
          isRowHeader: true,
          render: (line) => line.text,
        },
        {
          id: 'quantity',
          header: t('ui.purchasing.quantity'),
          numeric: true,
          render: (line) => amount(line.quantity, line.unit, t),
        },
        {
          id: 'received',
          header: t('ui.purchasing.received'),
          numeric: true,
          render: (line) => amount(line.received_quantity, line.unit, t),
        },
        {
          id: 'price',
          header: t('ui.purchasing.unit_price'),
          numeric: true,
          render: (line) => money(line.unit_price, order.currency),
        },
        {
          id: 'discount',
          header: t('ui.purchasing.discount_pct'),
          numeric: true,
          render: (line) => amount(line.discount_pct, null, t),
        },
        {
          id: 'tax',
          header: t('ui.purchasing.tax_rate'),
          numeric: true,
          render: (line) => amount(line.tax_rate, null, t),
        },
        {
          id: 'total',
          header: t('ui.purchasing.total'),
          numeric: true,
          render: (line) => money(line.line_total, order.currency),
        },
      ]}
    />
  );
}

const RECEIVABLE = ['approved', 'sent', 'confirmed', 'partially_received'];
/** The server makes the file for the supplier only after the approval. */
const PRINTABLE = [...RECEIVABLE, 'received', 'closed'];

/** E75: one purchase order with its steps, its approval and its receipts. */
export function OrderDetailScreen({
  workspaceId,
  orderId,
  access,
}: {
  workspaceId: string;
  orderId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'stale' | 'draft' | null>(null);
  const order = useLoad(
    useCallback(
      (signal: AbortSignal) => getOrder(workspaceId, orderId, signal),
      [workspaceId, orderId],
    ),
  );
  const receipts = useLoad(
    useCallback(
      (signal: AbortSignal) => listReceipts(workspaceId, orderId, signal),
      [workspaceId, orderId],
    ),
  );
  const back = <TextLink href={purchaseOrdersHash()}>{t('ui.purchasing.title_orders')}</TextLink>;

  if (order.status !== 'ready') {
    return (
      <TradePage title={t('ui.purchasing.order')} actions={back}>
        <LoadState load={order} />
      </TradePage>
    );
  }
  const close = (next: 'saved' | 'stale' | null, reload = next !== null) => {
    setEditing(false);
    setNotice(next);
    if (reload) order.reload();
  };
  const { data } = order;
  const canEdit =
    access.canWrite &&
    access.can('purchasing.manage') &&
    (data.status === 'draft' || data.status === 'rejected');
  return (
    <TradePage
      title={data.order_number}
      actions={
        <>
          {back}
          {RECEIVABLE.includes(data.status) && access.canWrite && access.can('stock.move') && (
            <TextLink look="button" href={receivingHash(orderId)}>
              {t('ui.purchasing.receive')}
            </TextLink>
          )}
          {PRINTABLE.includes(data.status) && (
            <DownloadButton
              label={t('ui.purchasing.download_pdf')}
              name={`${data.order_number}.pdf`}
              load={() => getOrderPdf(workspaceId, orderId, locale.startsWith('tr') ? 'tr' : 'en')}
            />
          )}
          {canEdit && !editing && (
            <Button
              variant="secondary"
              onPress={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
              {t('ui.purchasing.edit')}
            </Button>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && (
        <Callout tone="warning" role="alert" title={t('ui.purchasing.stale')} />
      )}
      {notice === 'draft' && <StaleDraft onLoad={() => close(null, true)} />}
      {data.status === 'rejected' && data.rejection_reason && (
        <Callout tone="error" title={t('ui.purchasing.rejection_reason')}>
          {data.rejection_reason}
        </Callout>
      )}
      {editing ? (
        <OrderForm
          workspaceId={workspaceId}
          order={data}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'draft')}
          onStale={() => setNotice('draft')}
        />
      ) : (
        <>
          {/* The key closes an open step when the order has a new version. */}
          <OrderActions
            key={data.version}
            workspaceId={workspaceId}
            order={data}
            access={access}
            onDone={() => close('saved')}
            onStale={(draft) => (draft ? setNotice('draft') : close('stale'))}
          />
          <OrderSummary order={data} />
          <section className="trade-section">
            <Heading level={2}>{t('ui.purchasing.lines')}</Heading>
            <OrderLines workspaceId={workspaceId} order={data} />
          </section>
        </>
      )}
      <section className="trade-section">
        <Heading level={2}>{t('ui.purchasing.receipts')}</Heading>
        {receipts.status !== 'ready' ? (
          <LoadState load={receipts} />
        ) : (
          <ReceiptList
            workspaceId={workspaceId}
            receipts={receipts.data}
            canReverse={access.canWrite && access.can('stock.move')}
            orderOf={() => ({
              number: data.order_number,
              lines: new Map(data.lines.map((line) => [line.id, line.description])),
            })}
            onReversed={() => {
              receipts.reload();
              order.reload();
            }}
          />
        )}
      </section>
    </TradePage>
  );
}
