import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, Checkbox, SelectField, TextField } from '../kit';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import {
  createVisit,
  listVisits,
  updateVisit,
  type CustomerVisit,
  type NewCustomerVisit,
} from './api';
import { usePages, useSubmit } from './hooks';
import { DayField, FormFrame, LoadState, MoreButton, RecordStatus, StaleDraft } from './parts';
import type { People } from './people';
import { changedFields, invalid, optional, today, VISIT_STATUSES, withCurrent } from './support';

interface VisitProps {
  workspaceId: string;
  customerId: string;
  /** True for the office: it can give a visit to another person. */
  canAssign: boolean;
  userId: string | null;
  people: People;
}

type VisitBody = Omit<NewCustomerVisit, 'visited_at'>;

function bodyOf(visit: CustomerVisit): VisitBody {
  return {
    assigned_to: visit.assigned_to,
    status: visit.status,
    planned_on: visit.planned_on ?? null,
    note: visit.note ?? null,
    follow_up: visit.follow_up ?? null,
    follow_up_on: visit.follow_up_on ?? null,
    follow_up_done: visit.follow_up_done,
  };
}

function VisitForm({
  workspaceId,
  customerId,
  canAssign,
  userId,
  people,
  visit,
  onSaved,
  onCancel,
  onStale,
}: VisitProps & {
  /** `null` for a new visit. */
  visit: CustomerVisit | null;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [status, setStatus] = useState(visit?.status ?? 'planned');
  const [person, setPerson] = useState(visit?.assigned_to ?? userId ?? '');
  const [plannedOn, setPlannedOn] = useState(visit ? (visit.planned_on ?? '') : today());
  const [note, setNote] = useState(visit?.note ?? '');
  const [task, setTask] = useState(visit?.follow_up ?? '');
  const [taskDay, setTaskDay] = useState(visit?.follow_up_on ?? '');
  const [taskDone, setTaskDone] = useState(visit?.follow_up_done ?? false);

  const send = () => {
    const followUp = optional(task);
    const body: VisitBody = {
      // The server takes the caller when no person is given.
      assigned_to: person || null,
      status,
      planned_on: optional(plannedOn),
      note: optional(note),
      follow_up: followUp,
      follow_up_on: followUp ? optional(taskDay) : null,
      follow_up_done: followUp !== null && taskDone,
    };
    void submit.save(
      () =>
        visit
          ? updateVisit(workspaceId, visit, changedFields(bodyOf(visit), body))
          : createVisit(workspaceId, customerId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(visit ? 'ui.visit.edit' : 'ui.visit.new')}
      submit={submit}
      once
      onSubmit={send}
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.purchasing.status')}
        value={status}
        onChange={setStatus}
        options={VISIT_STATUSES.map((value) => ({ value, label: t(`ui.visit.status_${value}`) }))}
      />
      {status === 'done' && visit?.status !== 'done' && (
        <p className="trade-muted">{t('ui.visit.done_hint')}</p>
      )}
      {canAssign && person !== '' && (
        <SelectField
          label={t('ui.visit.person')}
          value={person}
          onChange={setPerson}
          options={withCurrent(people.options, person, people.name(person))}
          {...invalid(error, '/assigned_to', t)}
        />
      )}
      <DayField
        label={t('ui.visit.planned_on')}
        value={plannedOn}
        onChange={setPlannedOn}
        isRequired={status === 'planned'}
        {...invalid(error, '/planned_on', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={note}
        onChange={setNote}
        maxLength={4000}
      />
      <TextField
        label={t('ui.visit.follow_up')}
        value={task}
        onChange={setTask}
        maxLength={500}
        {...invalid(error, '/follow_up', t)}
      />
      {task.trim() !== '' && (
        <>
          <DayField label={t('ui.visit.follow_up_on')} value={taskDay} onChange={setTaskDay} />
          <Checkbox
            label={t('ui.visit.follow_up_done')}
            isSelected={taskDone}
            onChange={setTaskDone}
          />
        </>
      )}
    </FormFrame>
  );
}

/** E65: the visits of a customer, newest first. Only for the sales roles. */
export function CustomerVisits({ canManage, ...props }: VisitProps & { canManage: boolean }) {
  const { workspaceId, customerId, people } = props;
  const t = useTranslate();
  const locale = useLocale();
  const [editing, setEditing] = useState<{ visit: CustomerVisit | null } | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const visits = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listVisits(workspaceId, { customer_id: customerId, cursor }, signal),
      [workspaceId, customerId],
    ),
  );
  const open = (visit: CustomerVisit | null) => {
    setNotice(null);
    setEditing({ visit });
  };
  const close = (next: 'saved' | null, reload = next !== null) => {
    setEditing(null);
    setNotice(next);
    if (reload) visits.reload();
  };
  const dayOf = (visit: CustomerVisit) =>
    visit.visited_at
      ? formatDateTime(visit.visited_at, locale)
      : visit.planned_on
        ? formatDay(visit.planned_on, locale)
        : t('ui.visit.no_day');
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.visit.title')}</Heading>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {editing && (
        <VisitForm
          key={editing.visit?.id ?? 'new'}
          {...props}
          visit={editing.visit}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      )}
      {visits.status !== 'ready' ? (
        <LoadState load={visits} />
      ) : visits.data.length === 0 ? (
        <p className="trade-muted">{t('ui.visit.empty')}</p>
      ) : (
        <List className="trade-lines">
          {visits.data.map((visit) => (
            <ListItem key={visit.id} className="trade-line">
              <strong>{dayOf(visit)}</strong>
              <RecordStatus of="visit" status={visit.status} />
              <span>{people.name(visit.assigned_to)}</span>
              {visit.note && <span>{visit.note}</span>}
              {visit.follow_up && (
                <span>
                  {t(visit.follow_up_done ? 'ui.visit.task_done' : 'ui.visit.task_open', {
                    task: visit.follow_up,
                  })}
                  {visit.follow_up_on &&
                    ` · ${t('ui.customer.due_on', { date: formatDay(visit.follow_up_on, locale) })}`}
                </span>
              )}
              {canManage && !editing && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('ui.purchasing.edit_named', { name: dayOf(visit) })}
                  onPress={() => open(visit)}
                >
                  {t('ui.purchasing.edit')}
                </Button>
              )}
            </ListItem>
          ))}
        </List>
      )}
      <MoreButton pages={visits} />
      {canManage && !editing && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => open(null)}>
            {t('ui.visit.new')}
          </Button>
        </div>
      )}
    </section>
  );
}
