import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import {
  createOrder,
  getApprovalSettings,
  listItems,
  listSuppliers,
  listWarehouses,
  readAll,
  updateOrder,
  type NewPurchaseOrder,
  type PurchaseItem,
  type PurchaseOrder,
  type Supplier,
  type Warehouse,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { CurrencyField, DayField, FormFrame, LoadState } from './parts';
import { changedFields, invalid, optional, today, unitName, withCurrent } from './support';

/** Select value of a line without a purchase item, and of an order without a warehouse. */
const NONE = 'none';

interface LineDraft {
  key: number;
  item: string;
  description: string;
  quantity: number;
  unit: string;
  price: number;
  discount: number;
  tax: number;
}

interface References {
  suppliers: Supplier[];
  items: PurchaseItem[];
  warehouses: Warehouse[];
  /** `null` without approval settings: the server then takes the currency of the order. */
  baseCurrency: string | null;
}

function bodyOf(order: PurchaseOrder): NewPurchaseOrder {
  return {
    supplier_id: order.supplier_id,
    warehouse_id: order.warehouse_id ?? null,
    order_date: order.order_date,
    expected_date: order.expected_date ?? null,
    currency: order.currency,
    exchange_rate: order.exchange_rate,
    payment_terms: order.payment_terms ?? null,
    delivery_terms: order.delivery_terms ?? null,
    notes: order.notes ?? null,
    lines: order.lines.map((line) => ({
      item_id: line.item_id ?? null,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unit_price: line.unit_price,
      discount_pct: line.discount_pct,
      tax_rate: line.tax_rate,
    })),
  };
}

function newLine(key: number): LineDraft {
  return {
    key,
    item: '',
    description: '',
    quantity: Number.NaN,
    unit: '',
    price: Number.NaN,
    discount: 0,
    tax: 0,
  };
}

function unitsOf(item: PurchaseItem): string[] {
  return [item.base_unit, ...item.units.map((unit) => unit.unit)];
}

/** The unit that a new line of the item starts with. */
function defaultUnit(item: PurchaseItem): string {
  return item.units.find((unit) => unit.is_purchase_default)?.unit ?? item.base_unit;
}

function LineFields({
  line,
  index,
  items,
  error,
  onChange,
  onRemove,
}: {
  line: LineDraft;
  index: number;
  items: PurchaseItem[];
  error: unknown;
  onChange: (next: Partial<LineDraft>) => void;
  /** Missing on the only line: an order has at least one line. */
  onRemove?: () => void;
}) {
  const t = useTranslate();
  const item = items.find((candidate) => candidate.id === line.item);
  const field = (name: string) => invalid(error, `/lines/${index}/${name}`, t);
  return (
    <FieldGroup legend={t('ui.purchasing.line_named', { n: index + 1 })}>
      <SelectField
        label={t('ui.purchasing.item')}
        isRequired
        value={line.item || null}
        onChange={(value) => {
          const chosen = items.find((candidate) => candidate.id === value);
          onChange({
            item: value,
            // The name of the item is the text of the line on the order.
            description: chosen ? chosen.name : '',
            unit: chosen ? defaultUnit(chosen) : '',
          });
        }}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.purchasing.free_line') },
            ...items
              .filter((candidate) => candidate.active)
              .map((candidate) => ({
                value: candidate.id,
                label: `${candidate.code} · ${candidate.name}`,
              })),
          ],
          line.item,
          item?.name ?? line.description,
        )}
      />
      <TextField
        label={t('ui.purchasing.description')}
        value={line.description}
        onChange={(description) => onChange({ description })}
        maxLength={500}
        isRequired={line.item === NONE}
        {...field('description')}
      />
      <NumberField
        label={t('ui.purchasing.quantity')}
        minValue={0}
        isRequired
        value={line.quantity}
        onChange={(quantity) => onChange({ quantity })}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...field('quantity')}
      />
      {item ? (
        <SelectField
          label={t('ui.purchasing.unit')}
          isRequired
          value={line.unit || null}
          onChange={(unit) => onChange({ unit })}
          options={withCurrent(
            unitsOf(item).map((unit) => ({ value: unit, label: unitName(unit, t) })),
            line.unit,
            line.unit,
          )}
          {...field('unit')}
        />
      ) : (
        <TextField
          label={t('ui.purchasing.unit')}
          value={line.unit}
          onChange={(unit) => onChange({ unit })}
          maxLength={20}
          isRequired
          {...field('unit')}
        />
      )}
      <NumberField
        label={t('ui.purchasing.unit_price')}
        minValue={0}
        isRequired
        value={line.price}
        onChange={(price) => onChange({ price })}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...field('unit_price')}
      />
      <NumberField
        label={t('ui.purchasing.discount_pct')}
        minValue={0}
        maxValue={100}
        value={line.discount}
        onChange={(discount) => onChange({ discount })}
        formatOptions={{ maximumFractionDigits: 2 }}
        {...field('discount_pct')}
      />
      <NumberField
        label={t('ui.purchasing.tax_rate')}
        minValue={0}
        maxValue={100}
        value={line.tax}
        onChange={(tax) => onChange({ tax })}
        formatOptions={{ maximumFractionDigits: 2 }}
        {...field('tax_rate')}
      />
      {onRemove && (
        <Button variant="secondary" onPress={onRemove}>
          {t('ui.purchasing.remove_line')}
        </Button>
      )}
    </FieldGroup>
  );
}

