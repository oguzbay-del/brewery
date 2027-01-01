import { useCallback, useState } from 'react';
import { ApiError } from '../api/errors';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, DataTable, TextField, type DataTableColumn } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { customerHash, salesOrdersHash } from '../shell/screenLinks';
import {
  decideSalesOrder,
  getSalesOrder,
  repeatSalesOrder,
  stepSalesOrder,
  type SalesOrder,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { OrderCopyForm } from './OrderCopyForm';
import { Facts, FormFrame, LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople } from './people';
import { SalesOrderForm } from './SalesOrderForm';
import { amount, errorKey, money, type TradeAccess, type Translate } from './support';

export type SalesStep = 'approve' | 'reject' | 'submit' | 'reserve' | 'revise' | 'cancel';
type Action = SalesStep | 'edit' | 'repeat';

/**
 * The steps to offer for the status of an order. The server decides again (`check_step`): this
 * only keeps a button that it would refuse off the screen.
 */
export function salesStepsOf(order: SalesOrder, access: TradeAccess): SalesStep[] {
  if (!access.canWrite || !access.can('sales.manage')) return [];
  const { status } = order;
  const steps: SalesStep[] = [];
  if (status === 'pending_approval' && access.can('sales.approve')) {
    steps.push('approve');
    // Nobody rejects an own order; the seller revises or cancels it.
    if (!access.userId || order.created_by !== access.userId) steps.push('reject');
  }
  if (status === 'draft' || status === 'rejected') steps.push('submit');
  if (
    status === 'approved' &&
    order.lines.some((line) => line.reserved_quantity < line.remaining_quantity)
  ) {
    steps.push('reserve');
  }
  if (status === 'pending_approval' || status === 'approved') steps.push('revise');
  if (['draft', 'pending_approval', 'approved', 'rejected'].includes(status)) steps.push('cancel');
  return steps;
}

const PRIMARY: readonly Action[] = ['approve', 'submit', 'reserve'];

/** The products that the stock does not cover, from the answer of the server. */
function shortageText(error: unknown, order: SalesOrder, t: Translate): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const missing = error.errors.flatMap((issue) => {
    const index = /^\/lines\/(\d+)\/quantity$/.exec(issue.field)?.[1];
    const line = index === undefined ? undefined : order.lines[Number(index)];
    const count = (issue.params as { missing?: unknown } | null | undefined)?.missing;
    return issue.code === 'insufficient_stock' && line && typeof count === 'number'
      ? [t('ui.sales_order.missing', { name: line.product_name, count: formatNumber(count) })]
      : [];
  });
  return missing.length > 0
    ? t('ui.sales_order.error_stock', { lines: missing.join(', ') })
    : undefined;
}

function StepForm({
  workspaceId,
  order,
  step,
  onDone,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  order: SalesOrder;
  step: SalesStep;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  const label = t(`ui.sales_order.step_${step}`);
  const asks = step !== 'submit' && step !== 'reserve';
  // The server asks for a reason only when the approver wrote the order.
  const isRequired = step !== 'approve' || errorKey(submit.error) === 'ui.purchasing.error_reason';
  const send = () => {
    const text = reason.trim() || null;
    // The version of the order stops a second step after a lost answer.
    void submit.save(
      () =>
        step === 'approve' || step === 'reject'
          ? decideSalesOrder(workspaceId, order, { decision: step, reason: text })
          : stepSalesOrder(workspaceId, order, { action: step, reason: asks ? text : null }),
      onDone,
      onStale,
    );
  };
  return (
    <FormFrame
      title={label}
      saveLabel={label}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      refusedText={shortageText(submit.error, order, t)}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t(`ui.sales_order.hint_${step}`)}</p>
      {asks && (
        <TextField
          label={t('ui.purchasing.reason')}
          value={reason}
          onChange={setReason}
          maxLength={500}
          isRequired={isRequired}
        />
      )}
    </FormFrame>
  );
}

function OrderLines({ order, seesPrices }: { order: SalesOrder; seesPrices: boolean }) {
  const t = useTranslate();
  type Line = SalesOrder['lines'][number];
  const count = (id: string, header: string, value: (line: Line) => number) => ({
    id,
    header,
    numeric: true,
    render: (line: Line) => formatNumber(value(line)),
  });
  const price = (id: string, header: string, value: (line: Line) => number | null | undefined) => ({
    id,
    header,
    numeric: true,
    render: (line: Line) => {
      const found = value(line);
      return found == null ? '—' : money(found, order.currency);
    },
  });
  const percent = (
    id: string,
    header: string,
    value: (line: Line) => number | null | undefined,
  ) => ({
    id,
    header,
    numeric: true,
    render: (line: Line) => {
      const found = value(line);
      return found == null ? '—' : amount(found, null, t);
    },
  });
  const columns: DataTableColumn<Line>[] = [
    {
      id: 'product',
      header: t('ui.finished_stock.product'),
      isRowHeader: true,
      render: (line) =>
        line.kind === 'sale'
          ? line.product_name
          : [line.product_name, t(`ui.sales_order.kind_${line.kind}`), line.free_reason]
              .filter((text) => text)
              .join(' · '),
    },
    count('quantity', t('ui.finished_stock.quantity'), (line) => line.quantity),
    count('reserved', t('ui.sales_order.reserved'), (line) => line.reserved_quantity),
    count('delivered', t('ui.sales_order.delivered'), (line) => line.delivered_quantity),
    count('remaining', t('ui.sales_order.remaining'), (line) => line.remaining_quantity),
  ];
  if (order.lines.some((line) => line.available_quantity != null)) {
    columns.push(
      count('available', t('ui.sales_order.available'), (line) => line.available_quantity ?? 0),
    );
  }
  if (seesPrices) {
    columns.push(
      price('list', t('ui.sales_order.list_price'), (line) => line.list_price),
      price('price', t('ui.purchasing.unit_price'), (line) => line.unit_price),
      percent('discount', t('ui.purchasing.discount_pct'), (line) => line.discount_pct),
      percent('tax', t('ui.purchasing.tax_rate'), (line) => line.tax_rate),
      price('total', t('ui.purchasing.total'), (line) => line.line_total),
    );
  }
  return <DataTable aria-label={t('ui.purchasing.lines')} rows={order.lines} columns={columns} />;
}

