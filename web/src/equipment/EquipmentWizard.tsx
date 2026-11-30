import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { createEquipmentWizard, type Equipment, type EquipmentWizardRequest } from './api';
import type { EquipmentText } from './text';

interface Props {
  workspaceId: string;
  strings: EquipmentText;
  onCreated: (equipment: Equipment) => void;
  onCancel: () => void;
}

export default function EquipmentWizard({ workspaceId, strings, onCreated, onCancel }: Props) {
  const [method, setMethod] = useState<EquipmentWizardRequest['method']>('all_grain');
  const [name, setName] = useState('');
  const [batchVolume, setBatchVolume] = useState('20');
  const [kettleVolume, setKettleVolume] = useState('30');
  const [efficiency, setEfficiency] = useState('72');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const batch = Number(batchVolume);
    const kettle = Number(kettleVolume);
    const efficiencyValue = efficiency.trim() === '' ? undefined : Number(efficiency);
    if (!Number.isFinite(batch) || batch <= 0 || !Number.isFinite(kettle) || kettle <= 0) {
      setError(strings.invalidFields);
      return;
    }
    if (
      efficiencyValue !== undefined &&
      (!Number.isFinite(efficiencyValue) || efficiencyValue < 0 || efficiencyValue > 100)
    ) {
      setError(strings.invalidFields);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body: EquipmentWizardRequest = {
        method,
        batch_volume_l: batch,
        kettle_volume_l: kettle,
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(efficiencyValue !== undefined ? { efficiency_pct: efficiencyValue } : {}),
      };
      onCreated(await createEquipmentWizard(workspaceId, body));
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.problem?.title ? caught.problem.title : strings.error,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="equipment__wizard"
      onSubmit={submit}
      aria-label={strings.openWizard}
      noValidate
    >
      <label htmlFor="equipment-name">{strings.name}</label>
      <input
        id="equipment-name"
        value={name}
        maxLength={200}
        onChange={(e) => setName(e.target.value)}
      />
      <label htmlFor="equipment-method">{strings.method}</label>
      <select
        id="equipment-method"
        value={method}
        onChange={(e) => setMethod(e.target.value as EquipmentWizardRequest['method'])}
      >
        <option value="all_grain">{strings.allGrain}</option>
        <option value="biab">{strings.biab}</option>
        <option value="extract">{strings.extract}</option>
      </select>
      <label htmlFor="equipment-batch">{strings.batchVolume}</label>
      <input
        id="equipment-batch"
        type="number"
        min="0.0001"
        max="10000"
        step="any"
        value={batchVolume}
        onChange={(e) => setBatchVolume(e.target.value)}
      />
      <label htmlFor="equipment-kettle">{strings.kettleVolume}</label>
      <input
        id="equipment-kettle"
        type="number"
        min="0.0001"
        max="10000"
        step="any"
        value={kettleVolume}
        onChange={(e) => setKettleVolume(e.target.value)}
      />
      <label htmlFor="equipment-efficiency">{strings.efficiency}</label>
      <input
        id="equipment-efficiency"
        type="number"
        min="0"
        max="100"
        step="any"
        value={efficiency}
        onChange={(e) => setEfficiency(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <div className="equipment__actions">
        <button type="submit" disabled={busy}>
          {strings.create}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          {strings.cancel}
        </button>
      </div>
    </form>
  );
}
