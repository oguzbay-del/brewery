import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button } from '../../kit/Button/Button';
import { Form, Input, Label, Option, SelectBox, TextArea } from '../../kit/Elements/Elements';
import { useModuleAccess } from '../../modules/ModulesProvider';
import './record.css';

export interface RecordField {
  /** The field name in the merge patch. */
  name: string;
  label: string;
  type: 'text' | 'notes' | 'number' | 'select' | 'checkbox';
  /** An emptied field is sent as `null`. Other empty fields are not valid. */
  nullable?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
  options?: { value: string; label: string }[];
}

type Values = { version: number } & Record<string, unknown>;
type Patch = Record<string, unknown>;

export interface RecordEditProps {
  /** The module of the record. A module that the user cannot write hides the action. */
  moduleId: string;
  name: string;
  fields: RecordField[];
  record: Values;
  save: (patch: Patch, version: number) => Promise<unknown>;
  onSaved: () => void;
  /** The server has a newer version. The host reads the record again. */
  onStale: () => void;
}

function inputValue(field: RecordField, form: FormData): unknown {
  if (field.type === 'checkbox') return form.has(field.name);
  const text = String(form.get(field.name) ?? '').trim();
  if (text === '') return null;
  return field.type === 'number' ? Number(text) : text;
}

/** Only the changed fields. */
function changes(fields: RecordField[], before: Values, form: FormData): Patch {
  const patch: Patch = {};
  for (const field of fields) {
    const value = inputValue(field, form);
    const old = before[field.name] ?? (field.type === 'checkbox' ? false : null);
    if (value !== (old === '' ? null : old)) patch[field.name] = value;
  }
  return patch;
}

/** The edit form of a record with `If-Match`: a merge patch with only the changed fields. */
export function RecordEdit({
  moduleId,
  name,
  fields,
  record,
  save,
  onSaved,
  onStale,
}: RecordEditProps) {
  const t = useTranslate();
  const access = useModuleAccess(moduleId);
  // The record at the time the form opened: a reload does not change what the user compares with.
  const [editing, setEditing] = useState<Values | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<
    'denied' | 'stale' | 'invalid' | 'taken' | 'failed' | null
  >(null);
  const [refused, setRefused] = useState<string[]>([]);

  if (access !== 'on' && access !== 'unknown') return null;

  function submit(event: FormEvent<HTMLFormElement>, before: Values): void {
    event.preventDefault();
    if (busy) return;
    const patch = changes(fields, before, new FormData(event.currentTarget));
    setFailure(null);
    const empty = fields.filter((field) => patch[field.name] === null && !field.nullable);
    setRefused(empty.map((field) => field.name));
    if (empty.length > 0) {
      setFailure('invalid');
      return;
    }
    if (Object.keys(patch).length === 0) {
      setEditing(null);
      return;
    }
    setBusy(true);
    save(patch, before.version)
      .then(
        () => {
          setEditing(null);
          onSaved();
        },
        (error: unknown) => {
          if (!(error instanceof ApiError)) {
            setFailure('failed');
            return;
          }
          if (error.status === 412) {
            setEditing(null);
            setFailure('stale');
            onStale();
            return;
          }
          setRefused(error.errors.map((issue) => issue.field.split('/')[1] ?? ''));
          if (error.status === 403) setFailure('denied');
          else if (error.errors.some((issue) => issue.code === 'taken')) setFailure('taken');
          else setFailure(error.status === 422 ? 'invalid' : 'failed');
        },
      )
      .finally(() => setBusy(false));
  }

  function control(field: RecordField, before: Values) {
    const value = before[field.name];
    const common = { name: field.name, 'aria-invalid': refused.includes(field.name) || undefined };
    const text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    switch (field.type) {
      case 'checkbox':
        return <Input {...common} type="checkbox" defaultChecked={value === true} />;
      case 'notes':
        return <TextArea {...common} defaultValue={text} />;
      case 'select':
        return (
          <SelectBox {...common} defaultValue={text}>
            {field.options?.map((option) => (
              <Option key={option.value} value={option.value}>
                {option.label}
              </Option>
            ))}
          </SelectBox>
        );
      case 'number':
        return (
          <Input
            {...common}
            type="number"
            step="any"
            min={field.min}
            max={field.max}
            defaultValue={text}
          />
        );
      case 'text':
        return <Input {...common} maxLength={field.maxLength} defaultValue={text} />;
    }
  }

  return (
    <div className="record-action">
      {editing === null ? (
        <Button
          variant="secondary"
          aria-label={t('ui.record.edit_label', { name })}
          onPress={() => {
            setFailure(null);
            setRefused([]);
            setEditing(record);
          }}
        >
          {t('ui.record.edit')}
        </Button>
      ) : (
        <Form
          className="record-action__form"
          aria-label={t('ui.record.edit_label', { name })}
          onSubmit={(event) => submit(event, editing)}
        >
          {fields.map((field) => (
            <Label key={field.name} className="record-action__field">
              {field.label}
              {control(field, editing)}
            </Label>
          ))}
          <div className="record-action__buttons">
            <Button type="submit" variant="primary" isDisabled={busy}>
              {t('ui.record.save')}
            </Button>
            <Button variant="secondary" isDisabled={busy} onPress={() => setEditing(null)}>
              {t('ui.record.cancel')}
            </Button>
          </div>
        </Form>
      )}
      {failure && (
        <p role="alert" className="record-action__error">
          {t(`ui.record.edit_${failure}`)}
        </p>
      )}
    </div>
  );
}
