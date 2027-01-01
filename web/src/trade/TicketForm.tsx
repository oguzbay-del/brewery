import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { TextField } from '../kit';
import { useSubmit } from './hooks';
import {
  createTicket,
  updateTicket,
  type NewServiceTicket,
  type ServiceTicket,
} from './operationsApi';
import { DayField, FormFrame } from './parts';
import { NONE } from './references';
import { PlaceFields } from './serviceFields';
import { changedFields, invalid, optional, type TradeAccess } from './support';

function bodyOf(ticket: ServiceTicket): NewServiceTicket {
  return {
    customer_id: ticket.customer_id,
    delivery_point_id: ticket.delivery_point_id ?? null,
    equipment_id: ticket.equipment_id ?? null,
    subject: ticket.subject,
    description: ticket.description ?? null,
    planned_on: ticket.planned_on ?? null,
  };
}

/** E83: a service ticket. */
export function TicketForm({
  workspaceId,
  access,
  ticket,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  access: TradeAccess;
  /** `null` for a new ticket. */
  ticket: ServiceTicket | null;
  onSaved: (ticket: ServiceTicket) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [place, setPlace] = useState({
    customer: ticket?.customer_id ?? '',
    point: ticket?.delivery_point_id ?? NONE,
    equipment: ticket?.equipment_id ?? NONE,
  });
  const [subject, setSubject] = useState(ticket?.subject ?? '');
  const [description, setDescription] = useState(ticket?.description ?? '');
  const [planned, setPlanned] = useState(ticket?.planned_on ?? '');
  const send = () => {
    const body: NewServiceTicket = {
      customer_id: place.customer,
      delivery_point_id: place.point === NONE ? null : place.point,
      equipment_id: place.equipment === NONE ? null : place.equipment,
      subject: subject.trim(),
      description: optional(description),
      planned_on: optional(planned),
    };
    void submit.save(
      () =>
        ticket
          ? updateTicket(workspaceId, ticket, changedFields(bodyOf(ticket), body))
          : createTicket(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(ticket ? 'ui.service.edit_ticket' : 'ui.service.new_ticket')}
      once={!ticket}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <PlaceFields
        workspaceId={workspaceId}
        access={access}
        value={place}
        onChange={setPlace}
        saved={ticket}
        error={error}
      />
      <TextField
        label={t('ui.service.subject')}
        value={subject}
        onChange={setSubject}
        maxLength={200}
        isRequired
        {...invalid(error, '/subject', t)}
      />
      <TextField
        label={t('ui.purchasing.description')}
        value={description}
        onChange={setDescription}
        maxLength={4000}
      />
      <DayField
        label={t('ui.service.planned_on')}
        value={planned}
        onChange={setPlanned}
        {...invalid(error, '/planned_on', t)}
      />
    </FormFrame>
  );
}
