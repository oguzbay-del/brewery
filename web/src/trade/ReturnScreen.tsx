import { useCallback, useState } from 'react';
import { ApiError } from '../api/errors';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { complaintHash, customerHash, RETURNS_HASH } from '../shell/screenLinks';
import {
  cancelReturn,
  compensateReturn,
  decideReturn,
  getReturn,
  listWarehouses,
  readAll,
  receiveReturn,
  type CustomerReturn,
  type ReturnLine,
  type Warehouse,
} from './api';
import { CompensationForm, compensationFacts, ReplacementLink } from './CompensationForm';
import { warehouseName } from './FinishedStockScreen';
import { useLoad, useSubmit } from './hooks';
import { Facts, FormFrame, LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople } from './people';
import { LotField, NONE, useGoods, type Goods } from './references';
import { ReturnForm, WarehouseField } from './ReturnForm';
import { invalid, optional, seesCustomers, type TradeAccess, type Translate } from './support';

const DECISIONS = ['resellable', 'destroy', 'reprocess'] as const;

interface FormProps {
  workspaceId: string;
  record: CustomerReturn;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}

function lineName(line: ReturnLine, t: Translate): string {
  return (
    [line.product_name, line.lot_code].filter((text) => text).join(' · ') ||
    t('ui.complaint.unknown')
  );
}

