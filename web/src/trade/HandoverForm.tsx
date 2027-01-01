import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Callout, SelectField, TextField } from '../kit';
import { PhotoInput } from './files';
import { useSubmit } from './hooks';
import {
  assignEquipment,
  returnEquipment,
  type CustomerEquipment,
  type NewHandover,
} from './operationsApi';
import { FormFrame } from './parts';
import { CustomerField, NONE, PointField } from './references';
import { FREE_EQUIPMENT_STATUSES, invalid, optional, type TradeAccess } from './support';

/** E82: gives an equipment to a customer, or takes it back. The record has a signature or a reason. */
export function HandoverForm({
  workspaceId,
  card,
  kind,
  access,
  onDone,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  card: CustomerEquipment;
  kind: 'assign' | 'return';
  access: TradeAccess;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [customer, setCustomer] = useState('');
  const [point, setPoint] = useState(NONE);
  const [status, setStatus] = useState<string>('in_stock');
  const [condition, setCondition] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [signer, setSigner] = useState('');
  const [unsigned, setUnsigned] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const assigns = kind === 'assign';
  const send = () => {
    const record: NewHandover = {
      condition: optional(condition),
      photo_file_id: photo,
      signature_file_id: signature,
      signer_name: optional(signer),
      unsigned_reason: signature ? null : optional(unsigned),
    };
    void submit.save(
      () =>
        assigns
          ? assignEquipment(workspaceId, card, {
              ...record,
              customer_id: customer,
              delivery_point_id: point === NONE ? null : point,
            })
          : returnEquipment(workspaceId, card, { ...record, status }),
      onDone,
      onStale,
    );
  };
  const file = { workspaceId, recordKind: 'customer_equipment', recordId: card.id };
  return (
    <FormFrame
      title={t(`ui.service.step_${kind}`)}
      saveLabel={t(`ui.service.step_${kind}`)}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t(`ui.service.hint_${kind}`)}</p>
      {assigns ? (
        <>
          <CustomerField
            workspaceId={workspaceId}
            access={access}
            value={customer}
            onChange={(id) => {
              setCustomer(id);
              setPoint(NONE);
            }}
            isRequired
            {...invalid(error, '/customer_id', t)}
          />
          <PointField
            key={customer}
            workspaceId={workspaceId}
            customerId={customer}
            value={point}
            onChange={setPoint}
            {...invalid(error, '/delivery_point_id', t)}
          />
        </>
      ) : (
        <SelectField
          label={t('ui.service.status_after')}
          value={status}
          onChange={setStatus}
          options={FREE_EQUIPMENT_STATUSES.map((value) => ({
            value,
            label: t(`ui.equipment.status_${value}`),
          }))}
        />
      )}
      <TextField
        label={t('ui.service.condition')}
        value={condition}
        onChange={setCondition}
        maxLength={2000}
      />
      {photo ? (
        <Callout tone="success" role="status" title={t('ui.service.photo_added')} />
      ) : (
        <PhotoInput {...file} label={t('ui.complaint.add_photo')} onUploaded={setPhoto} />
      )}
      {signature ? (
        <Callout tone="success" role="status" title={t('ui.service.signature_added')} />
      ) : (
        <PhotoInput {...file} label={t('ui.service.signature_file')} onUploaded={setSignature} />
      )}
      <TextField
        label={t('ui.service.signer')}
        value={signer}
        onChange={setSigner}
        maxLength={200}
        isRequired={signature !== null}
        {...invalid(error, '/signer_name', t)}
      />
      {!signature && (
        <TextField
          label={t('ui.service.unsigned_reason')}
          description={t('ui.service.unsigned_hint')}
          value={unsigned}
          onChange={setUnsigned}
          maxLength={500}
          isRequired
          {...invalid(error, '/unsigned_reason', t)}
        />
      )}
    </FormFrame>
  );
}
