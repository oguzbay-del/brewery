import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, StateView } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { purchaseOrderHash } from '../shell/screenLinks';
import { listOpenOrders, listOrders, listReceipts, type ExpectedOrder } from './api';
import { useLoad } from './hooks';
import { LoadState, OrderStatus, TradePage } from './parts';
import { ReceiptForm } from './ReceiptForm';
import { ReceiptList, type ReceiptOrder } from './ReceiptList';
import { amount, type TradeAccess } from './support';

function ExpectedOrderCard({
  order,
  access,
  onReceive,
}: {
  order: ExpectedOrder;
  access: TradeAccess;
  /** Missing without the permission to move stock. */
  onReceive?: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  return (
    <ListItem className="trade-card">
      <div className="trade-card__header">
        <Heading level={3}>
          {access.can('cost.view') ? (
            <TextLink href={purchaseOrderHash(order.order_id)}>{order.order_number}</TextLink>
          ) : (
            order.order_number
          )}
        </Heading>
        <span>{order.supplier_name}</span>
        <OrderStatus status={order.status} />
      </div>
      <p className="trade-muted">
        {order.confirmed_date
          ? t('ui.purchasing.confirmed_on', { date: formatDay(order.confirmed_date, locale) })
          : order.expected_date
            ? t('ui.purchasing.expected_on', { date: formatDay(order.expected_date, locale) })
            : t('ui.purchasing.no_date')}
      </p>
      <List className="trade-lines">
        {order.lines.map((line) => (
          <ListItem key={line.order_line_id} className="trade-line">
            <strong>{line.description}</strong>
            <span>
              {t('ui.purchasing.ordered_received', {
                ordered: amount(line.quantity, line.unit, t),
                received: amount(line.received_quantity, line.unit, t),
              })}
            </span>
          </ListItem>
        ))}
      </List>
      {onReceive && (
        <div className="trade-actions">
          <Button
            aria-label={t('ui.purchasing.receive_named', { number: order.order_number })}
            onPress={onReceive}
          >
            {t('ui.purchasing.receive')}
          </Button>
        </div>
      )}
    </ListItem>
  );
}

/** E76: the orders that wait for goods, the goods receipt and the last receipts. */
export function ReceivingScreen({
  workspaceId,
  access,
  orderId,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** The `order` query parameter: opens the receipt of this order. */
  orderId?: string;
}) {
  const t = useTranslate();
  const [selected, setSelected] = useState<string | null>(orderId ?? null);
  const [booked, setBooked] = useState<{ over: boolean } | null>(null);
  const canMove = access.canWrite && access.can('stock.move');
  const canSeeOrders = access.can('cost.view');
  const open = useLoad(
    useCallback((signal: AbortSignal) => listOpenOrders(workspaceId, signal), [workspaceId]),
  );
  const receipts = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [rows, orders] = await Promise.all([
          listReceipts(workspaceId, undefined, signal),
          // A complete order is not an open order any more, and a receipt has no names. The
          // order list needs `cost.view`; a failure leaves these receipts without a name.
          canSeeOrders
            ? listOrders(workspaceId, { limit: 200 }, signal).then(
                (page) => page.items,
                () => [],
              )
            : [],
        ]);
        return { rows, orders };
      },
      [workspaceId, canSeeOrders],
    ),
  );
  const order =
    open.status === 'ready' ? open.data.find((item) => item.order_id === selected) : undefined;

  const names = new Map<string, ReceiptOrder>();
  if (receipts.status === 'ready') {
    for (const item of receipts.data.orders) {
      names.set(item.id, {
        number: item.order_number,
        lines: new Map(item.lines.map((line) => [line.id, line.description])),
      });
    }
  }
  if (open.status === 'ready') {
    for (const item of open.data) {
      names.set(item.order_id, {
        number: item.order_number,
        lines: new Map(item.lines.map((line) => [line.order_line_id, line.description])),
      });
    }
  }
  const reload = () => {
    open.reload();
    receipts.reload();
  };

  return (
    <TradePage
      title={t('ui.purchasing.title_receiving')}
      description={t('ui.purchasing.receiving_body')}
    >
      {booked && (
        <Callout
          tone={booked.over ? 'warning' : 'success'}
          title={t(booked.over ? 'ui.purchasing.received_over' : 'ui.purchasing.received_done')}
        />
      )}
      {canMove && order && (
        <ReceiptForm
          key={order.order_id}
          workspaceId={workspaceId}
          order={order}
          onSaved={(receipt) => {
            setSelected(null);
            setBooked({ over: receipt.lines.some((line) => line.over_tolerance) });
            reload();
          }}
          onCancel={() => setSelected(null)}
        />
      )}
      {open.status !== 'ready' ? (
        <LoadState load={open} />
      ) : open.data.length === 0 ? (
        <StateView kind="empty" title={t('ui.purchasing.empty_receiving')} />
      ) : (
        <List className="trade-cards">
          {open.data.map((item) => (
            <ExpectedOrderCard
              key={item.order_id}
              order={item}
              access={access}
              onReceive={
                canMove && item.order_id !== order?.order_id
                  ? () => {
                      setBooked(null);
                      setSelected(item.order_id);
                    }
                  : undefined
              }
            />
          ))}
        </List>
      )}
      <section className="trade-section">
        <Heading level={2}>{t('ui.purchasing.last_receipts')}</Heading>
        {receipts.status !== 'ready' ? (
          <LoadState load={receipts} />
        ) : (
          <ReceiptList
            workspaceId={workspaceId}
            receipts={receipts.data.rows}
            canReverse={canMove}
            orderOf={(receipt) => names.get(receipt.order_id)}
            onReversed={reload}
          />
        )}
      </section>
    </TradePage>
  );
}
