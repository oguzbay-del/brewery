import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber, withUnit } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, NumberField } from '../kit';
import {
  DescList,
  Detail,
  Heading,
  List,
  ListItem,
  Term,
  TextLink,
} from '../kit/Elements/Elements';
import { PACKAGING_ORDERS_HASH, PACKAGING_RECORD_HASH } from '../shell/screenLinks';
import {
  getPackagingOrder,
  stepPackagingOrder,
  type PackagingOrder,
  type PackagingOrderStep,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { FormFrame, LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { amount, invalid, optionalNumber, unitName, type TradeAccess } from './support';

type Step = 'start' | 'complete' | 'cancel';

function StepForm({
  workspaceId,
  order,
  step,
  onDone,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  order: PackagingOrder;
  step: Step;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [quantity, setQuantity] = useState(Number.NaN);
  const [volume, setVolume] = useState(Number.NaN);
  const [loss, setLoss] = useState(Number.NaN);
  const [used, setUsed] = useState<Record<string, number>>(() =>
    Object.fromEntries(order.materials.map((item) => [item.purchase_item_id, item.quantity])),
  );
  const label = t(`ui.packaging_order.step_${step}`);
  const send = () => {
    const body: PackagingOrderStep =
      step === 'complete'
        ? {
            action: step,
            actual_quantity: optionalNumber(quantity),
            actual_volume_l: optionalNumber(volume),
            loss_l: optionalNumber(loss),
            used: order.materials.map((item) => ({
              purchase_item_id: item.purchase_item_id,
              quantity: used[item.purchase_item_id] ?? item.quantity,
            })),
          }
        : { action: step };
    // The version of the order stops a second consumption after a lost answer.
    void submit.save(() => stepPackagingOrder(workspaceId, order, body), onDone, onStale);
  };
  return (
    <FormFrame
      title={label}
      saveLabel={label}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t(`ui.packaging_order.hint_${step}`)}</p>
      {step === 'complete' && (
        <>
          <NumberField
            label={t('ui.packaging_order.actual_quantity')}
            minValue={0}
            maxValue={1_000_000}
            value={quantity}
            onChange={setQuantity}
            formatOptions={{ maximumFractionDigits: 0 }}
            isRequired
            {...invalid(error, '/actual_quantity', t)}
          />
          <NumberField
            label={t('ui.packaging_order.actual_volume')}
            unit="L"
            minValue={0}
            value={volume}
            onChange={setVolume}
            formatOptions={{ maximumFractionDigits: 2 }}
            {...invalid(error, '/actual_volume_l', t)}
          />
          <NumberField
            label={t('ui.packaging_order.loss')}
            unit="L"
            minValue={0}
            value={loss}
            onChange={setLoss}
            formatOptions={{ maximumFractionDigits: 2 }}
            {...invalid(error, '/loss_l', t)}
          />
          {order.materials.map((item, index) => (
            <NumberField
              key={item.purchase_item_id}
              label={t('ui.packaging_order.used_named', { name: item.item_name })}
              unit={unitName(item.unit, t)}
              minValue={0}
              value={used[item.purchase_item_id] ?? Number.NaN}
              onChange={(value) => setUsed((now) => ({ ...now, [item.purchase_item_id]: value }))}
              formatOptions={{ maximumFractionDigits: 4 }}
              isRequired
              {...invalid(error, `/used/${index}/quantity`, t)}
            />
          ))}
        </>
      )}
    </FormFrame>
  );
}

function stepsOf(order: PackagingOrder, canManage: boolean): Step[] {
  if (!canManage) return [];
  if (order.status === 'open') return ['start', 'complete', 'cancel'];
  return order.status === 'in_progress' ? ['complete', 'cancel'] : [];
}

/** E77: one packaging work order with its materials and steps. */
export function PackagingOrderScreen({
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
  const [open, setOpen] = useState<Step | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getPackagingOrder(workspaceId, orderId, signal),
      [workspaceId, orderId],
    ),
  );
  const canManage = access.canWrite && access.can('packaging.manage');
  const back = <TextLink href={PACKAGING_ORDERS_HASH}>{t('ui.packaging_order.title')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.packaging_order.order')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const order = load.data;
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const liters = (value: number | null | undefined) =>
    value == null ? null : withUnit(formatNumber(value, { maximumFractionDigits: 2 }), 'L');
  const fields: [string, string | null | undefined][] = [
    ['ui.finished_stock.product', order.product_name],
    ['ui.packaging_order.planned_on', order.planned_on && formatDay(order.planned_on, locale)],
    ['ui.packaging_order.planned_quantity', formatNumber(order.planned_quantity)],
    ['ui.packaging_order.planned_volume', liters(order.planned_volume_l)],
    [
      'ui.packaging_order.actual_quantity',
      order.actual_quantity == null ? null : formatNumber(order.actual_quantity),
    ],
    ['ui.packaging_order.actual_volume', liters(order.actual_volume_l)],
    ['ui.packaging_order.loss', liters(order.loss_l)],
    ['ui.packaging_order.started_at', order.started_at && formatDateTime(order.started_at, locale)],
    [
      'ui.packaging_order.completed_at',
      order.completed_at && formatDateTime(order.completed_at, locale),
    ],
    ['ui.purchasing.notes', order.notes],
  ];
  return (
    <TradePage
      title={order.code}
      actions={
        <>
          {back}
          {canManage && (order.status === 'open' || order.status === 'in_progress') && (
            <TextLink href={PACKAGING_RECORD_HASH}>
              {t('ui.finished_stock.record_filling')}
            </TextLink>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      <DescList>
        <Term>{t('ui.purchasing.status')}</Term>
        <Detail>
          <RecordStatus of="packaging_order" status={order.status} />
        </Detail>
        {fields
          .filter(([, value]) => value)
          .flatMap(([label, value]) => [
            <Term key={`${label}-term`}>{t(label)}</Term>,
            <Detail key={label}>{value}</Detail>,
          ])}
      </DescList>
      {open === null ? (
        <div className="trade-actions">
          {stepsOf(order, canManage).map((step) => (
            <Button
              key={step}
              variant={
                step === 'cancel'
                  ? 'destructive'
                  : step === 'start' || order.status === 'in_progress'
                    ? 'primary'
                    : 'secondary'
              }
              onPress={() => {
                setNotice(null);
                setOpen(step);
              }}
            >
              {t(`ui.packaging_order.step_${step}`)}
            </Button>
          ))}
        </div>
      ) : (
        <StepForm
          key={open}
          workspaceId={workspaceId}
          order={order}
          step={open}
          onDone={() => close('saved')}
          onCancel={() => close(null, true)}
          onStale={() => setNotice('stale')}
        />
      )}
      <section className="trade-section">
        <Heading level={2}>{t('ui.packaging_order.materials')}</Heading>
        {order.materials.length === 0 ? (
          <p className="trade-muted">{t('ui.packaging_order.no_materials')}</p>
        ) : (
          <List className="trade-lines">
            {order.materials.map((item) => (
              <ListItem key={item.purchase_item_id} className="trade-line">
                <strong>{item.item_name}</strong>
                <span>
                  {t('ui.packaging_order.planned_amount', {
                    amount: amount(item.quantity, item.unit, t),
                  })}
                </span>
                {item.consumed_quantity != null && (
                  <span>
                    {t('ui.packaging_order.used_amount', {
                      amount: amount(item.consumed_quantity, item.unit, t),
                    })}
                  </span>
                )}
              </ListItem>
            ))}
          </List>
        )}
      </section>
    </TradePage>
  );
}