interface OrderFormProps {
  workspaceId: string;
  /** `null` for a new order. */
  order: PurchaseOrder | null;
  /** The supplier that a new order starts with. */
  supplierId?: string;
  onSaved: (order: PurchaseOrder) => void;
  onCancel: () => void;
  onStale: () => void;
}

function OrderFields({
  workspaceId,
  order,
  supplierId,
  references,
  onSaved,
  onCancel,
  onStale,
}: OrderFormProps & { references: References }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const { suppliers, items, warehouses, baseCurrency } = references;
  // The server refuses an order for a suspended or a passive supplier.
  const open = suppliers.filter((item) => item.status !== 'suspended' && item.status !== 'passive');
  const first = order ? undefined : open.find((item) => item.id === supplierId);
  const [supplier, setSupplier] = useState(order?.supplier_id ?? first?.id ?? '');
  const [warehouse, setWarehouse] = useState(
    order
      ? (order.warehouse_id ?? NONE)
      : (warehouses.find((item) => item.active && item.is_default)?.id ?? NONE),
  );
  const [orderDate, setOrderDate] = useState(order?.order_date ?? today());
  const [expected, setExpected] = useState(order?.expected_date ?? '');
  const [currency, setCurrency] = useState(order?.currency ?? first?.currency ?? '');
  const isForeign = (code: string) => baseCurrency !== null && code.trim() !== baseCurrency;
  const startRate = (code: string) => (isForeign(code) ? Number.NaN : 1);
  // A saved rate counts only for the base currency that it was entered for.
  const [rate, setRate] = useState(
    order && (baseCurrency ?? order.currency) === order.base_currency
      ? order.exchange_rate
      : startRate(currency),
  );
  const changeCurrency = (next: string) => {
    if (next === currency) return;
    setCurrency(next);
    setRate(startRate(next));
  };
  const [paymentTerms, setPaymentTerms] = useState(order?.payment_terms ?? '');
  const [deliveryTerms, setDeliveryTerms] = useState(order?.delivery_terms ?? '');
  const [notes, setNotes] = useState(order?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() =>
    order
      ? order.lines.map((line, index) => ({
          key: index,
          item: line.item_id ?? NONE,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          price: line.unit_price,
          discount: line.discount_pct,
          tax: line.tax_rate,
        }))
      : [newLine(0)],
  );

  const send = () => {
    const body: NewPurchaseOrder = {
      supplier_id: supplier,
      warehouse_id: warehouse === NONE ? null : warehouse,
      order_date: orderDate,
      expected_date: optional(expected),
      currency: currency.trim(),
      exchange_rate: Number.isNaN(rate) ? 1 : rate,
      payment_terms: optional(paymentTerms),
      delivery_terms: optional(deliveryTerms),
      notes: optional(notes),
      lines: lines.map((line) => ({
        item_id: line.item === NONE ? null : line.item,
        description: line.description.trim(),
        quantity: line.quantity,
        unit: line.unit.trim(),
        unit_price: line.price,
        discount_pct: Number.isNaN(line.discount) ? 0 : line.discount,
        tax_rate: Number.isNaN(line.tax) ? 0 : line.tax,
      })),
    };
    void submit.save(
      () =>
        order
          ? updateOrder(workspaceId, order, changedFields(bodyOf(order), body))
          : createOrder(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={
        order
          ? t('ui.purchasing.edit_order', { number: order.order_number })
          : t('ui.purchasing.new_order')
      }
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.purchasing.supplier')}
        isRequired
        value={supplier || null}
        onChange={(id) => {
          setSupplier(id);
          const chosen = open.find((item) => item.id === id);
          if (chosen) changeCurrency(chosen.currency);
        }}
        options={withCurrent(
          open.map((item) => ({ value: item.id, label: item.legal_name })),
          supplier,
          order?.supplier_name ?? '',
        )}
        {...invalid(error, '/supplier_id', t)}
      />
      <SelectField
        label={t('ui.purchasing.warehouse')}
        value={warehouse}
        onChange={setWarehouse}
        options={withCurrent(
          [
            { value: NONE, label: t('ui.purchasing.no_warehouse') },
            ...warehouses
              .filter((item) => item.active)
              .map((item) => ({ value: item.id, label: item.name })),
          ],
          warehouse,
          warehouses.find((item) => item.id === warehouse)?.name ??
            t('ui.purchasing.selected_record'),
        )}
      />
      <DayField
        label={t('ui.purchasing.order_date')}
        value={orderDate}
        onChange={setOrderDate}
        isRequired
      />
      <DayField
        label={t('ui.purchasing.expected_date')}
        value={expected}
        onChange={setExpected}
        {...invalid(error, '/expected_date', t)}
      />
      <CurrencyField
        value={currency}
        onChange={changeCurrency}
        isRequired
        {...invalid(error, '/currency', t)}
      />
      <NumberField
        label={t('ui.purchasing.exchange_rate')}
        description={t('ui.purchasing.exchange_rate_hint')}
        minValue={0}
        isRequired={isForeign(currency)}
        value={rate}
        onChange={setRate}
        formatOptions={{ maximumFractionDigits: 6 }}
        {...invalid(error, '/exchange_rate', t)}
      />
      <TextField
        label={t('ui.purchasing.payment_terms')}
        value={paymentTerms}
        onChange={setPaymentTerms}
        maxLength={500}
      />
      <TextField
        label={t('ui.purchasing.delivery_terms')}
        value={deliveryTerms}
        onChange={setDeliveryTerms}
        maxLength={500}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      {lines.map((line, index) => (
        <LineFields
          key={line.key}
          line={line}
          index={index}
          items={items}
          error={error}
          onChange={(next) =>
            setLines((now) =>
              now.map((item) => (item.key === line.key ? { ...item, ...next } : item)),
            )
          }
          onRemove={
            lines.length > 1
              ? () => setLines((now) => now.filter((item) => item.key !== line.key))
              : undefined
          }
        />
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setLines((now) => [...now, newLine(Math.max(...now.map((item) => item.key)) + 1)])
          }
        >
          {t('ui.purchasing.add_line')}
        </Button>
      </div>
      <p className="trade-muted">{t('ui.purchasing.totals_hint')}</p>
    </FormFrame>
  );
}

/** E75: the form of a draft order. The server computes the totals when it saves. */
export function OrderForm(props: OrderFormProps) {
  const { workspaceId } = props;
  const references = useLoad(
    useCallback(
      async (signal: AbortSignal): Promise<References> => {
        const [suppliers, items, warehouses, settings] = await Promise.all([
          readAll((cursor) => listSuppliers(workspaceId, { limit: 200, cursor }, signal)),
          readAll((cursor) => listItems(workspaceId, { limit: 200, cursor }, signal)),
          readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal)),
          getApprovalSettings(workspaceId, signal),
        ]);
        return { suppliers, items, warehouses, baseCurrency: settings?.base_currency ?? null };
      },
      [workspaceId],
    ),
  );
  if (references.status !== 'ready') return <LoadState load={references} />;
  return <OrderFields {...props} references={references.data} />;
}
