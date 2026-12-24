import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { newUuid } from '../../api/client';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout, SelectField, TextField } from '../../kit';
import { createPackagingRun, listBatches, listPackageTypes } from './api';
import type { Batch, PackageType, PackagingRun, PackagingRunBody } from './api';

export interface PackagingFormProps {
  workspaceId: string;
  /** Called after the server stored the run, with the names of the chosen records. */
  onCreated: (run: PackagingRun, names: { batch: string; packageType: string }) => void;
}

type Options =
  | { kind: 'loading' | 'error' | 'denied' }
  | { kind: 'ready'; batches: Batch[]; types: PackageType[] };

type Failure = 'denied' | 'not_found' | 'conflict' | 'refused' | 'unanswered';

/** The request that has no final answer yet, with its idempotency key. */
interface Attempt {
  payload: string;
  key: string;
}

/** True when the server can have stored the run: the same key must go out again. */
function unanswered(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.status >= 500 || error.status === 429 || error.status === 408) return true;
  return String(error.code) === 'idempotency_in_progress';
}

function failureOf(error: unknown): Failure {
  if (unanswered(error) || !(error instanceof ApiError)) return 'unanswered';
  if (error.status === 403) return 'denied';
  if (error.status === 404) return 'not_found';
  if (error.status === 409) return 'conflict';
  return 'refused';
}

/** A typed amount above zero. A decimal comma is accepted. */
function amount(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * E22: opens a packaging run (`packagingrun_create`). The fields are those of the iPad sheet:
 * batch, package type and planned volume. The server makes all totals.
 */
export function PackagingForm({ workspaceId, onCreated }: PackagingFormProps) {
  const translate = useTranslate();
  const [options, setOptions] = useState<Options>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [batchId, setBatchId] = useState('');
  const [typeId, setTypeId] = useState('');
  const [volume, setVolume] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const pending = useRef<Attempt | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listBatches(workspaceId, controller.signal),
      listPackageTypes(workspaceId, controller.signal),
    ]).then(
      ([batches, types]) => {
        if (!controller.signal.aborted) {
          setOptions({ kind: 'ready', batches, types: types.items });
        }
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setOptions({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  if (options.kind === 'loading') {
    return <p role="status">{translate('ui.cip.run_loading')}</p>;
  }
  if (options.kind === 'denied') {
    return <Callout tone="warning" title={translate('ui.cip.run_load_denied')} />;
  }
  if (options.kind !== 'ready') {
    return (
      <Callout tone="warning" title={translate('ui.cip.run_load_error')}>
        <Button
          variant="secondary"
          onPress={() => {
            setOptions({ kind: 'loading' });
            setAttempt((value) => value + 1);
          }}
        >
          {translate('ui.cip.retry')}
        </Button>
      </Callout>
    );
  }
  if (options.batches.length === 0) {
    return <Callout tone="info" title={translate('ui.cip.run_no_batches')} />;
  }
  if (options.types.length === 0) {
    return <Callout tone="info" title={translate('ui.cip.run_no_types')} />;
  }

  const batches = options.batches.map((b) => ({ value: b.id, label: `${b.code} · ${b.name}` }));
  const types = options.types.map((t) => ({ value: t.id, label: t.name }));
  const planned = amount(volume);
  const required = translate('ui.cip.run_required');
  const volumeInvalid = (showErrors && planned === null) || refused.includes('/planned_volume');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setSaved(false);
    setFailure(null);
    setRefused([]);
    if (batchId === '' || typeId === '' || planned === null) {
      setShowErrors(true);
      return;
    }
    const body: PackagingRunBody = {
      batch_id: batchId,
      package_type_id: typeId,
      planned_volume: planned,
    };
    const payload = JSON.stringify(body);
    if (pending.current?.payload !== payload) pending.current = { payload, key: newUuid() };
    setBusy(true);
    try {
      const run = await createPackagingRun(workspaceId, body, {
        idempotencyKey: pending.current.key,
      });
      pending.current = null;
      setShowErrors(false);
      setVolume('');
      setSaved(true);
      onCreated(run, {
        batch: batches.find((item) => item.value === body.batch_id)?.label ?? body.batch_id,
        packageType:
          types.find((item) => item.value === body.package_type_id)?.label ?? body.package_type_id,
      });
    } catch (error) {
      if (!unanswered(error)) pending.current = null;
      setFailure(failureOf(error));
      setRefused(error instanceof ApiError ? error.errors.map((issue) => issue.field) : []);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="e22-packaging-form" noValidate onSubmit={(event) => void submit(event)}>
      <h3 className="e22-panel-title">{translate('ui.cip.run_form_title')}</h3>
      <SelectField
        label={translate('ui.cip.run_batch')}
        options={batches}
        value={batchId || null}
        onChange={setBatchId}
        isInvalid={showErrors && batchId === ''}
        errorMessage={required}
      />
      <SelectField
        label={translate('ui.cip.run_package_type')}
        options={types}
        value={typeId || null}
        onChange={setTypeId}
        isInvalid={showErrors && typeId === ''}
        errorMessage={required}
      />
      <TextField
        label={translate('ui.cip.run_planned_volume')}
        inputMode="decimal"
        value={volume}
        onChange={(value) => {
          setVolume(value);
          setRefused([]);
        }}
        isInvalid={volumeInvalid}
        errorMessage={translate('ui.cip.run_volume_invalid')}
      />
      <Button type="submit" isDisabled={busy}>
        {translate('ui.cip.run_submit')}
      </Button>
      {failure && (
        <div role="alert">
          <Callout tone="warning" title={translate(`ui.cip.run_${failure}`)} />
        </div>
      )}
      {saved && (
        <div role="status">
          <Callout tone="success" title={translate('ui.cip.run_saved')} />
        </div>
      )}
    </form>
  );
}
