import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, Checkbox, NumberField, SelectField, TextField } from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import {
  createTrigger,
  listTriggers,
  updateTrigger,
  type ChecklistTrigger,
  type NewChecklistTrigger,
} from './checklistsApi';
import { useLoad, useSubmit } from './hooks';
import { FormFrame, LoadState, StaleDraft } from './parts';
import { usePeople, type People } from './people';
import { NONE } from './references';
import { changedFields, invalid, localDay, withCurrent, type TradeAccess } from './support';

const EVENTS = ['before_fill', 'vehicle_departure', 'keg_wash', 'service_visit'] as const;
const UNITS = ['day', 'week', 'month'] as const;

/** `datetime-local` value of a time, in local time, cut to the minute. */
function localInput(time: string | number): string {
  const date = new Date(time);
  const two = (value: number) => String(value).padStart(2, '0');
  return `${localDay(date.getTime())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

function bodyOf(trigger: ChecklistTrigger): NewChecklistTrigger {
  return {
    template_id: trigger.template_id,
    name: trigger.name,
    trigger_kind: trigger.trigger_kind,
    event_type: trigger.event_type ?? null,
    starts_at: trigger.starts_at ?? null,
    recurrence_unit: trigger.recurrence_unit ?? null,
    recurrence_interval: trigger.recurrence_interval ?? null,
    assigned_to: trigger.assigned_to ?? null,
    active: trigger.active,
  };
}

function TriggerForm({
  workspaceId,
  templateId,
  trigger,
  people,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  templateId: string;
  trigger: ChecklistTrigger | null;
  people: People;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [name, setName] = useState(trigger?.name ?? '');
  const [kind, setKind] = useState(trigger?.trigger_kind ?? 'schedule');
  const [event, setEvent] = useState<string>(trigger?.event_type ?? EVENTS[0]);
  const [savedStart] = useState(() => localInput(trigger?.starts_at ?? Date.now()));
  const [starts, setStarts] = useState(savedStart);
  const [unit, setUnit] = useState(trigger?.recurrence_unit ?? NONE);
  const [interval, setInterval] = useState(trigger?.recurrence_interval ?? 1);
  const [person, setPerson] = useState(trigger?.assigned_to ?? NONE);
  const [active, setActive] = useState(trigger?.active ?? true);
  const send = () => {
    const schedule = kind === 'schedule';
    const repeats = schedule && unit !== NONE;
    const body: NewChecklistTrigger = {
      template_id: templateId,
      name: name.trim(),
      trigger_kind: kind,
      event_type: schedule ? null : event,
      // The field has no seconds: a start that the user did not touch must not change, because a
      // changed start cancels the open task.
      starts_at: !schedule
        ? null
        : trigger?.starts_at && starts === savedStart
          ? trigger.starts_at
          : new Date(starts).toISOString(),
      recurrence_unit: repeats ? unit : null,
      recurrence_interval: repeats ? interval : null,
      assigned_to: person === NONE ? null : person,
      active,
    };
    void submit.save(
      () =>
        trigger
          ? updateTrigger(workspaceId, trigger, changedFields(bodyOf(trigger), body))
          : createTrigger(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(trigger ? 'ui.checklists.trigger_form' : 'ui.checklists.add_trigger')}
      once={!trigger}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      {trigger && <p className="trade-muted">{t('ui.checklists.trigger_reopens')}</p>}
      <TextField
        label={t('ui.checklists.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <SelectField
        label={t('ui.checklists.trigger_type')}
        value={kind}
        onChange={setKind}
        // The server keeps the type of a saved trigger.
        isDisabled={trigger !== null}
        options={['schedule', 'event'].map((value) => ({
          value,
          label: t(`ui.checklists.trigger_${value}`),
        }))}
      />
      {kind === 'event' ? (
        <SelectField
          label={t('ui.checklists.event')}
          value={event}
          onChange={setEvent}
          options={EVENTS.map((value) => ({ value, label: t(`ui.checklists.event_${value}`) }))}
          {...invalid(error, '/event_type', t)}
        />
      ) : (
        <>
          <TextField
            label={t('ui.checklists.starts_at')}
            type="datetime-local"
            value={starts}
            onChange={setStarts}
            isRequired
            {...invalid(error, '/starts_at', t)}
          />
          <SelectField
            label={t('ui.checklists.repeat')}
            value={unit}
            onChange={setUnit}
            options={[
              { value: NONE, label: t('ui.checklists.once') },
              ...UNITS.map((value) => ({ value, label: t(`ui.checklists.unit_${value}`) })),
            ]}
            {...invalid(error, '/recurrence_unit', t)}
          />
          {unit !== NONE && (
            <NumberField
              label={t(`ui.checklists.interval_${unit}`)}
              minValue={1}
              maxValue={365}
              isRequired
              value={interval}
              onChange={setInterval}
              formatOptions={{ maximumFractionDigits: 0 }}
              {...invalid(error, '/recurrence_interval', t)}
            />
          )}
        </>
      )}
      <SelectField
        label={t('ui.checklists.assignee')}
        value={person}
        onChange={setPerson}
        options={withCurrent(
          [{ value: NONE, label: t('ui.checklists.anybody') }, ...people.options],
          person,
          people.name(person),
        )}
        {...invalid(error, '/assigned_to', t)}
      />
      <Checkbox label={t('ui.checklists.active')} isSelected={active} onChange={setActive} />
    </FormFrame>
  );
}

/** The rules that open the tasks of one template: a time, or an event. */
export function ChecklistTriggers({
  workspaceId,
  templateId,
  access,
}: {
  workspaceId: string;
  templateId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<'new' | ChecklistTrigger | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const triggers = useLoad(
    useCallback(
      (signal: AbortSignal) => listTriggers(workspaceId, templateId, signal),
      [workspaceId, templateId],
    ),
  );
  const manages = access.canWrite && access.can('checklists.manage');
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) triggers.reload();
  };
  const start = (next: typeof open) => {
    setNotice(null);
    setOpen(next);
  };
  const when = (row: ChecklistTrigger) => {
    if (row.trigger_kind === 'event') {
      return `${t('ui.checklists.trigger_event')}: ${t(`ui.checklists.event_${row.event_type}`)}`;
    }
    const repeat =
      row.recurrence_unit && row.recurrence_interval
        ? t(`ui.checklists.every_${row.recurrence_unit}`, { n: row.recurrence_interval })
        : t('ui.checklists.once');
    return [repeat, row.starts_at && formatDateTime(row.starts_at, locale)]
      .filter((text) => text)
      .join(' · ');
  };
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.checklists.triggers')}</Heading>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open && (
        <TriggerForm
          key={open === 'new' ? 'new' : open.id}
          workspaceId={workspaceId}
          templateId={templateId}
          trigger={open === 'new' ? null : open}
          people={people}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      )}
      {triggers.status !== 'ready' ? (
        <LoadState load={triggers} />
      ) : triggers.data.length === 0 ? (
        <p className="trade-muted">{t('ui.checklists.no_triggers')}</p>
      ) : (
        <List className="trade-lines">
          {triggers.data.map((row) => (
            <ListItem key={row.id} className="trade-line">
              <strong>{row.name}</strong>
              <span>{when(row)}</span>
              <span>
                {row.assigned_to ? people.name(row.assigned_to) : t('ui.checklists.anybody')}
              </span>
              {!row.active && <span>{t('ui.checklists.inactive')}</span>}
              {manages && (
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
              )}
            </ListItem>
          ))}
        </List>
      )}
      {manages && !open && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => start('new')}>
            {t('ui.checklists.add_trigger')}
          </Button>
        </div>
      )}
    </section>
  );
}
