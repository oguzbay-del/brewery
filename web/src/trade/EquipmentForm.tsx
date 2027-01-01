import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { SelectField, TextField } from '../kit';
import { useSubmit } from './hooks';
import {
  createEquipment,
  updateEquipment,
  type CustomerEquipment,
  type NewCustomerEquipment,
} from './operationsApi';
import { FormFrame } from './parts';
import {
  changedFields,
  EQUIPMENT_KINDS,
  FREE_EQUIPMENT_STATUSES,
  invalid,
  optional,
} from './support';

function bodyOf(card: CustomerEquipment): NewCustomerEquipment {
  return {
    code: card.code,
    name: card.name,
    kind: card.kind,
    serial_number: card.serial_number ?? null,
    notes: card.notes ?? null,
    status: card.status,
  };
}

/** E82: an equipment card. The server makes the text of the QR label. */
export function EquipmentForm({
  workspaceId,
  card,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  /** `null` for a new card. */
  card: CustomerEquipment | null;
  onSaved: (card: CustomerEquipment) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(card?.code ?? '');
  const [name, setName] = useState(card?.name ?? '');
  const [kind, setKind] = useState(card?.kind ?? '');
  const [serial, setSerial] = useState(card?.serial_number ?? '');
  const [status, setStatus] = useState(card?.status ?? 'in_stock');
  const [notes, setNotes] = useState(card?.notes ?? '');
  const send = () => {
    const body: NewCustomerEquipment = {
      code: code.trim(),
      name: name.trim(),
      kind,
      serial_number: optional(serial),
      status,
      notes: optional(notes),
    };
    void submit.save(
      () =>
        card
          ? updateEquipment(workspaceId, card, changedFields(bodyOf(card), body))
          : createEquipment(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  return (
    <FormFrame
      title={t(card ? 'ui.service.edit_equipment' : 'ui.service.new_equipment')}
      once={!card}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.code')}
        value={code}
        onChange={setCode}
        maxLength={100}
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
        label={t('ui.service.equipment_kind')}
        isRequired
        value={kind || null}
        onChange={setKind}
        options={EQUIPMENT_KINDS.map((value) => ({ value, label: t(`ui.service.kind_${value}`) }))}
        {...invalid(error, '/kind', t)}
      />
      <TextField
        label={t('ui.service.serial_number')}
        value={serial}
        onChange={setSerial}
        maxLength={100}
        {...invalid(error, '/serial_number', t)}
      />
      {/* A return, not this form, ends the stay at a customer. */}
      {status !== 'assigned' && (
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={FREE_EQUIPMENT_STATUSES.map((value) => ({
            value,
            label: t(`ui.equipment.status_${value}`),
          }))}
          {...invalid(error, '/status', t)}
        />
      )}
      <TextField
        label={t('ui.purchasing.notes')}
        value={notes}
        onChange={setNotes}
        maxLength={2000}
      />
    </FormFrame>
  );
}
