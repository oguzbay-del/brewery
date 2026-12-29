import { useId, useState } from 'react';
import { formatGravity, formatNumber } from '../i18n/numbers';
import type { FormEvent } from 'react';
import { extractFieldErrors } from './api';
import type { ToolBody, ToolResult } from './api';
import type { Messages } from './text';
import {
  DescList,
  Detail,
  Form,
  Heading,
  Input,
  Label,
  Option,
  SelectBox,
  Term,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export type ToolFieldOption = {
  value: string;
  label: string;
};

export type ToolField = {
  kind: 'number' | 'select' | 'checkbox';
  name: string;
  label: string;
  unit?: string;
  step?: string;
  min?: string;
  max?: string;
  /** An empty optional number is not sent. */
  optional?: boolean;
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
> &
  Partial<Pick<Messages, 'optional' | 'yes' | 'no' | 'warningsNone'>>;

export type ToolFormSubmit = (values: ToolBody) => Promise<ToolResult>;

export type ToolFormProps = {
  fields: ToolField[];
  text: ToolFormText;
  onSubmit: ToolFormSubmit;
  /** Answer fields to show, in this order. Without it all answer fields show. */
  resultKeys?: readonly string[];
  /** Label of an answer field. Without it the field name shows. */
  resultLabel?: (key: string) => string | undefined;
  /** Text of a warning code. Without it the code shows. */
  warningLabel?: (code: string) => string | undefined;
};

type Status = 'idle' | 'submitting' | 'error' | 'success';

/** Answer fields that describe the call, not the result. */
const META_KEYS = new Set(['engine_version', 'source']);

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

/** Rounds only for display; the server value is not changed or used again. */
function formatResultNumber(key: string, value: number): string {
  return /(?:^|_)sg$/.test(key)
    ? formatGravity(value)
    : formatNumber(value, { maximumFractionDigits: 4 });
}

function warningCode(item: unknown): string {
  if (typeof item === 'string') return item;
  if (item && typeof item === 'object' && 'code' in item) {
    return String((item as { code: unknown }).code);
  }
  return String(item);
}

export function ToolForm({
  fields,
  text,
  onSubmit,
  resultKeys,
  resultLabel,
  warningLabel,
}: ToolFormProps) {
  const formId = useId();
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(fields));
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [result, setResult] = useState<ToolResult | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  function updateValue(name: string, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
  }

  function formatValue(key: string, value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') return formatResultNumber(key, value);
    if (typeof value === 'boolean') return value ? (text.yes ?? 'true') : (text.no ?? 'false');
    if (Array.isArray(value)) {
      if (value.length === 0) return text.warningsNone ?? '';
      return value
        .map((item) => {
          const code = warningCode(item);
          return warningLabel?.(code) ?? code;
        })
        .join(' ');
    }
    if (typeof value === 'string') return value;
    return null;
  }

  function resultRows(output: ToolResult): Array<[string, string]> {
    const keys = resultKeys ?? Object.keys(output).filter((key) => !META_KEYS.has(key));
    const rows: Array<[string, string]> = [];
    for (const key of keys) {
      const shown = formatValue(key, output[key]);
      if (shown !== null) rows.push([key, shown]);
    }
    return rows;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: Record<string, string> = {};
    const payload: ToolBody = {};

    for (const field of fields) {
      if (field.kind === 'checkbox') {
        payload[field.name] = checked[field.name] === true;
        continue;
      }

      const raw = values[field.name] ?? '';

      if (field.kind === 'select') {
        payload[field.name] = raw;
        continue;
      }

      if (raw.trim() === '') {
        if (!field.optional) {
          nextErrors[field.name] = text.requiredField;
        }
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

  const rows = result ? resultRows(result) : [];

  return (
    <Form className="tool-form" noValidate onSubmit={handleSubmit}>
      <p className="tool-form__units">{text.unitsNote}</p>

      <div className="tool-form__fields">
        {fields.map((field) => {
          const inputId = `${formId}-${field.name}`;
          const errorId = `${inputId}-error`;
          const error = errors[field.name];
          const describedBy = error ? errorId : undefined;

          if (field.kind === 'checkbox') {
            return (
              <div className="tool-field tool-field--checkbox" key={field.name}>
                <Label className="tool-field__label tool-field__check">
                  <Input
                    id={inputId}
                    type="checkbox"
                    checked={checked[field.name] === true}
                    onChange={(event) =>
                      setChecked((current) => ({ ...current, [field.name]: event.target.checked }))
                    }
                    aria-describedby={describedBy}
                    aria-invalid={error ? true : undefined}
                  />
                  {field.label}
                </Label>
                {error ? (
                  <p className="tool-field__error" id={errorId}>
                    {error}
                  </p>
                ) : null}
              </div>
            );
          }

          return (
            <div className="tool-field" key={field.name}>
              <Label className="tool-field__label" htmlFor={inputId}>
                {field.label}
                {field.unit ? <span className="tool-field__unit"> ({field.unit})</span> : null}
                {field.optional && text.optional ? (
                  <span className="tool-field__unit"> · {text.optional}</span>
                ) : null}
              </Label>

              {field.kind === 'select' ? (
                <SelectBox
                  id={inputId}
                  className="tool-field__control"
                  value={values[field.name] ?? ''}
                  onChange={(event) => updateValue(field.name, event.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={error ? true : undefined}
                >
                  {(field.options ?? []).map((option) => (
                    <Option key={option.value} value={option.value}>
                      {option.label}
                    </Option>
                  ))}
                </SelectBox>
              ) : (
                <Input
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

      <Button
        variant="secondary"
        className="tool-form__submit"
        type="submit"
        isDisabled={status === 'submitting'}
      >
        {status === 'submitting' ? text.submitting : text.submit}
      </Button>

      {formError ? (
        <p className="tool-form__error" role="alert">
          {formError}
        </p>
      ) : null}

      <section className="tool-result" aria-live="polite">
        <Heading level={4} className="tool-result__title">
          {text.resultTitle}
        </Heading>
        {result ? (
          <DescList className="tool-result__list">
            {rows.map(([key, value]) => (
              <div className="tool-result__row" key={key}>
                <Term>{resultLabel?.(key) ?? formatResultKey(key)}</Term>
                <Detail>{value}</Detail>
              </div>
            ))}
          </DescList>
        ) : (
          <p className="tool-result__empty">{text.resultEmpty}</p>
        )}
      </section>
    </Form>
  );
}
