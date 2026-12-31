import { useCallback, useState, type ReactNode } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, NumberField, SelectField, StateView } from '../kit';
import { Heading } from '../kit/Elements/Elements';
import {
  createSupplierPrice,
  listItems,
  listSupplierPrices,
  readAll,
  type NewSupplierPrice,
  type PurchaseItem,
  type Supplier,
} from './api';
import { useLoad, usePages, useSubmit } from './hooks';
import { CurrencyField, DayField, FormFrame, LoadState, MoreButton } from './parts';
import { amount, invalid, money, optional, optionalNumber, today, unitName } from './support';

function PriceForm({
  workspaceId,
  supplier,
  items,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  supplier: Supplier;
  items: PurchaseItem[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [itemId, setItemId] = useState('');
  const [price, setPrice] = useState(Number.NaN);
  const [currency, setCurrency] = useState(supplier.currency);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState('');
  const [minimum, setMinimum] = useState(Number.NaN);
  const [leadTime, setLeadTime] = useState(Number.NaN);
  const unit = unitName(items.find((item) => item.id === itemId)?.base_unit, t);

  const send = async () => {
    const body: NewSupplierPrice = {
      item_id: itemId,
      price,
      currency: currency.trim(),
      valid_from: from,
      valid_to: optional(to),
      min_quantity: optionalNumber(minimum),
      lead_time_days: optionalNumber(leadTime),
    };
    const done = await submit.run(() =>
      createSupplierPrice(workspaceId, supplier.id, body, submit.keyFor(body)),
    );
    if (done) onSaved();
  };

  return (
    <FormFrame
      title={t('ui.purchasing.add_price')}
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.purchasing.item')}
        isRequired
        value={itemId || null}
        onChange={setItemId}
        options={items
          .filter((item) => item.active)
          .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
      />
      <NumberField
        label={unit ? t('ui.purchasing.price_per_unit', { unit }) : t('ui.purchasing.price')}
        description={t('ui.purchasing.price_hint')}
        minValue={0}
        isRequired
        value={price}
        onChange={setPrice}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(error, '/price', t)}
      />
      <CurrencyField
        value={currency}
        onChange={setCurrency}
        isRequired
        {...invalid(error, '/currency', t)}
      />
      <DayField
        label={t('ui.purchasing.valid_from')}
        value={from}
        onChange={setFrom}
        isRequired
        {...invalid(error, '/valid_from', t)}
      />
      <DayField
        label={t('ui.purchasing.valid_to')}
        value={to}
        onChange={setTo}
        {...invalid(error, '/valid_to', t)}
      />
      <NumberField
        label={t('ui.purchasing.min_quantity')}
        unit={unit}
        minValue={0}
        value={minimum}
        onChange={setMinimum}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(error, '/min_quantity', t)}
      />
      <NumberField
        label={t('ui.purchasing.lead_time_days')}
        minValue={0}
        step={1}
        value={leadTime}
        onChange={setLeadTime}
        {...invalid(error, '/lead_time_days', t)}
      />
    </FormFrame>
  );
}

/** The price list of a supplier with its history. Needs `cost.view`. */
export function SupplierPrices({
  workspaceId,
  supplier,
  canManage,
}: {
  workspaceId: string;
  supplier: Supplier;
  canManage: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [adding, setAdding] = useState(false);
  const items = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listItems(workspaceId, { limit: 200, cursor }, signal)),
      [workspaceId],
    ),
  );
  const prices = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listSupplierPrices(workspaceId, supplier.id, { cursor }, signal),
      [workspaceId, supplier.id],
    ),
  );

  let body: ReactNode;
  if (items.status !== 'ready') body = <LoadState load={items} />;
  else if (prices.status !== 'ready') body = <LoadState load={prices} />;
  else {
    const byId = new Map(items.data.map((item) => [item.id, item]));
    body = (
      <DataTable
        aria-label={t('ui.purchasing.prices')}
        rows={prices.data.map((price) => ({ ...price, item: byId.get(price.item_id) }))}
        emptyState={<StateView kind="empty" title={t('ui.purchasing.empty_prices')} />}
        columns={[
          {
            id: 'item',
            header: t('ui.purchasing.item'),
            isRowHeader: true,
            render: (row) => row.item?.name ?? t('ui.purchasing.selected_record'),
          },
          {
            id: 'price',
            header: t('ui.purchasing.price'),
            numeric: true,
            render: (row) =>
              `${money(row.price, row.currency)} / ${unitName(row.item?.base_unit, t)}`,
          },
          {
            id: 'min',
            header: t('ui.purchasing.min_quantity'),
            numeric: true,
            render: (row) =>
              row.min_quantity == null ? '—' : amount(row.min_quantity, row.item?.base_unit, t),
          },
          {
            id: 'lead',
            header: t('ui.purchasing.lead_time_days'),
            numeric: true,
            render: (row) => row.lead_time_days ?? '—',
          },
          {
            id: 'from',
            header: t('ui.purchasing.valid_from'),
            render: (row) => formatDay(row.valid_from, locale),
          },
          {
            id: 'to',
            header: t('ui.purchasing.valid_to'),
            render: (row) => (row.valid_to ? formatDay(row.valid_to, locale) : '—'),
          },
        ]}
      />
    );
  }

  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.purchasing.prices')}</Heading>
      {canManage && !adding && items.status === 'ready' && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => setAdding(true)}>
            {t('ui.purchasing.add_price')}
          </Button>
        </div>
      )}
      {adding && items.status === 'ready' && (
        <PriceForm
          workspaceId={workspaceId}
          supplier={supplier}
          items={items.data}
          onSaved={() => {
            setAdding(false);
            prices.reload();
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {body}
      <MoreButton pages={prices} />
    </section>
  );
}
