import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { extractFieldErrors } from './api';
import type { ToolResult } from './api';
import type { Messages } from './text';

export type ToolFieldOption = {
  value: string;
  label: string;
};

export type ToolField = {
  kind: 'number' | 'select';
  name: string;
  label: string;
  unit?: string;
  step?: string;
  min?: string;
  max?: string;
  options?: ToolFieldOption[];
};

export type ToolFormText = Pick<
  Messages,
  | 'submit'
  | 'submitting'
  | 'resultTitle'
  | 'resultEmpty'
  | 'errorTitle'
  | 'requiredField'
  | 'invalidNumber'
  | 'fieldInvalid'
  | 'unitsNote'
>;

export type ToolFormSubmit = (values: Record<string, number | string>) => Promise<ToolResult>;

export type ToolFormProps = {
  fields: ToolField[];
  text: ToolFormText;
  onSubmit: ToolFormSubmit;
};

type Status = 'idle' | 'submitting' | 'error' | 'success';

function initialValues(fields: ToolField[]): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [
      field.name,
      field.kind === 'select' ? (field.options?.[0]?.value ?? '') : '',
    ]),
  );
}

function formatResultKey(key: string): string {
  return key.replace(/_/g, ' ');
}

function formatResultValue(value: number | string): string {
  return typeof value === 'number' ? String(value) : value;
}

export function ToolForm({ fields, text, onSubmit }: ToolFormProps) {
  const formId = useId();
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(fields));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  function updateValue(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: Record<string, string> = {};
    const payload: Record<string, number | string> = {};

    for (const field of fields) {
      const raw = values[field.name] ?? '';

      if (field.kind === 'select') {
        payload[field.name] = raw;
        continue;
      }

      if (raw.trim() === '') {
        nextErrors[field.name] = text.requiredField;
        continue;
      }

      const numeric = Number(raw);
      if (!Number.isFinite(numeric)) {
        nextErrors[field.name] = text.invalidNumber;
        continue;
      }

      payload[field.name] = numeric;
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setStatus('idle');
      return;
    }

    setErrors({});
    setFormError(null);
    setResult(null);
    setStatus('submitting');

    try {
      const output = await onSubmit(payload);
      setResult(output);
      setStatus('success');
    } catch (error) {
      const fieldErrors = extractFieldErrors(error, text.fieldInvalid);
      if (Object.keys(fieldErrors).length > 0) {
        setErrors(fieldErrors);
      } else {
        setFormError(error instanceof Error && error.message ? error.message : text.errorTitle);
      }
      setStatus('error');
    }
  }

  return (
    <form className="tool-form" noValidate onSubmit={handleSubmit}>
      <p className="tool-form__units">{text.unitsNote}</p>

      <div className="tool-form__fields">
        {fields.map((field) => {
          const inputId = `${formId}-${field.name}`;
          const errorId = `${inputId}-error`;
          const error = errors[field.name];
          const describedBy = error ? errorId : undefined;

          return (
            <div className="tool-field" key={field.name}>
              <label className="tool-field__label" htmlFor={inputId}>
                {field.label}
                {field.unit ? <span className="tool-field__unit"> ({field.unit})</span> : null}
              </label>

              {field.kind === 'select' ? (
                <select
                  id={inputId}
                  className="tool-field__control"
                  value={values[field.name] ?? ''}
                  onChange={(event) => updateValue(field.name, event.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={error ? true : undefined}
                >
                  {(field.options ?? []).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={inputId}
                  className="tool-field__control"
                  type="number"
                  inputMode="decimal"
                  step={field.step}
                  min={field.min}
                  max={field.max}
                  value={values[field.name] ?? ''}
                  onChange={(event) => updateValue(field.name, event.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={error ? true : undefined}
                />
              )}

              {error ? (
                <p className="tool-field__error" id={errorId}>
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <button className="tool-form__submit" type="submit" disabled={status === 'submitting'}>
        {status === 'submitting' ? text.submitting : text.submit}
      </button>

      {formError ? (
        <p className="tool-form__error" role="alert">
          {formError}
        </p>
      ) : null}

      <section className="tool-result" aria-live="polite">
        <h4 className="tool-result__title">{text.resultTitle}</h4>
        {result ? (
          <dl className="tool-result__list">
            {Object.entries(result).map(([key, value]) => (
              <div className="tool-result__row" key={key}>
                <dt>{formatResultKey(key)}</dt>
                <dd>{formatResultValue(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="tool-result__empty">{text.resultEmpty}</p>
        )}
      </section>
    </form>
  );
}
