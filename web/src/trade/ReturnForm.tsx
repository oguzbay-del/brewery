import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import {
  createReturn,
  listCustomers,
  listWarehouses,
  readAll,
  updateReturn,
  type Complaint,
  type Customer,
  type CustomerReturn,
  type NewCustomerReturn,
  type Warehouse,
} from './api';
import { useLoad, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState } from './parts';
import { GoodsFields, NONE, useGoods, type Goods } from './references';
import { changedFields, invalid, optional, withCurrent, type TradeAccess } from './support';

interface LineDraft {
  key: number;
  product: string;
  lot: string;
  quantity: number;
  productName?: string | null;
  lotCode?: string | null;
}

interface ReturnFormProps {
  workspaceId: string;
  /** `null` for a new return. */
  record: CustomerReturn | null;
  /** The complaint that a new return belongs to. It gives the customer and the first line. */
  complaint?: Complaint;
  access: TradeAccess;
  onSaved: (record: CustomerReturn) => void;
  onCancel: () => void;
  onStale: () => void;
}

/** A warehouse that is in use, or the saved one. */
export function WarehouseField({
  warehouses,
  value,
  onChange,
  isRequired,
  ...props
}: {
  warehouses: Warehouse[];
  value: string;
  onChange: (value: string) => void;
  isRequired?: boolean;
} & ReturnType<typeof invalid>) {
  const t = useTranslate();
  const options = warehouses
    .filter((item) => item.active)
    .map((item) => ({ value: item.id, label: item.name }));
  return (
    <SelectField
      label={t('ui.finished_stock.warehouse')}
      isRequired={isRequired}
      value={isRequired ? value || null : value || NONE}
      onChange={(id) => onChange(id === NONE ? '' : id)}
      options={withCurrent(
        isRequired
          ? options
          : [{ value: NONE, label: t('ui.finished_stock.no_warehouse') }, ...options],
        value,
        warehouses.find((item) => item.id === value)?.name ?? t('ui.purchasing.selected_record'),
      )}
      {...props}
    />
  );
}

const idOf = (value: string) => (value === NONE ? null : value);

function ReturnFields({
  workspaceId,
  record,
  complaint,
  customers,
  warehouses,
  goods,
  onSaved,
  onCancel,
  onStale,
}: ReturnFormProps & { customers: Customer[]; warehouses: Warehouse[]; goods: Goods }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [customer, setCustomer] = useState(record?.customer_id ?? complaint?.customer_id ?? '');
  const [warehouse, setWarehouse] = useState(
    record
      ? (record.warehouse_id ?? '')
      : (warehouses.find((item) => item.active && item.is_default)?.id ?? ''),
  );
  const [expected, setExpected] = useState(record?.expected_on ?? '');
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [lines, setLines] = useState<LineDraft[]>(
    () =>
      record?.lines.map((line, key) => ({
        key,
        product: line.product_id ?? NONE,
        lot: line.lot_id ?? NONE,
        quantity: line.quantity_expected,
        productName: line.product_name,
        lotCode: line.lot_code,
      })) ?? [
        {
          key: 0,
          product: complaint?.product_id ?? NONE,
          lot: complaint?.lot_id ?? NONE,
          quantity: Number.NaN,
          productName: complaint?.product_name,
          lotCode: complaint?.lot_code,
        },
      ],
  );
  const change = (key: number, next: Partial<LineDraft>) =>
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...next } : line)));

  const send = () => {
    const body: NewCustomerReturn = {
      customer_id: customer,
      complaint_id: record ? (record.complaint_id ?? null) : (complaint?.id ?? null),
      warehouse_id: warehouse || null,
      expected_on: optional(expected),
      notes: optional(notes),
      lines: lines.map((line) => ({
        product_id: idOf(line.product),
        lot_id: idOf(line.lot),
        quantity_expected: line.quantity,
      })),
    };
    void submit.save(
      () => {
        if (!record) return createReturn(workspaceId, body, submit.keyFor(body));
        const before: NewCustomerReturn = {
          customer_id: record.customer_id,
          complaint_id: record.complaint_id ?? null,
          warehouse_id: record.warehouse_id ?? null,
          expected_on: record.expected_on ?? null,
          notes: record.notes ?? null,
          lines: record.lines.map((line) => ({
            product_id: line.product_id ?? null,
            lot_id: line.lot_id ?? null,
            quantity_expected: line.quantity_expected,
          })),
        };
        return updateReturn(workspaceId, record, changedFields(before, body));
      },
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={
        record
          ? t('ui.purchasing.edit_named', { name: record.number })
          : t('ui.customer_return.new')
      }
      once={!record}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      {!record && !complaint && (
        <>
          <p className="trade-muted">{t('ui.customer_return.complaint_hint')}</p>
          <SelectField
            label={t('ui.customer.customer')}
            isRequired
            value={customer || null}
            onChange={setCustomer}
            options={customers.map((item) => ({
              value: item.id,
              label: `${item.code} · ${item.legal_name}`,
            }))}
            {...invalid(error, '/customer_id', t)}
          />
        </>
      )}
      <WarehouseField
        warehouses={warehouses}
        value={warehouse}
        onChange={setWarehouse}
        {...invalid(error, '/warehouse_id', t)}
      />
      <DayField
        label={t('ui.customer_return.expected_on')}
        value={expected}
        onChange={setExpected}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      <p className="trade-muted">{t('ui.customer_return.goods_hint')}</p>
      {lines.map((line, index) => (
        <FieldGroup key={line.key} legend={t('ui.purchasing.line_named', { n: index + 1 })}>
          <GoodsFields
            goods={goods}
            product={line.product}
            lot={line.lot}
            productName={line.productName}
            lotCode={line.lotCode}
            onChange={(next) => change(line.key, next)}
            productError={invalid(error, `/lines/${index}/product_id`, t)}
            lotError={invalid(error, `/lines/${index}/lot_id`, t)}
          />
          <NumberField
            label={t('ui.customer_return.quantity_expected')}
            minValue={1}
            maxValue={1_000_000}
            isRequired
            value={line.quantity}
            onChange={(quantity) => change(line.key, { quantity })}
            formatOptions={{ maximumFractionDigits: 0 }}
            {...invalid(error, `/lines/${index}/quantity_expected`, t)}
          />
          {lines.length > 1 && (
            <Button
              variant="secondary"
              onPress={() => setLines((now) => now.filter((item) => item.key !== line.key))}
            >
              {t('ui.purchasing.remove_line')}
            </Button>
          )}
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setLines((now) => [
              ...now,
              {
                key: Math.max(...now.map((item) => item.key)) + 1,
                product: NONE,
                lot: NONE,
                quantity: Number.NaN,
              },
            ])
          }
        >
          {t('ui.purchasing.add_line')}
        </Button>
      </div>
    </FormFrame>
  );
}

/** E87: the form of an expected return. */
export function ReturnForm(props: ReturnFormProps) {
  const { workspaceId, record, complaint, access } = props;
  const goods = useGoods(workspaceId, access);
  const needsCustomers = !record && !complaint;
  const references = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [customers, warehouses] = await Promise.all([
          needsCustomers
            ? readAll((cursor) => listCustomers(workspaceId, { limit: 200, cursor }, signal))
            : [],
          readAll((cursor) => listWarehouses(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        return { customers, warehouses };
      },
      [workspaceId, needsCustomers],
    ),
  );
  if (goods.status !== 'ready') return <LoadState load={goods} />;
  if (references.status !== 'ready') return <LoadState load={references} />;
  return <ReturnFields {...props} {...references.data} goods={goods.data} />;
}