/** What arrived. The goods then wait for a decision, apart from the finished stock. */
function ReceiveForm({
  workspaceId,
  record,
  warehouses,
  goods,
  onDone,
  onCancel,
  onStale,
}: FormProps & { warehouses: Warehouse[]; goods: Goods }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [warehouse, setWarehouse] = useState(record.warehouse_id ?? '');
  const [lines, setLines] = useState(() =>
    record.lines.map((line) => ({ line, quantity: Number.NaN, lot: line.lot_id ?? NONE })),
  );
  const [empty, setEmpty] = useState(false);
  const change = (id: string, next: { quantity?: number; lot?: string }) =>
    setLines((now) => now.map((item) => (item.line.id === id ? { ...item, ...next } : item)));
  // A line that did not arrive is not in the answer.
  const arrived = lines.filter((item) => item.quantity > 0);
  const send = () => {
    setEmpty(arrived.length === 0);
    if (arrived.length === 0) return;
    void submit.save(
      () =>
        receiveReturn(workspaceId, record, {
          warehouse_id: warehouse || null,
          lines: arrived.map((item) => ({
            line_id: item.line.id,
            quantity: item.quantity,
            lot_id: item.lot === NONE ? null : item.lot,
          })),
        }),
      onDone,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t('ui.customer_return.receive')}
      saveLabel={t('ui.customer_return.receive')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.customer_return.receive_hint')}</p>
      {empty && (
        <Callout tone="error" role="alert" title={t('ui.customer_return.receive_missing')} />
      )}
      <WarehouseField
        warehouses={warehouses}
        value={warehouse}
        onChange={setWarehouse}
        isRequired
        {...invalid(error, '/warehouse_id', t)}
      />
      {lines.map(({ line, quantity, lot }) => {
        const index = arrived.findIndex((item) => item.line.id === line.id);
        return (
          <FieldGroup key={line.id} legend={lineName(line, t)}>
            <NumberField
              label={t('ui.customer_return.quantity_received')}
              description={t('ui.customer_return.expected_count', {
                count: formatNumber(line.quantity_expected),
              })}
              minValue={0}
              maxValue={1_000_000}
              value={quantity}
              onChange={(value) => change(line.id, { quantity: value })}
              formatOptions={{ maximumFractionDigits: 0 }}
              {...invalid(error, `/lines/${index}/quantity`, t)}
            />
            {goods.lots.length > 0 && (
              <LotField
                lots={goods.lots}
                productId={line.product_id}
                value={lot}
                onChange={(value) => change(line.id, { lot: value })}
                currentCode={line.lot_code}
                {...invalid(error, `/lines/${index}/lot_id`, t)}
              />
            )}
          </FieldGroup>
        );
      })}
    </FormFrame>
  );
}

function DecisionForm({
  workspaceId,
  record,
  line,
  goods,
  canRelease,
  onDone,
  onCancel,
  onStale,
}: FormProps & { line: ReturnLine; goods: Goods; canRelease: boolean }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [decision, setDecision] = useState('');
  const [quantity, setQuantity] = useState(line.quantity_held);
  const [lot, setLot] = useState(NONE);
  const [reason, setReason] = useState('');
  const send = () =>
    void submit.save(
      () =>
        decideReturn(workspaceId, record, {
          line_id: line.id,
          decision,
          quantity,
          lot_id: lot === NONE ? null : lot,
          reason: optional(reason),
        }),
      onDone,
      onStale,
    );
  const tooMany =
    error instanceof ApiError && error.errors.some((issue) => issue.code === 'insufficient_stock');
  return (
    <FormFrame
      title={t('ui.customer_return.decide_named', { name: lineName(line, t) })}
      saveLabel={t('ui.customer_return.decide')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      refusedText={tooMany ? t('ui.customer_return.error_held') : undefined}
      onSubmit={send}
      onCancel={onCancel}
    >
      {!canRelease && <p className="trade-muted">{t('ui.customer_return.release_hint')}</p>}
      <SelectField
        label={t('ui.customer_return.decision')}
        isRequired
        value={decision || null}
        onChange={setDecision}
        options={DECISIONS.filter((value) => canRelease || value !== 'resellable').map((value) => ({
          value,
          label: t(`ui.customer_return.move_${value}`),
        }))}
      />
      {decision && <p className="trade-muted">{t(`ui.customer_return.hint_${decision}`)}</p>}
      <NumberField
        label={t('ui.finished_stock.quantity')}
        minValue={1}
        maxValue={line.quantity_held}
        isRequired
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
      />
      {!line.lot_id && (
        <LotField
          lots={goods.lots}
          productId={line.product_id}
          value={lot}
          onChange={setLot}
          {...invalid(error, '/lot_id', t)}
        />
      )}
      <TextField
        label={t('ui.purchasing.reason')}
        value={reason}
        onChange={setReason}
        maxLength={500}
        isRequired={decision !== 'resellable'}
      />
    </FormFrame>
  );
}

function CancelForm({ workspaceId, record, onDone, onCancel, onStale }: FormProps) {
  const t = useTranslate();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  return (
    <FormFrame
      title={t('ui.customer_return.cancel')}
      saveLabel={t('ui.customer_return.cancel')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={() =>
        void submit.save(
          () => cancelReturn(workspaceId, record, { reason: reason.trim() }),
          onDone,
          onStale,
        )
      }
      onCancel={onCancel}
    >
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

type Action = 'receive' | 'edit' | 'cancel' | 'compensation';

/** The actions that the server allows in the status of the return. */
export function returnActionsOf(record: CustomerReturn, access: TradeAccess): Action[] {
  if (!access.canWrite) return [];
  const actions: Action[] = [];
  if (record.status === 'expected' && access.can('complaints.return')) {
    actions.push('receive', 'edit');
    if (record.compensation_kind === 'none') actions.push('cancel');
  }
  if (
    record.status !== 'cancelled' &&
    access.can('complaints.manage') &&
    access.can('sales.approve')
  ) {
    actions.push('compensation');
  }
  return actions;
}

/** E87: one customer return: the arrival, and the decision about each line. */
export function ReturnScreen({
  workspaceId,
  returnId,
  access,
}: {
  workspaceId: string;
  returnId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const goods = useGoods(workspaceId, access);
  const [open, setOpen] = useState<Action | { line: string } | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const seesWarehouses = [
    'purchasing.view',
    'sales.view',
    'packaging.view',
    'warehouse.manage',
  ].some((permission) => access.can(permission));
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [record, warehouses] = await Promise.all([
          getReturn(workspaceId, returnId, signal),
          seesWarehouses
            ? readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal))
            : [],
        ]);
        return { record, warehouses };
      },
      [workspaceId, returnId, seesWarehouses],
    ),
  );
  const back = <TextLink href={RETURNS_HASH}>{t('ui.customer_return.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.customer_return.return')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const { record, warehouses } = load.data;
  const show = (next: Action | { line: string }) => {
    setNotice(null);
    setOpen(next);
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form: FormProps = {
    workspaceId,
    record,
    onDone: () => close('saved'),
    onCancel: () => close(null, true),
    onStale: () => setNotice('stale'),
  };
  const deciding =
    open && typeof open === 'object' ? record.lines.find((line) => line.id === open.line) : null;
  const canDecide =
    access.canWrite &&
    record.status === 'received' &&
    access.can('complaints.manage') &&
    access.can('complaints.return');
  // The lots are a part of these two forms only.
  const needsGoods = open === 'receive' || deciding;
  return (
    <TradePage title={record.number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {record.status === 'received' && (
        <Callout tone="info" title={t('ui.customer_return.waiting')} />
      )}
      {open === null ? (
        <div className="trade-actions">
          {returnActionsOf(record, access).map((action) => (
            <Button
              key={action}
              variant={
                action === 'receive' ? 'primary' : action === 'cancel' ? 'destructive' : 'secondary'
              }
              onPress={() => show(action)}
            >
              {t(
                action === 'edit'
                  ? 'ui.purchasing.edit'
                  : action === 'compensation'
                    ? 'ui.complaint.compensation'
                    : `ui.customer_return.${action}`,
              )}
            </Button>
          ))}
          <ReplacementLink record={record} customerId={record.customer_id} access={access} />
        </div>
      ) : needsGoods && goods.status !== 'ready' ? (
        <LoadState load={goods} />
      ) : open === 'receive' && goods.status === 'ready' ? (
        <ReceiveForm {...form} warehouses={warehouses} goods={goods.data} />
      ) : deciding && goods.status === 'ready' ? (
        <DecisionForm
          key={deciding.id}
          {...form}
          line={deciding}
          goods={goods.data}
          canRelease={access.can('release.approve')}
        />
      ) : open === 'edit' ? (
        <ReturnForm
          workspaceId={workspaceId}
          record={record}
          access={access}
          onSaved={() => close('saved')}
          onCancel={form.onCancel}
          onStale={form.onStale}
        />
      ) : open === 'cancel' ? (
        <CancelForm {...form} />
      ) : (
        open === 'compensation' && (
          <CompensationForm
            record={record}
            write={(body) => compensateReturn(workspaceId, record, body)}
            onDone={form.onDone}
            onCancel={form.onCancel}
            onStale={form.onStale}
          />
        )
      )}
      <Facts
        fields={[
          [
            t('ui.purchasing.status'),
            <RecordStatus key="status" of="customer_return" status={record.status} />,
          ],
          [
            t('ui.customer.customer'),
            record.customer_name && seesCustomers(access) ? (
              <TextLink key="customer" href={customerHash(record.customer_id)}>
                {record.customer_name}
              </TextLink>
            ) : (
              (record.customer_name ?? t('ui.complaint.customer_hidden'))
            ),
          ],
          [
            t('ui.complaint.complaint'),
            record.complaint_id && (
              <TextLink key="complaint" href={complaintHash(record.complaint_id)}>
                {t('ui.customer_return.open_complaint')}
              </TextLink>
            ),
          ],
          [
            t('ui.finished_stock.warehouse'),
            seesWarehouses && warehouseName(warehouses, record.warehouse_id, t),
          ],
          [
            t('ui.customer_return.expected_on'),
            record.expected_on && formatDay(record.expected_on, locale),
          ],
          [
            t('ui.customer_return.received_at'),
            record.received_at && formatDateTime(record.received_at, locale),
          ],
          [
            t('ui.customer_return.decided_at'),
            record.decided_at && formatDateTime(record.decided_at, locale),
          ],
          [t('ui.customer_return.cancel_reason'), record.cancel_reason],
          [t('ui.purchasing.notes'), record.notes],
          ...compensationFacts(record, t),
        ]}
      />
      <section className="trade-section">
        <Heading level={2}>{t('ui.purchasing.lines')}</Heading>
        <List className="trade-cards">
          {record.lines.map((line) => (
            <ListItem key={line.id} className="trade-card">
              <div className="trade-line">
                <strong>{lineName(line, t)}</strong>
                <span>
                  {t('ui.customer_return.counts', {
                    expected: formatNumber(line.quantity_expected),
                    received: formatNumber(line.quantity_received),
                    held: formatNumber(line.quantity_held),
                  })}
                </span>
                {canDecide && open === null && line.quantity_held > 0 && (
                  <Button
                    size="sm"
                    aria-label={t('ui.customer_return.decide_named', { name: lineName(line, t) })}
                    onPress={() => show({ line: line.id })}
                  >
                    {t('ui.customer_return.decide')}
                  </Button>
                )}
              </div>
              {line.movements.length > 0 && (
                <List className="trade-lines">
                  {line.movements.map((move, index) => (
                    <ListItem key={index} className="trade-line">
                      <span>
                        {`${t(`ui.customer_return.move_${move.kind}`)}: ${formatNumber(move.quantity)}`}
                      </span>
                      <span>{formatDateTime(move.occurred_at, locale)}</span>
                      <span>{people.name(move.created_by)}</span>
                      {move.reason && <span>{move.reason}</span>}
                    </ListItem>
                  ))}
                </List>
              )}
            </ListItem>
          ))}
        </List>
      </section>
    </TradePage>
  );
}
