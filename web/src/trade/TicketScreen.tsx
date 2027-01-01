import { useCallback, useState } from 'react';
import { formatDateTime, formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, SelectField, TextField } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { SERVICE_TICKETS_HASH, serviceEquipmentHash } from '../shell/screenLinks';
import { FileLink } from './files';
import { useLoad, useSubmit } from './hooks';
import { getTicket, stepTicket, type ServiceTicket } from './operationsApi';
import {
  Facts,
  FormFrame,
  LoadState,
  ReasonForm,
  RecordStatus,
  StaleDraft,
  TradePage,
} from './parts';
import { usePeople, type People } from './people';
import { amount, invalid, optional, ownOnly, withCurrent, type TradeAccess } from './support';
import { TicketForm } from './TicketForm';

type Action = 'assigned' | 'resolved' | 'closed' | 'edit';

function AssignForm({
  workspaceId,
  ticket,
  access,
  people,
  onDone,
  onStale,
  onCancel,
}: {
  workspaceId: string;
  ticket: ServiceTicket;
  access: TradeAccess;
  people: People;
  onDone: () => void;
  onStale: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [person, setPerson] = useState(ticket.assigned_to ?? access.userId ?? '');
  const [note, setNote] = useState('');
  // Field sales takes a ticket only for itself.
  const options = ownOnly(access)
    ? people.options.filter((item) => item.value === access.userId)
    : people.options;
  return (
    <FormFrame
      title={t('ui.service.step_assigned')}
      saveLabel={t('ui.service.step_assigned')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={() =>
        void submit.save(
          () =>
            stepTicket(workspaceId, ticket, {
              status: 'assigned',
              assigned_to: person || null,
              note: optional(note),
            }),
          onDone,
          onStale,
        )
      }
      onCancel={onCancel}
    >
      <SelectField
        label={t('ui.service.technician')}
        isRequired
        value={person || null}
        onChange={setPerson}
        options={withCurrent(options, person, people.name(person))}
        {...invalid(submit.error, '/assigned_to', t)}
      />
      <TextField
        label={t('ui.purchasing.notes')}
        value={note}
        onChange={setNote}
        maxLength={2000}
      />
    </FormFrame>
  );
}

/** E83: one ticket with its steps and its visits. A visit is recorded on the iPad or iPhone. */
export function TicketScreen({
  workspaceId,
  ticketId,
  access,
}: {
  workspaceId: string;
  ticketId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Action | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getTicket(workspaceId, ticketId, signal),
      [workspaceId, ticketId],
    ),
  );
  const back = <TextLink href={SERVICE_TICKETS_HASH}>{t('ui.service.tickets')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.service.ticket')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const ticket = load.data;
  const { status } = ticket;
  const actions: Action[] = [];
  if (access.canWrite && access.can('service.manage')) {
    if (status === 'visited') actions.push('resolved');
    if (status === 'resolved') actions.push('closed');
    if (status === 'open' || status === 'assigned' || status === 'visited') {
      actions.push('assigned', 'edit');
    }
  }
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const form = {
    workspaceId,
    ticket,
    onCancel: () => close(null, notice === 'stale'),
    onStale: () => setNotice('stale'),
  };
  return (
    <TradePage title={ticket.ticket_number} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open === 'edit' ? (
        <TicketForm {...form} access={access} onSaved={() => close('saved')} />
      ) : open === 'assigned' ? (
        <AssignForm {...form} access={access} people={people} onDone={() => close('saved')} />
      ) : open ? (
        <ReasonForm
          key={open}
          title={t(`ui.service.step_${open}`)}
          hint={t(`ui.service.hint_${open}`)}
          reason={open === 'resolved' ? 'required' : 'optional'}
          reasonLabel={t(open === 'resolved' ? 'ui.service.solution' : 'ui.purchasing.notes')}
          write={(note) => stepTicket(workspaceId, ticket, { status: open, note })}
          onDone={() => close('saved')}
          onStale={form.onStale}
          onCancel={form.onCancel}
        />
      ) : (
        actions.length > 0 && (
          <div className="trade-actions">
            {actions.map((action) => (
              <Button
                key={action}
                variant={action === 'edit' ? 'secondary' : 'primary'}
                onPress={() => {
                  setNotice(null);
                  setOpen(action);
                }}
              >
                {t(action === 'edit' ? 'ui.purchasing.edit' : `ui.service.step_${action}`)}
              </Button>
            ))}
          </div>
        )
      )}
      {open !== 'edit' && (
        <Facts
          fields={[
            [t('ui.purchasing.status'), <RecordStatus key="status" of="ticket" status={status} />],
            [t('ui.service.subject'), ticket.subject],
            [t('ui.purchasing.description'), ticket.description],
            [t('ui.customer.customer'), ticket.customer_name],
            [t('ui.sales_order.delivery_point'), ticket.delivery_point_name],
            [t('ui.purchasing.address'), ticket.address],
            [
              t('ui.service.equipment_one'),
              ticket.equipment_id && (
                <TextLink key="equipment" href={serviceEquipmentHash(ticket.equipment_id)}>
                  {ticket.equipment_code ?? t('ui.purchasing.selected_record')}
                </TextLink>
              ),
            ],
            [t('ui.service.technician'), ticket.assigned_to && people.name(ticket.assigned_to)],
            [t('ui.service.planned_on'), ticket.planned_on && formatDay(ticket.planned_on, locale)],
          ]}
        />
      )}
      <section className="trade-section">
        <Heading level={2}>{t('ui.service.visits')}</Heading>
        {ticket.visits.length === 0 ? (
          <p className="trade-muted">{t('ui.service.no_visits')}</p>
        ) : (
          <List className="trade-cards">
            {ticket.visits.map((visit) => (
              <ListItem key={visit.id} className="trade-card">
                <Facts
                  fields={[
                    [
                      t('ui.service.visited_at'),
                      `${formatDateTime(visit.visited_at, locale)} · ${people.name(visit.visited_by)}`,
                    ],
                    [t('ui.service.work_done'), visit.work_done],
                    [
                      t('ui.service.parts'),
                      visit.parts
                        .map((part) => `${part.name}: ${amount(part.quantity, part.unit, t)}`)
                        .join(', '),
                    ],
                    [t('ui.service.signer'), visit.signer_name],
                  ]}
                />
                {visit.signature_file_id && (
                  <FileLink
                    workspaceId={workspaceId}
                    fileId={visit.signature_file_id}
                    label={t('ui.shipment.signature')}
                  />
                )}
              </ListItem>
            ))}
          </List>
        )}
      </section>
      <section className="trade-section">
        <Heading level={2}>{t('ui.complaint.history')}</Heading>
        <List className="trade-lines">
          {ticket.events.map((event, index) => (
            <ListItem key={index} className="trade-line">
              <RecordStatus of="ticket" status={event.status} />
              <span>{formatDateTime(event.created_at, locale)}</span>
              <span>{people.name(event.created_by)}</span>
              {event.note && <span>{event.note}</span>}
            </ListItem>
          ))}
        </List>
      </section>
    </TradePage>
  );
}
