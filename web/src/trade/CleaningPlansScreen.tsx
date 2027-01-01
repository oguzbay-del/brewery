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
  StateView,
  StatusBadge,
  TextField,
  type DataTableColumn,
} from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { SERVICE_CALENDAR_HASH } from '../shell/screenLinks';
import { usePages, useSubmit } from './hooks';
import {
  createCleaningPlan,
  listCleaningPlans,
  recordCleaning,
  updateCleaningPlan,
  type CleaningPlan,
  type NewCleaningPlan,
} from './operationsApi';
import { DayField, FormFrame, LoadState, MoreButton, StaleDraft, TradePage } from './parts';
import { NONE } from './references';
import { PlaceFields } from './serviceFields';
import { changedFields, invalid, optional, today, type TradeAccess } from './support';

function bodyOf(plan: CleaningPlan): NewCleaningPlan {
  return {
    customer_id: plan.customer_id,
    delivery_point_id: plan.delivery_point_id ?? null,
    equipment_id: plan.equipment_id ?? null,
    name: plan.name,
    interval_days: plan.interval_days,
    starts_on: plan.starts_on,
    active: plan.active,
    notes: plan.notes ?? null,
  };
}

interface FormProps {
  workspaceId: string;
  onSaved: () => void;
  onCancel: () => void;
}

