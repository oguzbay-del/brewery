import { useState } from 'react';
import { Button, NumberField, SelectField, TextField } from '../../kit';
import { Form } from '../../kit/Elements/Elements';
import type { NewQualitySpec, QualitySpec, QualitySpecPatch } from './api';
import { PARAMETER_UNITS } from './LabResultForm';

export interface SpecFormText {
  addTitle: string;
  /** `{parameter}` is the name of the parameter. */
  editTitle: string;
  parameter: string;
  min: string;
  max: string;
  note: string;
  add: string;
  save: string;
  cancel: string;
  limitRequired: string;
  orderInvalid: string;
}

export interface SpecFormProps {
  text: SpecFormText;
  parameters: Record<string, string>;
  /** The target ranges of the recipe. A new range is for a parameter without one. */
  specs: QualitySpec[];
  /** The range to change. `null`: the form adds a range. */
  editing: QualitySpec | null;
  isSaving?: boolean;
  onAdd: (body: NewQualitySpec) => Promise<boolean>;
  onChange: (spec: QualitySpec, patch: QualitySpecPatch) => Promise<boolean>;
  onCancel: () => void;
}

const limit = (value: number) => (Number.isFinite(value) ? value : null);

/** Give the form a new `key` when `editing` changes: the fields start with its values. */
export function SpecForm({
  text,
  parameters,
  specs,
  editing,
  isSaving,
  onAdd,
  onChange,
  onCancel,
}: SpecFormProps) {
  const [chosen, setChosen] = useState<string>();
  const [min, setMin] = useState(editing?.min ?? Number.NaN);
  const [max, setMax] = useState(editing?.max ?? Number.NaN);
  const [note, setNote] = useState(editing?.notes ?? '');
  const [error, setError] = useState<string>();

  const free = Object.keys(PARAMETER_UNITS).filter(
    (key) => !specs.some((spec) => spec.parameter === key),
  );
  const parameter =
    editing?.parameter ?? (chosen !== undefined && free.includes(chosen) ? chosen : free[0]);
  if (parameter === undefined) return null;

  const unit = PARAMETER_UNITS[parameter] === 'sg' ? 'SG' : PARAMETER_UNITS[parameter];
  const name = parameters[parameter] ?? parameter;
  const title = editing ? text.editTitle.replace('{parameter}', name) : text.addTitle;

  const submit = async () => {
    const low = limit(min);
    const high = limit(max);
    if (low === null && high === null) {
      setError(text.limitRequired);
      return;
    }
    if (low !== null && high !== null && low > high) {
      setError(text.orderInvalid);
      return;
    }
    setError(undefined);
    const values = { min: low, max: high, notes: note.trim() || null };
    const saved = editing ? await onChange(editing, values) : await onAdd({ parameter, ...values });
    if (saved && !editing) {
      setMin(Number.NaN);
      setMax(Number.NaN);
      setNote('');
    }
  };

  return (
    <Form
      className="e21-lab-form"
      aria-label={title}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <SelectField
        label={text.parameter}
        options={(editing ? [parameter] : free).map((key) => ({
          value: key,
          label: parameters[key] ?? key,
        }))}
        value={parameter}
        onChange={setChosen}
        isDisabled={editing !== null}
      />
      <NumberField
        label={text.min}
        unit={unit}
        value={min}
        onChange={setMin}
        formatOptions={{ maximumFractionDigits: 4 }}
        errorMessage={error}
        isInvalid={Boolean(error)}
      />
      <NumberField
        label={text.max}
        unit={unit}
        value={max}
        onChange={setMax}
        formatOptions={{ maximumFractionDigits: 4 }}
      />
      <TextField label={text.note} value={note} onChange={setNote} maxLength={2000} />
      <div className="e21-actions">
        <Button type="submit" isDisabled={isSaving}>
          {editing ? text.save : text.add}
        </Button>
        {editing && (
          <Button variant="secondary" onPress={onCancel}>
            {text.cancel}
          </Button>
        )}
      </div>
    </Form>
  );
}
