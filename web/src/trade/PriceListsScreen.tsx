import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Checkbox,
  DataTable,
  FieldGroup,
  NumberField,
  SelectField,
  StateView,
  TextField,
} from '../kit';
import {
  createPriceList,
  getPriceList,
  listCustomers,
  listPriceLists,
  listProducts,
  readAll,
  updatePriceList,
  type CardQuery,
  type Customer,
  type FinishedProduct,
  type NewPriceList,
  type PriceList,
  type PriceListDetail,
} from './api';
import { CardScreen, type CardFormProps } from './CardScreen';
import { useLoad, useSubmit } from './hooks';
import { CurrencyField, DayField, FormFrame, LoadState } from './parts';
import {
  changedFields,
  CUSTOMER_KINDS,
  invalid,
  money,
  optional,
  withCurrent,
  type TradeAccess,
} from './support';

interface LineDraft {
  key: number;
  product: string;
  quantity: number;
  price: number;
}

const newLine = (key: number): LineDraft => ({
  key,
  product: '',
  quantity: 1,
  price: Number.NaN,
});

function bodyOf(list: PriceListDetail): NewPriceList {
  return {
    code: list.code,
    name: list.name,
    customer_id: list.customer_id ?? null,
    customer_kind: list.customer_kind ?? null,
    currency: list.currency,
    valid_from: list.valid_from,
    valid_until: list.valid_until ?? null,
    max_discount_pct: list.max_discount_pct,
    active: list.active,
    items: list.items.map((item) => ({
      product_id: item.product_id,
      min_quantity: item.min_quantity,
      unit_price: item.unit_price,
    })),
  };
}

function PriceListFields({
  workspaceId,
  access,
  list,
  customers,
  products,
  onSaved,
  onCancel,
  onStale,
}: Omit<CardFormProps<PriceList>, 'card'> & {
  workspaceId: string;
  access: TradeAccess;
  list: PriceListDetail | null;
  customers: Customer[];
  products: FinishedProduct[];
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(list?.code ?? '');
  const [name, setName] = useState(list?.name ?? '');
  const [audience, setAudience] = useState(
    list?.customer_id ? 'customer' : list?.customer_kind ? 'kind' : 'all',
  );
  const [customer, setCustomer] = useState(list?.customer_id ?? '');
  const [kind, setKind] = useState(list?.customer_kind ?? '');
  const [currency, setCurrency] = useState(list?.currency ?? '');
  const [from, setFrom] = useState(list?.valid_from ?? '');
  const [until, setUntil] = useState(list?.valid_until ?? '');
  const [discount, setDiscount] = useState(list?.max_discount_pct ?? 0);
  const [active, setActive] = useState(list?.active ?? true);
  const [lines, setLines] = useState<LineDraft[]>(() =>
    (list?.items ?? []).map((item, key) => ({
      key,
      product: item.product_id,
      quantity: item.min_quantity ?? 1,
      price: item.unit_price,
    })),
  );
  const change = (key: number, next: Partial<LineDraft>) =>
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...next } : line)));
  const productOptions = products.map((item) => ({ value: item.id, label: item.name }));
  const selected = t('ui.purchasing.selected_record');

  const send = () => {
    const body: NewPriceList = {
      code: code.trim(),
      name: name.trim(),
      customer_id: audience === 'customer' ? customer : null,
      customer_kind: audience === 'kind' ? kind : null,
      currency: currency.trim(),
      valid_from: from,
      valid_until: optional(until),
      max_discount_pct: Number.isNaN(discount) ? 0 : discount,
      active,
      items: lines.map((line) => ({
        product_id: line.product,
        min_quantity: line.quantity,
        unit_price: line.price,
      })),
    };
    void submit.save(
      () =>
        list
          ? updatePriceList(workspaceId, list, changedFields(bodyOf(list), body))
          : createPriceList(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(list ? 'ui.price_list.edit' : 'ui.price_list.new')}
      once={!list}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.code')}
        value={code}
        onChange={setCode}
        maxLength={50}
        isRequired
        {...invalid(error, '/code', t)}
      />
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <SelectField
        label={t('ui.price_list.audience')}
        value={audience}
        onChange={setAudience}
        options={['all', 'kind', 'customer'].map((value) => ({
          value,
          label: t(`ui.price_list.audience_${value}`),
        }))}
      />
      {audience === 'kind' && (
        <SelectField
          label={t('ui.customer.kind')}
          isRequired
          value={kind || null}
          onChange={setKind}
          options={CUSTOMER_KINDS.map((value) => ({
            value,
            label: t(`ui.customer.kind_${value}`),
          }))}
          {...invalid(error, '/customer_kind', t)}
        />
      )}
      {audience === 'customer' && (
        <SelectField
          label={t('ui.customer.customer')}
          isRequired
          value={customer || null}
          onChange={setCustomer}
          options={withCurrent(
            customers.map((item) => ({ value: item.id, label: item.legal_name })),
            customer,
            selected,
          )}
          {...invalid(error, '/customer_id', t)}
        />
      )}
      <CurrencyField
        value={currency}
        onChange={setCurrency}
        isRequired
        {...invalid(error, '/currency', t)}
      />
      <DayField
        label={t('ui.price_list.valid_from')}
        value={from}
        onChange={setFrom}
        isRequired
        {...invalid(error, '/valid_from', t)}
      />
      <DayField
        label={t('ui.price_list.valid_until')}
        value={until}
        onChange={setUntil}
        {...invalid(error, '/valid_until', t)}
      />
      <NumberField
        label={t('ui.price_list.max_discount')}
        description={t('ui.price_list.max_discount_hint')}
        minValue={0}
        maxValue={100}
        value={discount}
        onChange={setDiscount}
        isDisabled={!access.can('workspace.manage')}
        formatOptions={{ maximumFractionDigits: 2 }}
        {...invalid(error, '/max_discount_pct', t)}
      />
      {lines.map((line, index) => (
        <FieldGroup key={line.key} legend={t('ui.price_list.line', { number: index + 1 })}>
          <SelectField
            label={t('ui.finished_stock.product')}
            isRequired
            value={line.product || null}
            onChange={(product) => change(line.key, { product })}
            options={withCurrent(productOptions, line.product, selected)}
            {...invalid(error, `/items/${index}/product_id`, t)}
          />
          <NumberField
            label={t('ui.price_list.min_quantity')}
            minValue={1}
            step={1}
            isRequired
            value={line.quantity}
            onChange={(quantity) => change(line.key, { quantity })}
            formatOptions={{ maximumFractionDigits: 0 }}
            {...invalid(error, `/items/${index}/min_quantity`, t)}
          />
          <NumberField
            label={t('ui.purchasing.unit_price')}
            minValue={0}
            isRequired
            value={line.price}
            onChange={(price) => change(line.key, { price })}
            formatOptions={{ maximumFractionDigits: 4 }}
            {...invalid(error, `/items/${index}/unit_price`, t)}
          />
          <Button
            variant="secondary"
            onPress={() => setLines((now) => now.filter((item) => item.key !== line.key))}
          >
            {t('ui.purchasing.remove_line')}
          </Button>
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setLines((now) => [...now, newLine(Math.max(-1, ...now.map((item) => item.key)) + 1)])
          }
        >
          {t('ui.purchasing.add_line')}
        </Button>
      </div>
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** Loads the lines of the list and the names for the selects before the form opens. */
function PriceListForm({
  workspaceId,
  access,
  card,
  ...props
}: CardFormProps<PriceList> & { workspaceId: string; access: TradeAccess }) {
  const id = card?.id;
  const data = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [list, customers, products] = await Promise.all([
          id ? getPriceList(workspaceId, id, signal) : null,
          readAll((cursor) => listCustomers(workspaceId, { limit: 200, cursor }, signal)),
          readAll((cursor) =>
            listProducts(workspaceId, { active: true, limit: 200, cursor }, signal),
          ),
        ]);
        return { list, customers, products };
      },
      [workspaceId, id],
    ),
  );
  if (data.status !== 'ready') return <LoadState load={data} />;
  return <PriceListFields {...props} {...data.data} workspaceId={workspaceId} access={access} />;
}

/** The lines of one list, for a user who only reads. */
function PriceLines({ workspaceId, list }: { workspaceId: string; list: PriceList }) {
  const t = useTranslate();
  const data = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [detail, products] = await Promise.all([
          getPriceList(workspaceId, list.id, signal),
          readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal)),
        ]);
        const names = new Map(products.map((item) => [item.id, item.name]));
        return detail.items.map((item) => ({
          ...item,
          id: `${item.product_id}:${item.min_quantity}`,
          name: names.get(item.product_id),
        }));
      },
      [workspaceId, list.id],
    ),
  );
  if (data.status !== 'ready') return <LoadState load={data} />;
  return (
    <DataTable
      aria-label={t('ui.price_list.prices', { name: list.name })}
      rows={data.data}
      emptyState={<StateView kind="empty" title={t('ui.price_list.no_lines')} />}
      columns={[
        {
          id: 'product',
          header: t('ui.finished_stock.product'),
          isRowHeader: true,
          render: (item) => item.name ?? t('ui.purchasing.selected_record'),
        },
        {
          id: 'min_quantity',
          header: t('ui.price_list.min_quantity'),
          numeric: true,
          render: (item) => item.min_quantity,
        },
        {
          id: 'price',
          header: t('ui.purchasing.unit_price'),
          numeric: true,
          render: (item) => money(item.unit_price, list.currency),
        },
      ]}
    />
  );
}

