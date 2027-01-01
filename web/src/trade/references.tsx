import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, SelectField, TextField } from '../kit';
import {
  findContainers,
  listCustomers,
  listDeliveryPoints,
  listFinishedLots,
  listProducts,
  readAll,
  type FinishedLot,
  type FinishedProduct,
} from './api';
import { useLoad, type Load } from './hooks';
import { LoadState } from './parts';
import { errorKey, seesCustomers, withCurrent, type TradeAccess } from './support';

/** Select value for "no record". */
export const NONE = 'none';

type FieldError = { isInvalid?: true; errorMessage?: string; validationBehavior?: 'aria' };

/** A delivery point of the customer, or none. */
export function PointField({
  workspaceId,
  customerId,
  value,
  onChange,
  currentName,
  emptyLabel,
  ...props
}: {
  workspaceId: string;
  /** Empty until the user selects a customer. */
  customerId: string;
  value: string;
  onChange: (value: string) => void;
  /** The name of a saved point that is not in use any more. */
  currentName?: string | null;
  emptyLabel?: string;
} & FieldError) {
  const t = useTranslate();
  const points = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        customerId ? listDeliveryPoints(workspaceId, customerId, signal) : Promise.resolve([]),
      [workspaceId, customerId],
    ),
  );
  if (points.status === 'error') return <LoadState load={points} />;
  const rows = points.status === 'ready' ? points.data : [];
  return (
    <SelectField
      label={t('ui.sales_order.delivery_point')}
      value={value}
      onChange={onChange}
      options={withCurrent(
        [
          { value: NONE, label: emptyLabel ?? t('ui.sales_order.no_point') },
          ...rows
            .filter((point) => point.active)
            .map((point) => ({ value: point.id, label: point.name })),
        ],
        value,
        rows.find((point) => point.id === value)?.name ??
          currentName ??
          t('ui.purchasing.selected_record'),
      )}
      {...props}
    />
  );
}

export interface Goods {
  products: FinishedProduct[];
  /** The newest lots, or none when the user may not read the finished stock. */
  lots: FinishedLot[];
}

/** The products and the lots that a complaint or a return can name. */
export function useGoods(
  workspaceId: string,
  access: TradeAccess,
): Load<Goods> & { reload: () => void } {
  const seesLots = access.can('packaging.view');
  const seesProducts = seesLots || access.can('sales.view');
  return useLoad(
    useCallback(
      async (signal: AbortSignal): Promise<Goods> => {
        const [products, lots] = await Promise.all([
          seesProducts
            ? readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal))
            : [],
          seesLots ? listFinishedLots(workspaceId, {}, signal) : [],
        ]);
        return { products, lots };
      },
      [workspaceId, seesProducts, seesLots],
    ),
  );
}

export function LotField({
  lots,
  productId,
  value,
  onChange,
  currentCode,
  ...props
}: {
  lots: FinishedLot[];
  /** Only the lots of this product. Empty: all lots. */
  productId?: string | null;
  value: string;
  onChange: (value: string) => void;
  currentCode?: string | null;
} & FieldError) {
  const t = useTranslate();
  const fits = lots.filter(
    (lot) => !productId || !lot.finished_product_id || lot.finished_product_id === productId,
  );
  return (
    <SelectField
      label={t('ui.complaint.lot')}
      value={value}
      onChange={onChange}
      options={withCurrent(
        [
          { value: NONE, label: t('ui.complaint.no_lot') },
          ...fits.map((lot) => ({
            value: lot.id,
            label: [lot.lot_code, lot.product_name].filter((text) => text).join(' · '),
          })),
        ],
        value,
        lots.find((lot) => lot.id === value)?.lot_code ??
          currentCode ??
          t('ui.purchasing.selected_record'),
      )}
      {...props}
    />
  );
}

