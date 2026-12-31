import { useCallback, useState } from 'react';
import { newUuid } from '../api/client';
import { useTranslate } from '../i18n/useText';
import { Callout, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import {
  createReceipt,
  listWarehouses,
  readAll,
  type ExpectedOrder,
  type GoodsReceipt,
  type NewReceipt,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { amount, isUnknownResult, optional, unitName } from './support';

/** Select value of "the warehouse of the order". */
const ORDER = 'order';

interface LineDraft {
  quantity: number;
  lot: string;
  expires: string;
}
const EMPTY: LineDraft = { quantity: Number.NaN, lot: '', expires: '' };

/** The tries of one receipt. The parent keeps it, also while the form is closed. */
export interface ReceiptAttempt {
  /** The `client_receipt_id`: the server books it one time only. */
  id: string;
  /** The contents that were sent and got no clear answer. */
  unknown: string[];
}

/** E76: books the goods of one open order. */
export function ReceiptForm({
  workspaceId,
  order,
  attempt,
  onAttempt,
  onSaved,
  onFailed,
  onCancel,
}: {
  workspaceId: string;
  order: ExpectedOrder;
  attempt?: ReceiptAttempt;
  onAttempt: (attempt: ReceiptAttempt) => void;
  /** `sure` is false when the receipt can hold the values of an earlier try. */
  onSaved: (receipt: GoodsReceipt, sure: boolean) => void;
  onFailed: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  // One id until a send succeeds, also after an edit or in a new form: when an answer got lost,
  // the server then finds the first receipt and does not book the goods a second time.
  const [clientId] = useState(() => attempt?.id ?? newUuid());
  const [lines, setLines] = useState<Record<string, LineDraft>>({});
  const [warehouse, setWarehouse] = useState(ORDER);
  const [notes, setNotes] = useState('');
  const [missing, setMissing] = useState(false);
  const warehouses = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) =>
          listWarehouses(workspaceId, { active: true, limit: 200, cursor }, signal),
        ),
      [workspaceId],
    ),
  );
  if (warehouses.status !== 'ready') return <LoadState load={warehouses} />;

  const change = (id: string, next: Partial<LineDraft>) =>
    setLines((now) => ({ ...now, [id]: { ...(now[id] ?? EMPTY), ...next } }));

  const send = async () => {
    const received = order.lines.flatMap((line) => {
      const draft = lines[line.order_line_id];
      return draft && draft.quantity > 0
        ? [
            {
              order_line_id: line.order_line_id,
              quantity: draft.quantity,
              lot_code: optional(draft.lot),
              expires_on: optional(draft.expires),
            },
          ]
        : [];
    });
    setMissing(received.length === 0);
    if (received.length === 0) return;
    const body: NewReceipt = {
      client_receipt_id: clientId,
      order_id: order.order_id,
      warehouse_id: warehouse === ORDER ? null : warehouse,
      notes: optional(notes),
      lines: received,
    };
    const content = JSON.stringify(body);
    const earlier = attempt?.unknown ?? [];
    const done = await submit.run(async () => {
      onAttempt({ id: clientId, unknown: [...earlier, content] });
      try {
        return await createReceipt(workspaceId, body, submit.keyFor(body));
      } catch (error) {
        // A clear refusal booked nothing.
        if (!isUnknownResult(error)) onAttempt({ id: clientId, unknown: earlier });
        onFailed();
        throw error;
      }
    });
    // The server compares only the lines and the quantities with an earlier try.
    if (done) {
      onSaved(
        done.value,
        earlier.every((sent) => sent === content),
      );
    }
  };

  return (
    <FormFrame
      title={t('ui.purchasing.receive_named', { number: order.order_number })}
      saveLabel={t('ui.purchasing.receive')}
      submit={submit}
      unknownText={t('ui.purchasing.receive_unknown')}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.purchasing.receive_hint')}</p>
      {order.lines.map((line) => {
        const draft = lines[line.order_line_id] ?? EMPTY;
        return (
          <FieldGroup
            key={line.order_line_id}
            legend={line.description}
            description={t('ui.purchasing.ordered_received', {
              ordered: amount(line.quantity, line.unit, t),
              received: amount(line.received_quantity, line.unit, t),
            })}
          >
            <NumberField
              label={t('ui.purchasing.receive_quantity')}
              unit={unitName(line.unit, t)}
              minValue={0}
              value={draft.quantity}
              onChange={(quantity) => change(line.order_line_id, { quantity })}
              formatOptions={{ maximumFractionDigits: 4 }}
            />
            <TextField
              label={t('ui.purchasing.lot_code')}
              value={draft.lot}
              onChange={(lot) => change(line.order_line_id, { lot })}
              maxLength={100}
            />
            <DayField
              label={t('ui.purchasing.best_before')}
              value={draft.expires}
              onChange={(expires) => change(line.order_line_id, { expires })}
            />
          </FieldGroup>
        );
      })}
      <SelectField
        label={t('ui.purchasing.warehouse')}
        value={warehouse}
        onChange={setWarehouse}
        options={[
          { value: ORDER, label: t('ui.purchasing.order_warehouse') },
          ...warehouses.data.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      {missing && (
        <Callout tone="warning" role="alert" title={t('ui.purchasing.receive_missing')} />
      )}
    </FormFrame>
  );
}