function PlanForm({
  workspaceId,
  access,
  plan,
  onSaved,
  onCancel,
  onStale,
}: FormProps & { access: TradeAccess; plan: CleaningPlan | null; onStale: () => void }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [place, setPlace] = useState({
    customer: plan?.customer_id ?? '',
    point: plan?.delivery_point_id ?? NONE,
    equipment: plan?.equipment_id ?? NONE,
  });
  const [name, setName] = useState(plan?.name ?? '');
  const [interval, setInterval] = useState(plan?.interval_days ?? Number.NaN);
  const [starts, setStarts] = useState(plan?.starts_on ?? today());
  const [active, setActive] = useState(plan?.active ?? true);
  const [notes, setNotes] = useState(plan?.notes ?? '');
  const send = () => {
    const body: NewCleaningPlan = {
      customer_id: place.customer,
      delivery_point_id: place.point === NONE ? null : place.point,
      equipment_id: place.equipment === NONE ? null : place.equipment,
      name: name.trim(),
      interval_days: interval,
      starts_on: starts,
      active,
      notes: optional(notes),
    };
    void submit.save(
      () =>
        plan
          ? updateCleaningPlan(workspaceId, plan, changedFields(bodyOf(plan), body))
          : createCleaningPlan(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(plan ? 'ui.service.edit_plan' : 'ui.service.new_plan')}
      once={!plan}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <PlaceFields
        workspaceId={workspaceId}
        access={access}
        value={place}
        onChange={setPlace}
        saved={plan}
        error={error}
      />
      <TextField
        label={t('ui.service.line_name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <NumberField
        label={t('ui.service.interval_days')}
        minValue={1}
        maxValue={365}
        isRequired
        value={interval}
        onChange={setInterval}
        formatOptions={{ maximumFractionDigits: 0 }}
        {...invalid(error, '/interval_days', t)}
      />
      <DayField
        label={t('ui.service.first_cleaning')}
        value={starts}
        onChange={setStarts}
        isRequired
        {...invalid(error, '/starts_on', t)}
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

function CleaningForm({
  workspaceId,
  plan,
  onSaved,
  onCancel,
}: FormProps & { plan: CleaningPlan }) {
  const t = useTranslate();
  const submit = useSubmit();
  const [day, setDay] = useState(today);
  const [notes, setNotes] = useState('');
  const send = async () => {
    const body = { cleaned_on: optional(day), notes: optional(notes) };
    const key = submit.keyFor({ plan: plan.id, ...body });
    if (await submit.run(() => recordCleaning(workspaceId, plan.id, body, key))) onSaved();
  };
  return (
    <FormFrame
      title={t('ui.service.record_named', { name: plan.name })}
      once
      submit={submit}
      onSubmit={() => void send()}
      onCancel={onCancel}
    >
      <DayField
        label={t('ui.service.cleaned_on')}
        value={day}
        onChange={setDay}
        isRequired
        {...invalid(submit.error, '/cleaned_on', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
    </FormFrame>
  );
}

/** E83: the cleaning plans of the beer lines. The next day follows from the last cleaning. */
export function CleaningPlansScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [overdue, setOverdue] = useState(false);
  const [open, setOpen] = useState<
    'new' | { plan: CleaningPlan; action: 'edit' | 'record' } | null
  >(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const plans = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listCleaningPlans(workspaceId, { overdue: overdue || undefined, cursor }, signal),
      [workspaceId, overdue],
    ),
  );
  const manages = access.canWrite && access.can('service.manage');
  const start = (next: typeof open) => {
    setNotice(null);
    setOpen(next);
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) plans.reload();
  };
  const form = {
    workspaceId,
    onSaved: () => close('saved'),
    onCancel: () => close(null, notice === 'stale'),
  };
  const columns: DataTableColumn<CleaningPlan>[] = [
    {
      id: 'name',
      header: t('ui.service.line_name'),
      isRowHeader: true,
      render: (row) => row.name,
    },
    {
      id: 'customer',
      header: t('ui.customer.customer'),
      render: (row) =>
        [row.customer_name, row.delivery_point_name].filter((text) => text).join(' · '),
    },
    {
      id: 'interval',
      header: t('ui.service.interval_days'),
      numeric: true,
      render: (row) => formatNumber(row.interval_days),
    },
    {
      id: 'last',
      header: t('ui.service.last_cleaned'),
      render: (row) => (row.last_cleaned_on ? formatDay(row.last_cleaned_on, locale) : '—'),
    },
    {
      id: 'next',
      header: t('ui.service.next_due'),
      render: (row) =>
        row.active ? (
          <>
            {formatDay(row.next_due_on, locale)}{' '}
            {row.overdue && <StatusBadge tone="error" label={t('ui.service.overdue')} />}
          </>
        ) : (
          t('ui.purchasing.inactive')
        ),
    },
  ];
  if (manages) {
    columns.push({
      id: 'actions',
      header: t('ui.purchasing.actions'),
      render: (row) => (
        <div className="trade-actions">
          {row.active && (
            <Button
              variant="secondary"
              size="sm"
              // Another form in place of an open one would lose its values and its key.
              isDisabled={open !== null}
              aria-label={t('ui.service.record_named', { name: row.name })}
              onPress={() => start({ plan: row, action: 'record' })}
            >
              {t('ui.service.record')}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            // Another form in place of an open one would lose its values and its key.
            isDisabled={open !== null}
            aria-label={t('ui.purchasing.edit_named', { name: row.name })}
            onPress={() => start({ plan: row, action: 'edit' })}
          >
            {t('ui.purchasing.edit')}
          </Button>
        </div>
      ),
    });
  }
  return (
    <TradePage
      title={t('ui.service.plans')}
      actions={
        <>
          <TextLink href={SERVICE_CALENDAR_HASH}>{t('ui.service.title')}</TextLink>
          {manages && !open && (
            <Button onPress={() => start('new')}>{t('ui.service.new_plan')}</Button>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open &&
        (open !== 'new' && open.action === 'record' ? (
          <CleaningForm key={`record:${open.plan.id}`} {...form} plan={open.plan} />
        ) : (
          <PlanForm
            key={open === 'new' ? 'new' : open.plan.id}
            {...form}
            access={access}
            plan={open === 'new' ? null : open.plan}
            onStale={() => setNotice('stale')}
          />
        ))}
      <Checkbox label={t('ui.service.only_overdue')} isSelected={overdue} onChange={setOverdue} />
      {plans.status !== 'ready' ? (
        <LoadState load={plans} />
      ) : (
        <DataTable
          aria-label={t('ui.service.plans')}
          rows={plans.data}
          emptyState={<StateView kind="empty" title={t('ui.service.empty_plans')} />}
          columns={columns}
        />
      )}
      <MoreButton pages={plans} />
    </TradePage>
  );
}
