import { useState } from 'react';
import { Button, NumberField, SelectField, TextField } from '../../kit';
import type { QualityResultBody } from './api';
import { Form } from '../../kit/Elements/Elements';

export interface LabResultFormText {
  title: string;
  parameter: string;
  value: string;
  method: string;
  methods: Record<string, string>;
  date: string;
  note: string;
  save: string;
  valueRequired: string;
}

export interface LabResultFormProps {
  text: LabResultFormText;
  parameters: Record<string, string>;
  isSaving?: boolean;
  onSave: (parameter: string, body: QualityResultBody) => Promise<boolean>;
}

/** The server accepts one unit for each parameter and does not convert. */
export const PARAMETER_UNITS: Record<string, string> = {
  og: 'sg',
  fg: 'sg',
  abv: '%',
  ibu: 'IBU',
  color: 'SRM',
  ph: 'pH',
};

function localDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Today keeps the time of the entry. Another day takes noon of that day. */
function measuredAt(day: string): string {
  const now = new Date();
  return day === localDay(now) ? now.toISOString() : new Date(`${day}T12:00:00`).toISOString();
}

export function LabResultForm({ text, parameters, isSaving, onSave }: LabResultFormProps) {
  const [parameter, setParameter] = useState('og');
  const [value, setValue] = useState(Number.NaN);
  const [method, setMethod] = useState('in_house');
  const [day, setDay] = useState(() => localDay(new Date()));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();

  const submit = async () => {
    if (!Number.isFinite(value) || !day) {
      setError(text.valueRequired);
      return;
    }
    setError(undefined);
    const saved = await onSave(parameter, {
      value,
      unit: PARAMETER_UNITS[parameter] ?? '',
      method,
      measured_at: measuredAt(day),
      note: note.trim() || null,
    });
    if (saved) {
      setValue(Number.NaN);
      setNote('');
    }
  };

  return (
    <Form
      className="e21-lab-form"
      aria-label={text.title}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <SelectField
        label={text.parameter}
        options={Object.keys(PARAMETER_UNITS).map((key) => ({
          value: key,
          label: parameters[key] ?? key,
        }))}
        value={parameter}
        onChange={setParameter}
      />
      <NumberField
        label={text.value}
        value={value}
        onChange={setValue}
        formatOptions={{ maximumFractionDigits: 4 }}
        errorMessage={error}
        isInvalid={Boolean(error)}
      />
      <SelectField
        label={text.method}
        options={Object.entries(text.methods).map(([key, label]) => ({ value: key, label }))}
        value={method}
        onChange={setMethod}
      />
      <TextField label={text.date} type="date" value={day} onChange={setDay} />
      <TextField label={text.note} value={note} onChange={setNote} maxLength={4000} />
      <div>
        <Button type="submit" isDisabled={isSaving}>
          {text.save}
        </Button>
      </div>
    </Form>
  );
}