/** E67: one sales order with its approval, its stock and its steps. */
export function SalesOrderScreen({
  workspaceId,
  orderId,
  access,
  onOpen,
}: {
  workspaceId: string;
  orderId: string;
  access: TradeAccess;
  /** Opens the draft that repeats the order. */
  onOpen: (orderId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getSalesOrder(workspaceId, orderId, signal),
      [workspaceId, orderId],
    ),
  );
  const back = <TextLink href={salesOrdersHash()}>{t('ui.sales_order.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.sales_order.order')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const order = load.data;
  const seesPrices = access.can('sales.manage');
  const canManage = access.canWrite && seesPrices;
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form = {
    workspaceId,
    order,
    onCancel: () => close(null, true),
    onStale: () => setNotice('stale'),
  };
  const sum = (value: number | null | undefined) =>
    value == null ? null : money(value, order.currency);
  const actions: Action[] = salesStepsOf(order, access);
  if (canManage && (order.status === 'draft' || order.status === 'rejected')) actions.push('edit');
  // A repeated order takes only the sold lines.
  if (canManage && order.lines.some((line) => line.kind === 'sale')) actions.push('repeat');

  return (
    <TradePage title={order.order_number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {order.status === 'rejected' && order.rejection_reason && (
        <Callout tone="error" title={t('ui.purchasing.rejection_reason')}>
          {order.rejection_reason}
        </Callout>
      )}
      {order.warnings.includes('licence_missing') && (
        <Callout tone="warning" title={t('ui.sales_order.warning_licence_missing')} />
      )}
      {order.approval_reasons.length > 0 && (
        <Callout tone="info" title={t('ui.sales_order.approval_reasons')}>
          <List className="trade-lines">
            {order.approval_reasons.map((reason) => (
              <ListItem key={reason}>{t(`ui.sales_order.reason_${reason}`)}</ListItem>
            ))}
          </List>
        </Callout>
      )}
      {open === 'edit' ? (
        <SalesOrderForm {...form} access={access} onSaved={() => close('saved')} />
      ) : open === 'repeat' ? (
        <OrderCopyForm
          workspaceId={workspaceId}
          customerId={order.customer_id}
          title={t('ui.sales_order.step_repeat')}
          hint={t('ui.sales_order.hint_repeat')}
          emptyPointLabel={t('ui.sales_order.same_point')}
          write={(body, key) => repeatSalesOrder(workspaceId, orderId, body, key)}
          onSaved={(copy) => onOpen(copy.id)}
          onCancel={() => close(null)}
        />
      ) : open ? (
        <StepForm key={open} {...form} step={open} onDone={() => close('saved')} />
      ) : (
        actions.length > 0 && (
          <div className="trade-actions">
            {actions.map((action) => (
              <Button
                key={action}
                variant={
                  PRIMARY.includes(action)
                    ? 'primary'
                    : action === 'cancel'
                      ? 'destructive'
                      : 'secondary'
                }
                onPress={() => {
                  setNotice(null);
                  setOpen(action);
                }}
              >
                {t(action === 'edit' ? 'ui.purchasing.edit' : `ui.sales_order.step_${action}`)}
              </Button>
            ))}
          </div>
        )
      )}
      {open !== 'edit' && (
        <>
          <Facts
            fields={[
              [
                t('ui.purchasing.status'),
                <RecordStatus key="status" of="sales_order" status={order.status} />,
              ],
              [
                t('ui.customer.customer'),
                <TextLink key="customer" href={customerHash(order.customer_id)}>
                  {order.customer_name}
                </TextLink>,
              ],
              [t('ui.sales_order.delivery_point'), order.delivery_point_name],
              [t('ui.purchasing.order_date'), formatDay(order.order_date, locale)],
              [
                t('ui.sales_order.requested_date'),
                order.requested_date && formatDay(order.requested_date, locale),
              ],
              [t('ui.sales_order.on_shortage'), t(`ui.sales_order.shortage_${order.on_shortage}`)],
              [t('ui.sales_order.revision'), order.revision],
              [
                t('ui.sales_order.approved'),
                order.approved_at &&
                  (order.approved_by
                    ? `${formatDateTime(order.approved_at, locale)} · ${people.name(order.approved_by)}`
                    : formatDateTime(order.approved_at, locale)),
              ],
              [t('ui.sales_order.cancel_reason'), order.cancel_reason],
              [t('ui.purchasing.notes'), order.notes],
              [t('ui.purchasing.subtotal'), sum(order.subtotal)],
              [t('ui.sales_order.discount_total'), sum(order.discount_total)],
              [t('ui.purchasing.tax_total'), sum(order.tax_total)],
              [t('ui.purchasing.total'), sum(order.total_amount)],
              [t('ui.sales_order.deposit_total'), sum(order.deposit_total)],
            ]}
          />
          <section className="trade-section">
            <Heading level={2}>{t('ui.purchasing.lines')}</Heading>
            <OrderLines order={order} seesPrices={seesPrices} />
          </section>
        </>
      )}
    </TradePage>
  );
}
