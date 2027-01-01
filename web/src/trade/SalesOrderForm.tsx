import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { customerHash } from '../shell/screenLinks';
import {
  createSalesOrder,
  listCustomers,
  listProducts,
  readAll,
  updateSalesOrder,
  type Customer,
  type FinishedProduct,
  type NewSalesOrder,
  type NewSalesOrderLine,
  type SalesOrder,
} from './api';
import { EarliestDelivery } from './EarliestDelivery';
import { useLoad, useSubmit } from './hooks';
import { CurrencyField, DayField, FormFrame, LoadState } from './parts';
import { NONE, PointField } from './references';
import {
  changedFields,
  invalid,
  optional,
  optionalNumber,
  withCurrent,
  type TradeAccess,
} from './support';

const SHORTAGES = ['refuse', 'partial', 'backorder'] as const;
const KINDS = ['sale', 'free', 'sample'] as const;

interface LineDraft {
  key: number;
  product: string;
  quantity: number;
  kind: string;
  reason: string;
  /** `NaN`: the price of the price lists. */
  price: number;
  discount: number;
  tax: number;
}

function newLine(key: number): LineDraft {
  return {
    key,
    product: '',
    quantity: Number.NaN,
    kind: 'sale',
    reason: '',
    price: Number.NaN,
    discount: 0,
    tax: 0,
  };
}

function draftsOf(order: SalesOrder): LineDraft[] {
  return order.lines.map((line, index) => ({
    key: index,
    product: line.product_id,
    quantity: line.quantity,
    kind: line.kind,
    reason: line.free_reason ?? '',
    // A line with the list price stays on the list price.
    price:
      line.kind !== 'sale' || line.unit_price === line.list_price
        ? Number.NaN
        : (line.unit_price ?? Number.NaN),
    discount: line.discount_pct ?? 0,
    tax: line.tax_rate ?? 0,
  }));
}

function lineBody(line: LineDraft): NewSalesOrderLine {
  const sold = line.kind === 'sale';
  return {
    product_id: line.product,
    quantity: line.quantity,
    kind: line.kind,
    free_reason: sold ? null : optional(line.reason),
    unit_price: sold ? optionalNumber(line.price) : null,
    discount_pct: sold ? (optionalNumber(line.discount) ?? 0) : 0,
    tax_rate: optionalNumber(line.tax) ?? 0,
  };
}

function bodyOf(order: SalesOrder): NewSalesOrder {
  return {
    customer_id: order.customer_id,
    delivery_point_id: order.delivery_point_id ?? null,
    requested_date: order.requested_date ?? null,
    currency: order.currency,
    on_shortage: order.on_shortage,
    notes: order.notes ?? null,
    lines: draftsOf(order).map(lineBody),
  };
}

