import { useCallback, useEffect, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, NumberField, SelectField, TextField } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import {
  createPackagingRunLine,
  type PackagingRun,
  type PackagingRunLine,
} from '../screens/e22/api';
import { screenHash } from '../shell/navigation';
import { finishedLotHash } from '../shell/screenLinks';
import {
  createFinishedLot,
  listPackagingOrders,
  listProducts,
  listWarehouses,
  readAll,
  type FinishedLotDetail,
  type NewFinishedLot,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { invalid, optional, optionalNumber } from './support';

/** Select value of "none". */
const NONE = 'none';

function LotForm({
  workspaceId,
  line,
  onSaved,
  onSkip,
}: {
  workspaceId: string;
  line: PackagingRunLine;
  onSaved: (lot: FinishedLotDetail) => void;
  onSkip: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [product, setProduct] = useState('');
  // `null` until the user chooses: then the default warehouse counts.
  const [warehouse, setWarehouse] = useState<string | null>(null);
  const [order, setOrder] = useState(NONE);
  const [expires, setExpires] = useState('');
  const [notes, setNotes] = useState('');
  const options = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const query = { active: true, limit: 200 };
        const [products, warehouses, orders] = await Promise.all([
          readAll((cursor) => listProducts(workspaceId, { ...query, cursor }, signal)),
          readAll((cursor) => listWarehouses(workspaceId, { ...query, cursor }, signal)),
          listPackagingOrders(workspaceId, undefined, signal),
        ]);
        return { products, warehouses, orders };
      },
      [workspaceId],
    ),
  );
  // Without this way out, a failed list would also stop the next fillings.
  const skip = (
    <div className="trade-actions">
      <Button variant="secondary" onPress={onSkip}>
        {t('ui.purchasing.close_form')}
      </Button>
    </div>
  );
  if (options.status !== 'ready') {
    return (
      <>
        <LoadState load={options} />
        {options.status === 'error' && skip}
      </>
    );
  }
  const { warehouses } = options.data;
  // The server refuses a product of another package type, and an order of another product or batch.
  const products = options.data.products.filter(
    (item) => item.package_type_id === line.package_type_id,
  );
  const orders = options.data.orders.filter(
    (item) =>
      item.status !== 'cancelled' &&
      item.finished_product_id === product &&
      (!item.batch_id || item.batch_id === line.batch_id),
  );
  if (products.length === 0) {
    return (
      <>
        <Callout
          tone="warning"
          title={t('ui.finished_stock.no_matching_product')}
          action={
            <Button variant="secondary" onPress={options.reload}>
              {t('ui.purchasing.retry')}
            </Button>
          }
        >
          <TextLink href={screenHash('E08F')} target="_blank" rel="noopener">
            {t('ui.purchasing.title_products')}
          </TextLink>
        </Callout>
        {skip}
      </>
    );
  }
  const place = warehouse ?? warehouses.find((item) => item.is_default)?.id ?? NONE;
  const send = async () => {
    const body: NewFinishedLot = {
      packaging_run_line_id: line.id,
      finished_product_id: product,
      warehouse_id: place === NONE ? null : place,
      work_order_id: order === NONE ? null : order,
      expires_on: optional(expires),
      notes: optional(notes),
    };
    const done = await submit.run(() => createFinishedLot(workspaceId, body, submit.keyFor(body)));
    if (done) onSaved(done.value);
  };
  return (
    <FormFrame
      title={t('ui.finished_stock.new_lot', { lot: line.lot_code })}
      submit={submit}
      once
      onSubmit={() => void send()}
      onCancel={onSkip}
    >
      <p className="trade-muted">{t('ui.finished_stock.new_lot_hint')}</p>
      <SelectField
        label={t('ui.finished_stock.product')}
        isRequired
        value={product || null}
        onChange={(value) => {
          setProduct(value);
          setOrder(NONE);
        }}
        options={products.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
        {...invalid(error, '/finished_product_id', t)}
      />
      <SelectField
        label={t('ui.finished_stock.warehouse')}
        value={place}
        onChange={setWarehouse}
        options={[
          { value: NONE, label: t('ui.finished_stock.no_warehouse') },
          ...warehouses.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
      <SelectField
        label={t('ui.packaging_order.order')}
        value={order}
        onChange={setOrder}
        options={[
          { value: NONE, label: t('ui.packaging_order.none') },
          ...orders.map((item) => ({ value: item.id, label: item.code })),
        ]}
        {...invalid(error, '/work_order_id', t)}
      />
      <DayField
        label={t('ui.finished_stock.expires_on')}
        value={expires}
        onChange={setExpires}
        {...invalid(error, '/expires_on', t)}
      />
      <p className="trade-muted">{t('ui.finished_stock.expires_hint')}</p>
      <TextField
        label={t('ui.finished_stock.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
    </FormFrame>
  );
}

/**
 * E22: records the filled packages of a packaging run, then makes the finished-goods lot of that
 * line (E78). The API has no list of the lines, so the lot is made right after the line.
 */
export function FillingForm({
  workspaceId,
  run,
  canMakeLot,
  onFilled,
  onPending,
}: {
  workspaceId: string;
  run: PackagingRun;
  /** False without `packaging.manage` or in Home mode: then only the filling is recorded. */
  canMakeLot: boolean;
  /** The totals of the run changed. */
  onFilled: () => void;
  /** True while a filling has no answer or its lot is not made: then this form must stay. */
  onPending?: (pending: boolean) => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [quantity, setQuantity] = useState(Number.NaN);
  const [volume, setVolume] = useState(Number.NaN);
  const [lotCode, setLotCode] = useState('');
  const [line, setLine] = useState<PackagingRunLine | null>(null);
  const [saved, setSaved] = useState<{ lot: FinishedLotDetail | null } | null>(null);
  const pending = submit.busy || submit.unknown || line !== null;
  useEffect(() => onPending?.(pending), [onPending, pending]);

  if (line) {
    return (
      <LotForm
        workspaceId={workspaceId}
        line={line}
        onSaved={(lot) => {
          setLine(null);
          setSaved({ lot });
        }}
        onSkip={() => {
          setLine(null);
          setSaved({ lot: null });
        }}
      />
    );
  }
  const send = async () => {
    const body = {
      quantity,
      volume_l: optionalNumber(volume),
      lot_code: optional(lotCode),
    };
    const done = await submit.run(() =>
      createPackagingRunLine(workspaceId, run.id, body, { idempotencyKey: submit.keyFor(body) }),
    );
    if (!done) return;
    setQuantity(Number.NaN);
    setVolume(Number.NaN);
    setLotCode('');
    setSaved(canMakeLot ? null : { lot: null });
    if (canMakeLot) setLine(done.value);
    onFilled();
  };
  return (
    <>
      {saved && (
        <Callout
          tone="success"
          title={t(saved.lot ? 'ui.finished_stock.lot_saved' : 'ui.finished_stock.filling_saved')}
        >
          {saved.lot && (
            <TextLink href={finishedLotHash(saved.lot.id)}>{saved.lot.lot_code}</TextLink>
          )}
        </Callout>
      )}
      <FormFrame
        title={t('ui.finished_stock.filling_title')}
        submit={submit}
        once
        onSubmit={() => void send()}
      >
        <NumberField
          label={t('ui.finished_stock.quantity')}
          minValue={1}
          maxValue={10_000}
          value={quantity}
          onChange={setQuantity}
          formatOptions={{ maximumFractionDigits: 0 }}
          isRequired
          {...invalid(error, '/quantity', t)}
        />
        <NumberField
          label={t('ui.finished_stock.filled_volume')}
          description={t('ui.finished_stock.filled_volume_hint')}
          unit="L"
          minValue={0}
          value={volume}
          onChange={setVolume}
          formatOptions={{ maximumFractionDigits: 2 }}
          {...invalid(error, '/volume_l', t)}
        />
        <TextField
          label={t('ui.finished_stock.lot_code')}
          description={t('ui.finished_stock.lot_code_hint')}
          value={lotCode}
          onChange={setLotCode}
          maxLength={100}
          {...invalid(error, '/lot_code', t)}
        />
      </FormFrame>
    </>
  );
}
