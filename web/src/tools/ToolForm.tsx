import { useId, useState } from 'react';
import { formatGravity, formatNumber } from '../i18n/numbers';
import type { FormEvent } from 'react';
import { extractFieldErrors } from './api';
import type { ToolBody, ToolResult, ToolValue } from './api';
import type { Messages } from './text';
import {
  DescList,
  Detail,
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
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
  kind: 'number' | 'decimal' | 'select' | 'checkbox' | 'rows';
  /** Request field name; a dot makes a nested object. */
  name: string;
  label: string;
  unit?: string;
  step?: string;
  min?: string;
  max?: string;
  /** An empty optional number is not sent. */
  optional?: boolean;
  options?: ToolFieldOption[];
  /** Fields of one row of a `rows` field. */
  columns?: ToolField[];
  /** A `rows` field that sends a list of numbers, not of objects. */
  scalar?: boolean;
  initialRows?: number;
  /** Name of one row, for example "Step". */
  rowLabel?: string;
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
  Partial<Pick<Messages, 'optional' | 'yes' | 'no' | 'warningsNone' | 'addRow' | 'removeRow'>>;

export type ToolFormSubmit = (values: ToolBody) => Promise<ToolResult>;

export type ToolFormProps = {
  fields: ToolField[];
  text: ToolFormText;
  onSubmit: ToolFormSubmit;
  /** Answer fields to show, in this order. Without it all answer fields show. */
  resultKeys?: readonly string[];
  /** Label of an answer field. Without it the field name shows. */
  resultLabel?: (key: string) => string | undefined;
  /** Text of an enum value of an answer field. Without it the value shows. */
  valueLabel?: (key: string, value: string) => string | undefined;
  /** Text of a warning code. Without it the code shows. */
  warningLabel?: (code: string) => string | undefined;
};

type Status = 'idle' | 'submitting' | 'error' | 'success';

/** Answer fields that describe the call, not the result. */
const META_KEYS = new Set(['engine_version', 'source']);

/** Longest list that the server accepts in every tool body. */
const MAX_ROWS = 50;

/** Answer numbers that need more than four decimals. */
const PRECISE_KEYS = new Set(['coefficients', 'slope', 'offset_sg', 'max_residual_sg']);

type Row = { id: number; values: Record<string, string> };

function initialValues(fields: ToolField[]): Record<string, string> {
  return Object.fromEntries(
    fields
      .filter((field) => field.kind !== 'rows')
      .map((field) => [
        field.name,
        field.kind === 'select' ? (field.options?.[0]?.value ?? '') : '',
      ]),
  );
}

function newRow(field: ToolField, id: number): Row {
  return { id, values: initialValues(field.columns ?? []) };
}

function initialRows(fields: ToolField[]): Record<string, Row[]> {
  return Object.fromEntries(
    fields
      .filter((field) => field.kind === 'rows')
      .map((field) => [
        field.name,
        Array.from({ length: field.initialRows ?? 1 }, (_, id) => newRow(field, id)),
      ]),
  );
}

/** Sets a value at a dotted path (`lab.moisture_pct`). */
function setPath(body: ToolBody, path: string, value: ToolValue) {
  const parts = path.split('.');
  const last = parts.pop() ?? path;
  let target = body;
  for (const part of parts) {
    const child = (target[part] ?? {}) as ToolBody;
    target[part] = child;
    target = child;
  }
  target[last] = value;
}

/** The key of a row input, the same as the field pointer of the server. */
function rowKey(field: ToolField, index: number, column: ToolField): string {
  return field.scalar ? `${field.name}.${index}` : `${field.name}.${index}.${column.name}`;
}

function formatResultKey(key: string): string {
  return key.replace(/_/g, ' ');
}

/** Rounds only for display; the server value is not changed or used again. */
function formatResultNumber(key: string, value: number): string {
  if (PRECISE_KEYS.has(key)) return formatNumber(value, { maximumSignificantDigits: 6 });
  return /(?:^|_)sg$/.test(key)
    ? formatGravity(value)
    : formatNumber(value, { maximumFractionDigits: 4 });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
  valueLabel,
  warningLabel,
}: ToolFormProps) {
  const formId = useId();
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(fields));
  const [rows, setRows] = useState<Record<string, Row[]>>(() => initialRows(fields));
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
      if (key === 'warnings') {
        if (value.length === 0) return text.warningsNone ?? '';
        return value
          .map((item) => {
            const code = warningCode(item);
            return warningLabel?.(code) ?? code;
          })
          .join(' ');
      }
      return value
        .map((item) => formatValue(key, item))
        .filter((item) => item !== null)
        .join('; ');
    }
    if (typeof value === 'string') return valueLabel?.(key, value) ?? value;
    return null;
  }

  function labelOf(key: string): string {
    return resultLabel?.(key) ?? formatResultKey(key);
  }

  /** One row for a value; an object or a list of objects gives one row for each member. */
  function addRows(
    out: Array<[string, string, string]>,
    path: string,
    label: string,
    key: string,
    value: unknown,
  ) {
    if (Array.isArray(value) && key !== 'warnings' && value.some(isRecord)) {
      value.forEach((item, index) =>
        addRows(out, `${path}.${index}`, `${label} ${index + 1}`, key, item),
      );
    } else if (isRecord(value)) {
      for (const [name, child] of Object.entries(value)) {
        addRows(out, `${path}.${name}`, `${label} · ${labelOf(name)}`, name, child);
      }
    } else {
      const shown = formatValue(key, value);
      if (shown !== null) out.push([path, label, shown]);
    }
  }

  function resultRows(output: ToolResult): Array<[string, string, string]> {
    const keys = resultKeys ?? Object.keys(output).filter((key) => !META_KEYS.has(key));
    const out: Array<[string, string, string]> = [];
    for (const key of keys) addRows(out, key, labelOf(key), key, output[key]);
    return out;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: Record<string, string> = {};
    const payload: ToolBody = {};
    const keys = new Set<string>();

    /** The value to send for one input; `undefined` sends nothing. */
    function read(field: ToolField, key: string, raw: string): ToolValue | undefined {
      keys.add(key);
      if (field.kind === 'select') return raw;
      if (raw.trim() === '') {
        if (!field.optional) nextErrors[key] = text.requiredField;
        return undefined;
      }
      const numeric = Number(raw);
      if (!Number.isFinite(numeric)) {
        nextErrors[key] = text.invalidNumber;
        return undefined;
      }
      return field.kind === 'decimal' ? raw.trim() : numeric;
    }

    for (const field of fields) {
      if (field.kind === 'checkbox') {
        keys.add(field.name);
        setPath(payload, field.name, checked[field.name] === true);
      } else if (field.kind === 'rows') {
        const list: ToolValue[] = [];
        (rows[field.name] ?? []).forEach((row, index) => {
          const item: ToolBody = {};
          for (const column of field.columns ?? []) {
            const value = read(column, rowKey(field, index, column), row.values[column.name] ?? '');
            if (value === undefined) continue;
            if (field.scalar) list.push(value);
            else setPath(item, column.name, value);
          }
          if (!field.scalar) list.push(item);
        });
        setPath(payload, field.name, list);
      } else {
        const value = read(field, field.name, values[field.name] ?? '');
        if (value !== undefined) setPath(payload, field.name, value);
      }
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
        // A problem of a whole list or object has no input to show it.
        if (Object.keys(fieldErrors).some((key) => !keys.has(key))) setFormError(text.fieldInvalid);
      } else {
        setFormError(error instanceof Error && error.message ? error.message : text.errorTitle);
      }
      setStatus('error');
    }
  }

  const answer = result ? resultRows(result) : [];

  function updateRow(name: string, id: number, column: string, value: string) {
    setRows((current) => ({
      ...current,
      [name]: (current[name] ?? []).map((row) =>
        row.id === id ? { ...row, values: { ...row.values, [column]: value } } : row,
      ),
    }));
  }

  function changeRows(field: ToolField, change: (list: Row[]) => Row[]) {
    // The keys of the row errors have the row position, so they are no longer valid.
    setErrors({});
    setRows((current) => ({ ...current, [field.name]: change(current[field.name] ?? []) }));
  }

  /** One input with its label and its error. */
  function control(
    field: ToolField,
    key: string,
    value: string,
    onChange: (value: string) => void,
  ) {
    const inputId = `${formId}-${key}`;
    const errorId = `${inputId}-error`;
    const error = errors[key];
    const describedBy = error ? errorId : undefined;

    return (
      <div className="tool-field" key={key}>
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
            value={value}
            onChange={(event) => onChange(event.target.value)}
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
            value={value}
            onChange={(event) => onChange(event.target.value)}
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
  }

  function rowList(field: ToolField) {
    const list = rows[field.name] ?? [];
    const rowLabel = field.rowLabel ?? field.label;
    return (
      <div className="tool-rows" key={field.name}>
        {list.map((row, index) => (
          <FieldSet className="tool-rows__row" key={row.id}>
            <Legend className="tool-field__label">
              {rowLabel} {index + 1}
            </Legend>
            {(field.columns ?? []).map((column) =>
              control(
                column,
                rowKey(field, index, column),
                row.values[column.name] ?? '',
                (value) => updateRow(field.name, row.id, column.name, value),
              ),
            )}
            {list.length > 1 ? (
              <Button
                variant="plain"
                className="tool-rows__button"
                aria-label={`${text.removeRow ?? ''}: ${rowLabel} ${index + 1}`}
                onPress={() => changeRows(field, (all) => all.filter((item) => item.id !== row.id))}
              >
                {text.removeRow}
              </Button>
            ) : null}
          </FieldSet>
        ))}
        {list.length < MAX_ROWS ? (
          <Button
            variant="plain"
            className="tool-rows__button"
            aria-label={`${text.addRow ?? ''}: ${rowLabel}`}
            onPress={() =>
              changeRows(field, (all) => [
                ...all,
                newRow(field, Math.max(-1, ...all.map((item) => item.id)) + 1),
              ])
            }
          >
            {text.addRow}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <Form className="tool-form" noValidate onSubmit={handleSubmit}>
      <p className="tool-form__units">{text.unitsNote}</p>

      <div className="tool-form__fields">
        {fields.map((field) => {
          if (field.kind === 'rows') return rowList(field);
          if (field.kind === 'checkbox') {
            const inputId = `${formId}-${field.name}`;
            const errorId = `${inputId}-error`;
            const error = errors[field.name];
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
                    aria-describedby={error ? errorId : undefined}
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

          return control(field, field.name, values[field.name] ?? '', (value) =>
            updateValue(field.name, value),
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
            {answer.map(([key, label, value]) => (
              <div className="tool-result__row" key={key}>
                <Term>{label}</Term>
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
