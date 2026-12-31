import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, NumberField, SelectField, TextField } from '../kit';
import {
  DescList,
  Detail,
  Heading,
  List,
  ListItem,
  Term,
  TextLink,
} from '../kit/Elements/Elements';
import { FINISHED_STOCK_HASH, packagingOrderHash } from '../shell/screenLinks';
import {
  adjustFinishedLot,
  getFinishedLot,
  listWarehouses,
  readAll,
  stepFinishedLot,
  updateFinishedLot,
  type FinishedLot,
  type FinishedLotDetail,
  type Warehouse,
} from './api';
import { warehouseName } from './FinishedStockScreen';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { changedFields, invalid, optional, withCurrent, type TradeAccess } from './support';

type LotStep = 'sellable' | 'blocked' | 'destroyed';
type LotAction = LotStep | 'adjust' | 'edit';

/** Select value of "no warehouse". */
const NONE = 'none';

/** The actions to offer for a lot. The server decides again. */
function actionsOf(lot: FinishedLot, access: TradeAccess): LotAction[] {
  if (!access.canWrite || lot.status === 'destroyed') return [];
  const release = access.can('release.approve');
  const manage = access.can('packaging.manage');
  const waits = lot.status !== 'sellable';
  const actions: LotAction[] = [];
  if (waits && release) actions.push('sellable');
  if (lot.status !== 'blocked' && (release || manage)) actions.push('blocked');
  if (manage) {
    actions.push('adjust');
    if (waits) actions.push('edit', 'destroyed');
  }
  return actions;
}

interface FormProps {
  workspaceId: string;
  lot: FinishedLot;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}

function StepForm({
  workspaceId,
  lot,
  step,
  onDone,
  onCancel,
  onStale,
}: FormProps & { step: LotStep }) {
  const t = useTranslate();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  const label = t(`ui.finished_stock.step_${step}`);
  return (
    <FormFrame
      title={label}
      saveLabel={label}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={() =>
        // The version of the lot stops a second step after a lost answer.
        void submit.save(
          () => stepFinishedLot(workspaceId, lot, { status: step, reason: optional(reason) }),
          onDone,
          onStale,
        )
      }
      onCancel={onCancel}
    >
      <p className="trade-muted">{t(`ui.finished_stock.hint_${step}`)}</p>
      {step !== 'sellable' && (
        <TextField
          label={t('ui.finished_stock.reason')}
          value={reason}
          onChange={setReason}
          maxLength={500}
          isRequired
        />
      )}
    </FormFrame>
  );
}

function AdjustForm({
  workspaceId,
  lot,
  canRelease,
  onDone,
  onCancel,
}: FormProps & { canRelease: boolean }) {
  const t = useTranslate();
  const submit = useSubmit();
  const [quantity, setQuantity] = useState(Number.NaN);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const send = async () => {
    const body = { quantity, reason: reason.trim() };
    const wrong = !Number.isInteger(quantity) || quantity === 0 || body.reason === '';
    setMissing(wrong);
    if (wrong) return;
    const done = await submit.run(() =>
      adjustFinishedLot(workspaceId, lot.id, body, submit.keyFor(body)),
    );
    if (done) onDone();
  };
  return (
    <FormFrame
      title={t('ui.finished_stock.adjust')}
      saveLabel={t('ui.finished_stock.adjust')}
      submit={submit}
      once
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      {lot.status === 'sellable' && !canRelease && (
        <p className="trade-muted">{t('ui.finished_stock.adjust_hint')}</p>
      )}
      <NumberField
        label={t('ui.finished_stock.adjust_quantity')}
        minValue={-lot.quantity}
        maxValue={1_000_000}
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
        isRequired
        {...invalid(submit.error, '/quantity', t)}
      />
      <TextField
        label={t('ui.finished_stock.reason')}
        value={reason}
        onChange={setReason}
        maxLength={500}
        isRequired
      />
      {missing && (
        <Callout tone="warning" role="alert" title={t('ui.finished_stock.issue_quantity')} />
      )}
    </FormFrame>
  );
}

function EditForm({
  workspaceId,
  lot,
  warehouses,
  onDone,
  onCancel,
  onStale,
}: FormProps & { warehouses: Warehouse[] }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [warehouse, setWarehouse] = useState(lot.warehouse_id ?? NONE);
  const [expires, setExpires] = useState(lot.expires_on ?? '');
  const [notes, setNotes] = useState(lot.notes ?? '');
  const send = () => {
    const before = {
      warehouse_id: lot.warehouse_id ?? null,
      expires_on: lot.expires_on ?? null,
      notes: lot.notes ?? null,
    };
    const body = {
      warehouse_id: warehouse === NONE ? null : warehouse,
      expires_on: optional(expires),
      notes: optional(notes),
    };
    void submit.save(
      () => updateFinishedLot(workspaceId, lot, changedFields(before, body)),
      onDone,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t('ui.finished_stock.edit')}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.finished_stock.warehouse')}
        value={warehouse}
        onChange={setWarehouse}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.finished_stock.no_warehouse') },
            ...warehouses
              .filter((item) => item.active)
              .map((item) => ({ value: item.id, label: item.name })),
          ],
          warehouse,
          warehouseName(warehouses, lot.warehouse_id, t),
        )}
      />
      <DayField
        label={t('ui.finished_stock.expires_on')}
        value={expires}
        onChange={setExpires}
        {...invalid(error, '/expires_on', t)}
      />
      <TextField
        label={t('ui.finished_stock.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
    </FormFrame>
  );
}

