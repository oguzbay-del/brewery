import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  Checkbox,
  DataTable,
  NumberField,
  SelectField,
  StateView,
  TextField,
  type DataTableColumn,
} from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { PLANNING_HASH } from '../shell/screenLinks';
import { listProducts, readAll } from './api';
import { useLoad, usePages, useSubmit } from './hooks';
import {
  createStandingOrder,
  listStandingOrders,
  updateStandingOrder,
  type NewStandingOrder,
  type StandingOrder,
} from './operationsApi';
import { DayField, FormFrame, LoadState, MoreButton, StaleDraft, TradePage } from './parts';
import { CustomerField, NONE } from './references';
import {
  changedFields,
  invalid,
  optional,
  seesCustomers,
  today,
  withCurrent,
  type TradeAccess,
} from './support';

const DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** 1 is Monday. 2024-01-01 was a Monday. */
function weekdayName(day: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    Date.UTC(2024, 0, day),
  );
}

function bodyOf(order: StandingOrder): NewStandingOrder {
  return {
    name: order.name,
    product_id: order.product_id,
    customer_id: order.customer_id ?? null,
    quantity: order.quantity,
    weekday: order.weekday,
    starts_on: order.starts_on,
    ends_on: order.ends_on ?? null,
    active: order.active,
    notes: order.notes ?? null,
  };
}

function StandingOrderForm({
  workspaceId,
  access,
  order,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  access: TradeAccess;
  order: StandingOrder | null;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const submit = useSubmit();
  const { error } = submit;
  const [name, setName] = useState(order?.name ?? '');
  const [product, setProduct] = useState(order?.product_id ?? '');
  const [customer, setCustomer] = useState(order?.customer_id ?? NONE);
  const [quantity, setQuantity] = useState(order?.quantity ?? Number.NaN);
  const [weekday, setWeekday] = useState(String(order?.weekday ?? 1));
  const [starts, setStarts] = useState(order?.starts_on ?? today());
  const [ends, setEnds] = useState(order?.ends_on ?? '');
  const [active, setActive] = useState(order?.active ?? true);
  const [notes, setNotes] = useState(order?.notes ?? '');
  // The product list is for the sales and the packaging roles.
  const readsProducts = access.can('sales.view') || access.can('packaging.view');
  const products = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readsProducts
          ? readAll((cursor) => listProducts(workspaceId, { limit: 200, cursor }, signal))
          : Promise.resolve([]),
      [workspaceId, readsProducts],
    ),
  );
  if (products.status !== 'ready') return <LoadState load={products} />;
  const send = () => {
    const body: NewStandingOrder = {
      name: name.trim(),
      product_id: product,
      customer_id: customer === NONE ? null : customer,
      quantity,
      weekday: Number(weekday),
      starts_on: starts,
      ends_on: optional(ends),
      active,
      notes: optional(notes),
    };
    void submit.save(
      () =>
        order
          ? updateStandingOrder(workspaceId, order, changedFields(bodyOf(order), body))
          : createStandingOrder(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(order ? 'ui.planning.edit_standing' : 'ui.planning.new_standing')}
      once={!order}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <SelectField
        label={t('ui.finished_stock.product')}
        isRequired
        value={product || null}
        onChange={setProduct}
        options={withCurrent(
          products.data
            .filter((item) => item.active)
            .map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` })),
          product,
          order?.product_name ?? t('ui.purchasing.selected_record'),
        )}
        {...invalid(error, '/product_id', t)}
      />
      {seesCustomers(access) && (
        <CustomerField
          workspaceId={workspaceId}
          access={access}
          value={customer}
          onChange={setCustomer}
          emptyLabel={t('ui.planning.own_use')}
          currentName={order?.customer_name}
          {...invalid(error, '/customer_id', t)}
        />
      )}
      <NumberField
        label={t('ui.planning.weekly_packages')}
        minValue={1}
        isRequired
        value={quantity}
        onChange={setQuantity}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...invalid(error, '/quantity', t)}
      />
      <SelectField
        label={t('ui.planning.weekday')}
        value={weekday}
        onChange={setWeekday}
        options={DAYS.map((day) => ({ value: String(day), label: weekdayName(day, locale) }))}
      />
      <DayField
        label={t('ui.planning.starts_on')}
        value={starts}
        onChange={setStarts}
        isRequired
        {...invalid(error, '/starts_on', t)}
      />
      <DayField
        label={t('ui.planning.ends_on')}
        value={ends}
        onChange={setEnds}
        {...invalid(error, '/ends_on', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
      <Checkbox label={t('ui.purchasing.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** E79: the standing weekly orders. They are a need of the plan, not a sales order. */
export function StandingOrdersScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [open, setOpen] = useState<StandingOrder | 'new' | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const orders = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listStandingOrders(workspaceId, { cursor }, signal),
      [workspaceId],
    ),
  );
  const manages = access.canWrite && access.can('planning.manage');
  const start = (order: StandingOrder | 'new') => {
    setNotice(null);
    setOpen(order);
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) orders.reload();
  };
  const columns: DataTableColumn<StandingOrder>[] = [
    {
      id: 'name',
      header: t('ui.purchasing.name'),
      isRowHeader: true,
      render: (row) => row.name,
    },
    { id: 'product', header: t('ui.finished_stock.product'), render: (row) => row.product_name },
    {
      id: 'customer',
      header: t('ui.customer.customer'),
      render: (row) => row.customer_name ?? '—',
    },
    {
      id: 'quantity',
      header: t('ui.planning.weekly_packages'),
      numeric: true,
      render: (row) => formatNumber(row.quantity),
    },
    {
      id: 'weekday',
      header: t('ui.planning.weekday'),
      render: (row) => weekdayName(row.weekday, locale),
    },
    {
      id: 'period',
      header: t('ui.planning.period'),
      render: (row) =>
        `${formatDay(row.starts_on, locale)} – ${row.ends_on ? formatDay(row.ends_on, locale) : ''}`,
    },
    {
      id: 'active',
      header: t('ui.purchasing.status'),
      render: (row) => t(row.active ? 'ui.purchasing.active' : 'ui.purchasing.inactive'),
    },
  ];
  if (manages) {
    columns.push({
      id: 'actions',
      header: t('ui.purchasing.actions'),
      render: (row) => (
        <Button
          variant="secondary"
          size="sm"
          // Another form in place of an open one would lose its values and its key.
          isDisabled={open !== null}
          aria-label={t('ui.purchasing.edit_named', { name: row.name })}
          onPress={() => start(row)}
        >
          {t('ui.purchasing.edit')}
        </Button>
      ),
    });
  }
  return (
    <TradePage
      title={t('ui.planning.standing_orders')}
      description={t('ui.planning.standing_body')}
      actions={
        <>
          <TextLink href={PLANNING_HASH}>{t('ui.planning.title')}</TextLink>
          {manages && !open && (
            <Button onPress={() => start('new')}>{t('ui.planning.new_standing')}</Button>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open && (
        <StandingOrderForm
          key={open === 'new' ? 'new' : open.id}
          workspaceId={workspaceId}
          access={access}
          order={open === 'new' ? null : open}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      )}
      {orders.status !== 'ready' ? (
        <LoadState load={orders} />
      ) : (
        <DataTable
          aria-label={t('ui.planning.standing_orders')}
          rows={orders.data}
          emptyState={<StateView kind="empty" title={t('ui.planning.empty_standing')} />}
          columns={columns}
        />
      )}
      <MoreButton pages={orders} />
    </TradePage>
  );
}