/** Settings: price lists (E66, #2267). Field sales reads, the sales office edits. */
export function PriceListsScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [shown, setShown] = useState<PriceList | null>(null);
  return (
    <CardScreen<PriceList>
      title={t('ui.price_list.title')}
      description={t('ui.price_list.body')}
      newLabel={t('ui.price_list.new')}
      canEdit={access.canWrite && access.can('sales.approve')}
      load={useCallback(
        (query: CardQuery, signal?: AbortSignal) => listPriceLists(workspaceId, query, signal),
        [workspaceId],
      )}
      columns={[
        {
          id: 'audience',
          header: t('ui.price_list.audience'),
          render: (list) =>
            list.customer_kind
              ? t(`ui.customer.kind_${list.customer_kind}`)
              : t(
                  list.customer_id
                    ? 'ui.price_list.audience_customer'
                    : 'ui.price_list.audience_all',
                ),
        },
        {
          id: 'validity',
          header: t('ui.price_list.validity'),
          render: (list) =>
            `${formatDay(list.valid_from, locale)} – ${
              list.valid_until ? formatDay(list.valid_until, locale) : '…'
            }`,
        },
        { id: 'currency', header: t('ui.purchasing.currency'), render: (list) => list.currency },
        {
          id: 'max_discount',
          header: t('ui.price_list.max_discount'),
          numeric: true,
          render: (list) => list.max_discount_pct,
        },
      ]}
      rowActions={(list) => (
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('ui.price_list.show_named', { name: list.name })}
          onPress={() => setShown(shown?.id === list.id ? null : list)}
        >
          {t('ui.price_list.show')}
        </Button>
      )}
      form={(props) => <PriceListForm {...props} workspaceId={workspaceId} access={access} />}
    >
      {shown && (
        <PriceLines key={`${shown.id}:${shown.version}`} workspaceId={workspaceId} list={shown} />
      )}
    </CardScreen>
  );
}