function LotHistory({ lot }: { lot: FinishedLotDetail }) {
  const t = useTranslate();
  const locale = useLocale();
  return (
    <>
      <section className="trade-section">
        <Heading level={2}>{t('ui.finished_stock.movements')}</Heading>
        <List className="trade-lines">
          {lot.movements.map((movement) => (
            <ListItem key={movement.id} className="trade-line">
              <strong>{t(`ui.finished_stock.move_${movement.kind}`)}</strong>
              <span>{formatNumber(movement.quantity, { signDisplay: 'exceptZero' })}</span>
              <span>{formatDateTime(movement.occurred_at, locale)}</span>
              {movement.reason && <span>{movement.reason}</span>}
            </ListItem>
          ))}
        </List>
      </section>
      {lot.containers.length > 0 && (
        <section className="trade-section">
          <Heading level={2}>{t('ui.finished_stock.containers')}</Heading>
          <List className="trade-lines">
            {lot.containers.map((container) => (
              <ListItem key={container.id} className="trade-line">
                <strong>{container.serial_number}</strong>
                <span>{t(`ui.containers.status_${container.status}`)}</span>
              </ListItem>
            ))}
          </List>
        </section>
      )}
    </>
  );
}

/** E78: one finished-goods lot with its steps, corrections and movements. */
export function FinishedLotScreen({
  workspaceId,
  lotId,
  access,
}: {
  workspaceId: string;
  lotId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [open, setOpen] = useState<LotAction | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [lot, warehouses] = await Promise.all([
          getFinishedLot(workspaceId, lotId, signal),
          readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        return { lot, warehouses };
      },
      [workspaceId, lotId],
    ),
  );
  const back = <TextLink href={FINISHED_STOCK_HASH}>{t('ui.finished_stock.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.finished_stock.lot')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const { lot, warehouses } = load.data;
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form: FormProps = {
    workspaceId,
    lot,
    onDone: () => close('saved'),
    onCancel: () => close(null, true),
    onStale: () => setNotice('stale'),
  };
  const fields: [string, string | null | undefined][] = [
    ['product', lot.product_name ?? t('ui.finished_stock.no_product')],
    ['quantity', formatNumber(lot.quantity)],
    ['warehouse', warehouseName(warehouses, lot.warehouse_id, t)],
    ['packaged_at', formatDateTime(lot.packaged_at, locale)],
    ['expires_on', lot.expires_on && formatDay(lot.expires_on, locale)],
    ['notes', lot.notes],
  ];
  return (
    <TradePage title={lot.lot_code} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      <DescList>
        <Term>{t('ui.finished_stock.status')}</Term>
        <Detail>
          <RecordStatus of="finished_stock" status={lot.status} />
        </Detail>
        {fields
          .filter(([, value]) => value)
          .flatMap(([field, value]) => [
            <Term key={`${field}-term`}>{t(`ui.finished_stock.${field}`)}</Term>,
            <Detail key={field}>{value}</Detail>,
          ])}
      </DescList>
      {lot.work_order_id && (
        <TextLink href={packagingOrderHash(lot.work_order_id)}>
          {t('ui.packaging_order.order')}
        </TextLink>
      )}
      {open === null ? (
        <div className="trade-actions">
          {actionsOf(lot, access).map((action) => (
            <Button
              key={action}
              variant={
                action === 'sellable'
                  ? 'primary'
                  : action === 'destroyed'
                    ? 'destructive'
                    : 'secondary'
              }
              onPress={() => {
                setNotice(null);
                setOpen(action);
              }}
            >
              {action === 'adjust' || action === 'edit'
                ? t(`ui.finished_stock.${action}`)
                : t(`ui.finished_stock.step_${action}`)}
            </Button>
          ))}
        </div>
      ) : open === 'adjust' ? (
        <AdjustForm {...form} canRelease={access.can('release.approve')} />
      ) : open === 'edit' ? (
        <EditForm {...form} warehouses={warehouses} />
      ) : (
        <StepForm {...form} step={open} />
      )}
      <LotHistory lot={lot} />
    </TradePage>
  );
}
