import { useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, NumberField, StateView, StatusBadge, TextField } from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import { reverseReceipt, type GoodsReceipt, type ReceiptLine } from './api';
import { useSubmit } from './hooks';
import { FormFrame } from './parts';
import { amount, invalid, isUnknownResult, unitName } from './support';

/** What the screen knows of the order of a receipt. A receipt itself carries no names. */
export interface ReceiptOrder {
  number: string;
  /** The text of each order line by its id. */
  lines: Map<string, string>;
}

function ReversalForm({
  workspaceId,
  receiptId,
  line,
  name,
  onDone,
  onUnknown,
  onCancel,
}: {
  workspaceId: string;
  receiptId: string;
  line: ReceiptLine;
  name: string;
  onDone: () => void;
  /** No answer came: the reversal can be booked. */
  onUnknown: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [quantity, setQuantity] = useState(Number.NaN);
  const [reason, setReason] = useState('');
  const send = async () => {
    const body = { receipt_line_id: line.id, quantity, reason: reason.trim() };
    const done = await submit.run(() =>
      reverseReceipt(workspaceId, receiptId, body, submit.keyFor(body)).catch((error: unknown) => {
        if (isUnknownResult(error)) onUnknown();
        throw error;
      }),
    );
    if (done) onDone();
  };
  return (
    <FormFrame
      title={t('ui.purchasing.reverse_named', { name })}
      saveLabel={t('ui.purchasing.reverse')}
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.purchasing.reverse_hint')}</p>
      <NumberField
        label={t('ui.purchasing.reverse_quantity')}
        unit={unitName(line.unit, t)}
        minValue={0}
        isRequired
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(submit.error, '/quantity', t)}
      />
      <TextField
        label={t('ui.purchasing.reason')}
        value={reason}
        onChange={setReason}
        maxLength={500}
        isRequired
      />
    </FormFrame>
  );
}

/** Goods receipts, newest first, with the reversal of a line. */
export function ReceiptList({
  workspaceId,
  receipts,
  canReverse,
  orderOf,
  onReversed,
}: {
  workspaceId: string;
  receipts: GoodsReceipt[];
  canReverse: boolean;
  orderOf: (receipt: GoodsReceipt) => ReceiptOrder | undefined;
  /** Loads the receipts again, also after a reversal that got no answer. */
  onReversed: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [reversing, setReversing] = useState<string | null>(null);
  const [reversed, setReversed] = useState<'done' | 'unknown' | null>(null);
  // The list that was on screen when an answer got lost: no other try before a newer list.
  const [outdated, setOutdated] = useState<GoodsReceipt[] | null>(null);
  if (receipts.length === 0) {
    return <StateView kind="empty" title={t('ui.purchasing.empty_receipts')} />;
  }
  return (
    <>
      {reversed === 'done' && <Callout tone="success" title={t('ui.purchasing.reversed_done')} />}
      {reversed === 'unknown' && (
        <Callout tone="warning" role="alert" title={t('ui.purchasing.reverse_unknown')} />
      )}
      <List className="trade-cards">
        {receipts.map((receipt) => {
          const order = orderOf(receipt);
          const time = formatDateTime(receipt.received_at, locale);
          return (
            <ListItem key={receipt.id} className="trade-card">
              <Heading level={3}>{order ? `${order.number} · ${time}` : time}</Heading>
              {receipt.notes && <p className="trade-muted">{receipt.notes}</p>}
              <List className="trade-lines">
                {receipt.lines.map((line, index) => {
                  const name =
                    order?.lines.get(line.order_line_id) ||
                    t('ui.purchasing.line_named', { n: index + 1 });
                  return (
                    <ListItem key={line.id}>
                      <div className="trade-line">
                        <strong>{name}</strong>
                        <span>{amount(line.quantity, line.unit, t)}</span>
                        {line.reversed_quantity > 0 && (
                          <StatusBadge
                            tone="neutral"
                            label={t('ui.purchasing.reversed_amount', {
                              amount: amount(line.reversed_quantity, line.unit, t),
                            })}
                          />
                        )}
                        {line.over_tolerance && (
                          <StatusBadge tone="warning" label={t('ui.purchasing.over_tolerance')} />
                        )}
                        {canReverse &&
                          reversing !== line.id &&
                          line.reversed_quantity < line.quantity && (
                            <Button
                              variant="secondary"
                              size="sm"
                              isDisabled={outdated === receipts}
                              aria-label={t('ui.purchasing.reverse_named', { name })}
                              onPress={() => {
                                setReversed(null);
                                setReversing(line.id);
                              }}
                            >
                              {t('ui.purchasing.reverse')}
                            </Button>
                          )}
                      </div>
                      {reversing === line.id && (
                        <ReversalForm
                          workspaceId={workspaceId}
                          receiptId={receipt.id}
                          line={line}
                          name={name}
                          onDone={() => {
                            setReversing(null);
                            setReversed('done');
                            onReversed();
                          }}
                          onUnknown={() => {
                            setReversing(null);
                            setReversed('unknown');
                            setOutdated(receipts);
                            onReversed();
                          }}
                          onCancel={() => setReversing(null)}
                        />
                      )}
                    </ListItem>
                  );
                })}
              </List>
            </ListItem>
          );
        })}
      </List>
    </>
  );
}