/** A product and a lot that fit each other: a lot gives its product. */
export function GoodsFields({
  goods,
  product,
  lot,
  productName,
  lotCode,
  onChange,
  productError,
  lotError,
}: {
  goods: Goods;
  product: string;
  lot: string;
  productName?: string | null;
  lotCode?: string | null;
  onChange: (next: { product: string; lot: string }) => void;
  productError?: FieldError;
  lotError?: FieldError;
}) {
  const t = useTranslate();
  const lotOf = (id: string) => goods.lots.find((candidate) => candidate.id === id);
  return (
    <>
      <SelectField
        label={t('ui.finished_stock.product')}
        value={product}
        onChange={(id) => {
          const owner = lotOf(lot)?.finished_product_id;
          onChange({ product: id, lot: id === NONE || !owner || owner === id ? lot : NONE });
        }}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.complaint.no_product') },
            ...goods.products
              .filter((item) => item.active)
              .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
          ],
          product,
          goods.products.find((item) => item.id === product)?.name ??
            productName ??
            t('ui.purchasing.selected_record'),
        )}
        {...productError}
      />
      <LotField
        lots={goods.lots}
        productId={product === NONE ? null : product}
        value={lot}
        onChange={(id) => onChange({ product: lotOf(id)?.finished_product_id ?? product, lot: id })}
        currentCode={lotCode}
        {...lotError}
      />
    </>
  );
}

/** Finds a container by its serial number. */
export function ContainerField({
  workspaceId,
  value,
  onChange,
  currentSerial,
  ...props
}: {
  workspaceId: string;
  value: string;
  onChange: (value: string) => void;
  currentSerial?: string | null;
} & FieldError) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ value: string; label: string }[] | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const find = async () => {
    setBusy(true);
    setFailed(null);
    setMissing(false);
    try {
      const page = await findContainers(workspaceId, text.trim());
      const options = page.items.map((item) => ({ value: item.id, label: item.serial_number }));
      // The selected container keeps its option, and so its name.
      const chosen = found?.find((item) => item.value === value);
      setFound(
        chosen && !options.some((item) => item.value === value) ? [chosen, ...options] : options,
      );
      setMissing(options.length === 0);
      if (options.length === 1 && options[0]) onChange(options[0].value);
    } catch (error) {
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="trade-muted">{t('ui.complaint.container_hint')}</p>
      <div className="trade-filters">
        <TextField
          label={t('ui.complaint.container_serial')}
          value={text}
          onChange={setText}
          maxLength={100}
        />
        <Button
          variant="secondary"
          isDisabled={busy || text.trim() === ''}
          onPress={() => void find()}
        >
          {t('ui.complaint.find_container')}
        </Button>
      </div>
      {failed !== null && <Callout tone="error" role="alert" title={t(errorKey(failed))} />}
      {missing && <Callout tone="info" role="status" title={t('ui.purchasing.no_match')} />}
      <SelectField
        label={t('ui.complaint.container')}
        value={value}
        onChange={onChange}
        options={withCurrent(
          [{ value: NONE, label: t('ui.complaint.no_container') }, ...(found ?? [])],
          value,
          currentSerial ?? t('ui.purchasing.selected_record'),
        )}
        {...props}
      />
    </>
  );
}

/** A customer, for a user who can read the customers. `fallback` are the names that the screen knows. */
export function CustomerField({
  workspaceId,
  access,
  value,
  onChange,
  emptyLabel,
  currentName,
  fallback = [],
  isRequired,
  ...props
}: {
  workspaceId: string;
  access: TradeAccess;
  /** `NONE` or empty for no customer. */
  value: string;
  onChange: (value: string) => void;
  /** With it, "no customer" is an option. */
  emptyLabel?: string;
  currentName?: string | null;
  fallback?: { value: string; label: string }[];
  isRequired?: boolean;
} & FieldError) {
  const t = useTranslate();
  const reads = seesCustomers(access);
  const customers = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        reads
          ? readAll((cursor) => listCustomers(workspaceId, { limit: 200, cursor }, signal))
          : Promise.resolve([]),
      [workspaceId, reads],
    ),
  );
  if (customers.status === 'error') return <LoadState load={customers} />;
  const rows = customers.status === 'ready' ? customers.data : [];
  return (
    <>
      {!reads && <p className="trade-muted">{t('ui.service.customers_hint')}</p>}
      <SelectField
        label={t('ui.customer.customer')}
        isRequired={isRequired}
        value={value || null}
        onChange={onChange}
        options={withCurrent(
          [
            ...(emptyLabel ? [{ value: NONE, label: emptyLabel }] : []),
            ...(reads
              ? rows
                  .filter((item) => item.status !== 'passive')
                  .map((item) => ({ value: item.id, label: `${item.code} · ${item.legal_name}` }))
              : fallback),
          ],
          value,
          rows.find((item) => item.id === value)?.legal_name ??
            currentName ??
            t('ui.purchasing.selected_record'),
        )}
        {...props}
      />
    </>
  );
}