function LineFields({
  workspaceId,
  access,
  line,
  index,
  products,
  productName,
  error,
  onChange,
  onRemove,
}: {
  workspaceId: string;
  access: TradeAccess;
  line: LineDraft;
  index: number;
  products: FinishedProduct[];
  /** The name on the saved line, for a product that is not in use any more. */
  productName: string;
  error: unknown;
  onChange: (next: Partial<LineDraft>) => void;
  /** Missing on the only line: an order has at least one line. */
  onRemove?: () => void;
}) {
  const t = useTranslate();
  const field = (name: string) => invalid(error, `/lines/${index}/${name}`, t);
  return (
    <FieldGroup legend={t('ui.purchasing.line_named', { n: index + 1 })}>
      <SelectField
        label={t('ui.finished_stock.product')}
        isRequired
        value={line.product || null}
        // The typed price belongs to the old product.
        onChange={(product) => onChange({ product, price: Number.NaN })}
        options={withCurrent(
          products
            .filter((item) => item.active)
            .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
          line.product,
          products.find((item) => item.id === line.product)?.name ?? productName,
        )}
        {...field('product_id')}
      />
      <NumberField
        label={t('ui.finished_stock.quantity')}
        minValue={1}
        maxValue={1_000_000}
        isRequired
        value={line.quantity}
        onChange={(quantity) => onChange({ quantity })}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...field('quantity')}
      />
      {/* Field sales cannot read the plan. */}
      {access.can('planning.view') && (
        <EarliestDelivery
          workspaceId={workspaceId}
          productId={line.product}
          quantity={line.quantity}
        />
      )}
      <SelectField
        label={t('ui.sales_order.kind')}
        value={line.kind}
        onChange={(kind) => onChange({ kind })}
        options={KINDS.map((value) => ({ value, label: t(`ui.sales_order.kind_${value}`) }))}
        {...field('kind')}
      />
      {line.kind === 'sale' ? (
        <>
          <NumberField
            label={t('ui.purchasing.unit_price')}
            description={t('ui.sales_order.price_hint')}
            minValue={0}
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
        </>
      ) : (
        <TextField
          label={t('ui.sales_order.free_reason')}
          value={line.reason}
          onChange={(reason) => onChange({ reason })}
          maxLength={500}
          isRequired
          {...field('free_reason')}
        />
      )}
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

interface SalesOrderFormProps {
  workspaceId: string;
  access: TradeAccess;
  /** `null` for a new order. */
  order: SalesOrder | null;
  /** The customer that a new order starts with. */
  customerId?: string;
  onSaved: (order: SalesOrder) => void;
  onCancel: () => void;
  onStale: () => void;
}

function SalesOrderFields({
  workspaceId,
  access,
  order,
  customerId,
  customers,
  products,
  onSaved,
  onCancel,
  onStale,
}: SalesOrderFormProps & { customers: Customer[]; products: FinishedProduct[] }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  // The server approves no order of a candidate or a passive customer.
  const open = customers.filter((item) => item.status === 'active' || item.status === 'blocked');
  const [customer, setCustomer] = useState(
    order?.customer_id ?? open.find((item) => item.id === customerId)?.id ?? '',
  );
  const [point, setPoint] = useState(order?.delivery_point_id ?? NONE);
  const [requested, setRequested] = useState(order?.requested_date ?? '');
  const [currency, setCurrency] = useState(order?.currency ?? '');
  const [shortage, setShortage] = useState(order?.on_shortage ?? 'refuse');
  const [notes, setNotes] = useState(order?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(() => (order ? draftsOf(order) : [newLine(0)]));
  const names = new Map(order?.lines.map((line) => [line.product_id, line.product_name]));

  const send = () => {
    const body: NewSalesOrder = {
      customer_id: customer,
      delivery_point_id: point === NONE ? null : point,
      requested_date: optional(requested),
      currency: optional(currency),
      on_shortage: shortage,
      notes: optional(notes),
      lines: lines.map(lineBody),
    };
    void submit.save(
      () =>
        order
          ? updateSalesOrder(workspaceId, order, changedFields(bodyOf(order), body))
          : createSalesOrder(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={
        order
          ? t('ui.purchasing.edit_order', { number: order.order_number })
          : t('ui.sales_order.new')
      }
      once={!order}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.customer.customer')}
        isRequired
        value={customer || null}
        onChange={(id) => {
          if (id === customer) return;
          setCustomer(id);
          setPoint(NONE);
        }}
        options={withCurrent(
          open.map((item) => ({ value: item.id, label: `${item.code} · ${item.legal_name}` })),
          customer,
          order?.customer_name ?? '',
        )}
        {...invalid(error, '/customer_id', t)}
      />
      {!order && customer && (
        <p className="trade-muted">
          {t('ui.sales_order.template_hint')}{' '}
          <TextLink href={customerHash(customer)}>{t('ui.sales_order.templates')}</TextLink>
        </p>
      )}
      <PointField
        key={customer}
        workspaceId={workspaceId}
        customerId={customer}
        value={point}
        onChange={setPoint}
        currentName={order?.delivery_point_name}
        {...invalid(error, '/delivery_point_id', t)}
      />
      <DayField
        label={t('ui.sales_order.requested_date')}
        value={requested}
        onChange={setRequested}
        {...invalid(error, '/requested_date', t)}
      />
      <SelectField
        label={t('ui.sales_order.on_shortage')}
        value={shortage}
        onChange={setShortage}
        options={SHORTAGES.map((value) => ({
          value,
          label: t(`ui.sales_order.shortage_${value}`),
        }))}
      />
      <CurrencyField
        description={t('ui.sales_order.currency_hint')}
        value={currency}
        onChange={setCurrency}
        {...invalid(error, '/currency', t)}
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
          workspaceId={workspaceId}
          access={access}
          line={line}
          index={index}
          products={products}
          productName={names.get(line.product) ?? ''}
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

/** E67: the form of a draft order. The server takes the list prices and computes the totals. */
export function SalesOrderForm(props: SalesOrderFormProps) {
  const { workspaceId } = props;
  const references = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [customers, products] = await Promise.all([
          readAll((cursor) => listCustomers(workspaceId, { limit: 200, cursor }, signal)),
          readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        return { customers, products };
      },
      [workspaceId],
    ),
  );
  if (references.status !== 'ready') return <LoadState load={references} />;
  return <SalesOrderFields {...props} {...references.data} />;
}
