import { useId, useState } from 'react';
import { ApiError } from '../api/errors';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { createEquipmentWizard, type Equipment, type EquipmentWizardRequest } from './api';
import type { EquipmentText } from './text';
import { Input, Label, Option, SelectBox } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

const MODULE_ID = 'core';

interface Props {
  workspaceId: string;
  strings: EquipmentText;
  onCreated: (equipment: Equipment) => void;
  onCancel: () => void;
  onForbidden?: () => void;
}

function lastSegment(pointer: string): string {
  const trimmed = pointer.replace(/\/+$/, '');
  const index = trimmed.lastIndexOf('/');
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
}

export default function EquipmentWizard({
  workspaceId,
  strings,
  onCreated,
  onCancel,
  onForbidden,
}: Props) {
  const [method, setMethod] = useState<EquipmentWizardRequest['method']>('all_grain');
  const [name, setName] = useState('');
  const [batchVolume, setBatchVolume] = useState('20');
  const [kettleVolume, setKettleVolume] = useState('30');
  const [efficiency, setEfficiency] = useState('72');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const nameId = useId();
  const methodId = useId();
  const batchId = useId();
  const kettleId = useId();
  const efficiencyId = useId();

  function create(): void {
    if (busy) return;
    setFormError(null);
    const batch = Number(batchVolume);
    const kettle = Number(kettleVolume);
    const efficiencyValue = efficiency.trim() === '' ? undefined : Number(efficiency);
    if (!Number.isFinite(batch) || batch <= 0 || !Number.isFinite(kettle) || kettle <= 0) {
      setFieldErrors({});
      setFormError(strings.invalidFields);
      return;
    }
    if (
      efficiencyValue !== undefined &&
      (!Number.isFinite(efficiencyValue) || efficiencyValue < 0 || efficiencyValue > 100)
    ) {
      setFieldErrors({});
      setFormError(strings.invalidFields);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    const body: EquipmentWizardRequest = {
      method,
      batch_volume_l: batch,
      kettle_volume_l: kettle,
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(efficiencyValue !== undefined ? { efficiency_pct: efficiencyValue } : {}),
    };
    createEquipmentWizard(workspaceId, body).then(
      (created) => {
        setBusy(false);
        onCreated(created);
      },
      (caught: unknown) => {
        setBusy(false);
        if (caught instanceof ApiError) {
          const serverErrors: Record<string, string> = {};
          for (const issue of caught.errors) {
            const key = lastSegment(issue.field);
            if (key) serverErrors[key] = strings.fieldInvalid;
          }
          if (Object.keys(serverErrors).length > 0) {
            setFieldErrors(serverErrors);
          } else {
            setFormError(caught.problem?.title ?? strings.error);
          }
          if (caught.status === 403 && onForbidden) {
            onForbidden();
          }
        } else {
          setFormError(strings.error);
        }
      },
    );
  }

  function describedBy(key: string, id: string): string | undefined {
    return fieldErrors[key] ? `${id}-error` : undefined;
  }

  function renderError(key: string, id: string) {
    const message = fieldErrors[key];
    if (!message) return null;
    return (
      <p id={`${id}-error`} className="equipment__field-error">
        {message}
      </p>
    );
  }

  return (
    <div className="equipment__wizard" role="group" aria-label={strings.wizardTitle}>
      <div className="equipment__field">
        <Label htmlFor={nameId}>{strings.name}</Label>
        <Input
          id={nameId}
          value={name}
          maxLength={200}
          aria-invalid={Boolean(fieldErrors.name)}
          aria-describedby={describedBy('name', nameId)}
          onChange={(e) => setName(e.target.value)}
        />
        {renderError('name', nameId)}
      </div>
      <div className="equipment__field">
        <Label htmlFor={methodId}>{strings.method}</Label>
        <SelectBox
          id={methodId}
          value={method}
          aria-invalid={Boolean(fieldErrors.method)}
          aria-describedby={describedBy('method', methodId)}
          onChange={(e) => setMethod(e.target.value as EquipmentWizardRequest['method'])}
        >
          <Option value="all_grain">{strings.allGrain}</Option>
          <Option value="biab">{strings.biab}</Option>
          <Option value="extract">{strings.extract}</Option>
        </SelectBox>
        {renderError('method', methodId)}
      </div>
      <div className="equipment__field">
        <Label htmlFor={batchId}>{strings.batchVolume}</Label>
        <Input
          id={batchId}
          type="number"
          min="0.0001"
          max="10000"
          step="any"
          value={batchVolume}
          aria-invalid={Boolean(fieldErrors.batch_volume_l)}
          aria-describedby={describedBy('batch_volume_l', batchId)}
          onChange={(e) => setBatchVolume(e.target.value)}
        />
        {renderError('batch_volume_l', batchId)}
      </div>
      <div className="equipment__field">
        <Label htmlFor={kettleId}>{strings.kettleVolume}</Label>
        <Input
          id={kettleId}
          type="number"
          min="0.0001"
          max="10000"
          step="any"
          value={kettleVolume}
          aria-invalid={Boolean(fieldErrors.kettle_volume_l)}
          aria-describedby={describedBy('kettle_volume_l', kettleId)}
          onChange={(e) => setKettleVolume(e.target.value)}
        />
        {renderError('kettle_volume_l', kettleId)}
      </div>
      <div className="equipment__field">
        <Label htmlFor={efficiencyId}>{strings.efficiency}</Label>
        <Input
          id={efficiencyId}
          type="number"
          min="0"
          max="100"
          step="any"
          value={efficiency}
          aria-invalid={Boolean(fieldErrors.efficiency_pct)}
          aria-describedby={describedBy('efficiency_pct', efficiencyId)}
          onChange={(e) => setEfficiency(e.target.value)}
        />
        {renderError('efficiency_pct', efficiencyId)}
      </div>
      {formError && <p role="alert">{formError}</p>}
      <div className="equipment__actions">
        <ModuleWriteButton moduleId={MODULE_ID} onClick={create}>
          {strings.create}
        </ModuleWriteButton>
        <Button variant="secondary" type="button" onClick={onCancel} isDisabled={busy}>
          {strings.cancel}
        </Button>
      </div>
    </div>
  );
}
