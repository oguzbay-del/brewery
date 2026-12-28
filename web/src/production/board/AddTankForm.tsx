import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { newUuid } from '../../api/client';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout, SelectField, TextField } from '../../kit';
import { createVessel, type VesselCreate, type VesselKind } from './api';
import { Form, Heading } from '../../kit/Elements/Elements';

const KINDS: readonly VesselKind[] = [
  'fermenter',
  'brite',
  'kettle',
  'mash_tun',
  'hlt',
  'yeast_brink',
  'keg_store',
  'other',
];

export interface AddTankFormProps {
  workspaceId: string;
  /** Called after the server stored the tank. */
  onCreated: () => void;
}

interface Fields {
  code: string;
  name: string;
  kind: VesselKind;
  capacity: string;
  pressure: string;
}

const EMPTY: Fields = { code: '', name: '', kind: 'fermenter', capacity: '', pressure: '' };

type Failure = 'denied' | 'duplicate' | 'refused' | 'unanswered';

/** True when the server can have stored the tank: the same key must go out again. */
function unanswered(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.status >= 500 || error.status === 429 || error.status === 408) return true;
  return String(error.code) === 'idempotency_in_progress';
}

function failureOf(error: unknown): Failure {
  if (unanswered(error) || !(error instanceof ApiError)) return 'unanswered';
  if (error.status === 403) return 'denied';
  if (error.status === 409) return 'duplicate';
  return 'refused';
}

/** A typed number above zero. A decimal comma is accepted. */
function positive(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
}

function invalidFields(fields: Fields): string[] {
  const code = fields.code.trim();
  const invalid: string[] = [];
  if (code.length < 1 || code.length > 50) invalid.push('/code');
  if (fields.name.trim().length > 200) invalid.push('/name');
  if (positive(fields.capacity) === null) invalid.push('/capacity_l');
  if (fields.pressure.trim() !== '' && positive(fields.pressure) === null) {
    invalid.push('/max_pressure_bar');
  }
  return invalid;
}

function bodyOf(fields: Fields): VesselCreate {
  const body: VesselCreate = {
    code: fields.code.trim(),
    kind: fields.kind,
    capacity_l: positive(fields.capacity)!,
  };
  if (fields.name.trim() !== '') body.name = fields.name.trim();
  const pressure = positive(fields.pressure);
  if (pressure !== null) body.max_pressure_bar = pressure;
  return body;
}

/** E08: a small form that adds one tank (`vessels_create`) where the tanks are listed. */
export function AddTankForm({ workspaceId, onCreated }: AddTankFormProps) {
  const translate = useTranslate();
  const t = (key: string) => translate(`ui.production_board.tank_${key}`);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [invalid, setInvalid] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [savedCode, setSavedCode] = useState<string | null>(null);
  // The request that has no final answer yet, with its idempotency key.
  const pending = useRef<{ payload: string; key: string } | null>(null);

  function change<K extends keyof Fields>(name: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [name]: value }));
    setInvalid([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFailure(null);
    const problems = invalidFields(fields);
    setInvalid(problems);
    if (problems.length > 0) return;
    const body = bodyOf(fields);
    const payload = JSON.stringify(body);
    if (pending.current?.payload !== payload) pending.current = { payload, key: newUuid() };
    setBusy(true);
    try {
      await createVessel(workspaceId, body, pending.current.key);
      pending.current = null;
      setFields(EMPTY);
      setOpen(false);
      setSavedCode(body.code);
      onCreated();
    } catch (error) {
      if (!unanswered(error)) pending.current = null;
      const next = failureOf(error);
      setFailure(next);
      if (next === 'duplicate') setInvalid(['/code']);
      else if (error instanceof ApiError) setInvalid(error.errors.map((issue) => issue.field));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="production-board__tank">
        {savedCode !== null && (
          <div role="status">
            <Callout
              tone="success"
              title={translate('ui.production_board.tank_saved', { code: savedCode })}
            />
          </div>
        )}
        <Button
          variant="secondary"
          onPress={() => {
            setSavedCode(null);
            setOpen(true);
          }}
        >
          {t('add')}
        </Button>
      </div>
    );
  }

  return (
    <Form
      className="production-board__tank"
      noValidate
      aria-label={t('title')}
      onSubmit={(event) => void submit(event)}
    >
      <Heading level={3}>{t('title')}</Heading>
      <TextField
        label={t('code')}
        value={fields.code}
        onChange={(value) => change('code', value)}
        isInvalid={invalid.includes('/code')}
        errorMessage={failure === 'duplicate' ? t('duplicate') : t('code_invalid')}
      />
      <TextField
        label={t('name')}
        value={fields.name}
        onChange={(value) => change('name', value)}
        isInvalid={invalid.includes('/name')}
        errorMessage={t('name_invalid')}
      />
      <SelectField
        label={t('kind')}
        options={KINDS.map((kind) => ({ value: kind, label: t(`kind_${kind}`) }))}
        value={fields.kind}
        onChange={(value) => change('kind', value as VesselKind)}
        isInvalid={invalid.includes('/kind')}
      />
      <TextField
        label={t('capacity')}
        inputMode="decimal"
        value={fields.capacity}
        onChange={(value) => change('capacity', value)}
        isInvalid={invalid.includes('/capacity_l')}
        errorMessage={t('number_invalid')}
      />
      <TextField
        label={t('pressure')}
        inputMode="decimal"
        value={fields.pressure}
        onChange={(value) => change('pressure', value)}
        isInvalid={invalid.includes('/max_pressure_bar')}
        errorMessage={t('number_invalid')}
      />
      {failure && failure !== 'duplicate' && (
        <div role="alert">
          <Callout tone="warning" title={t(failure)} />
        </div>
      )}
      <div className="production-board__tank-actions">
        <Button type="submit" isDisabled={busy}>
          {t('submit')}
        </Button>
        <Button
          variant="secondary"
          isDisabled={busy}
          onPress={() => {
            setOpen(false);
            setFailure(null);
            setInvalid([]);
          }}
        >
          {t('cancel')}
        </Button>
      </div>
    </Form>
  );
}
