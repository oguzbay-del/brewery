/**
 * Start batch (E46). The form sends `batch_create`
 * (`POST /v1/workspaces/{workspace_id}/batches`) and adds nothing to the request
 * body: the server calculates the batch quantities.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { createBatch, listVersions, type Batch, type NewBatch, type RecipeVersion } from './api';
import './start.css';

export interface StartBatchLabels {
  title: string;
  version: string;
  versionNumber: (number: number) => string;
  name: string;
  plannedDate: string;
  targetVolume: string;
  invalidVolume: string;
  create: string;
  retry: string;
  loading: string;
  empty: string;
  loadError: string;
  denied: string;
  readOnly: string;
  conflict: string;
  workCommitted: string;
  error: string;
  submitting: string;
  created: string;
}

export interface StartBatchFormProps {
  workspaceId: string;
  recipeId: string;
  canWrite: boolean;
  labels: StartBatchLabels;
  onCreated: (batch: Batch) => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' | 'denied' | 'readOnly' }
  | { kind: 'ready'; versions: RecipeVersion[] };
type SubmitState =
  | 'idle'
  | 'submitting'
  | 'error'
  | 'validation'
  | 'conflict'
  | 'versionRejected'
  | 'workCommitted'
  | 'denied'
  | 'readOnly'
  | 'created';
type Intent = { body: NewBatch; key: string };

export default function StartBatchForm(props: StartBatchFormProps) {
  return (
    <StartBatchFormInstance key={JSON.stringify([props.workspaceId, props.recipeId])} {...props} />
  );
}

function StartBatchFormInstance({
  workspaceId,
  recipeId,
  canWrite,
  labels,
  onCreated,
}: StartBatchFormProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const [volume, setVolume] = useState('');
  const [invalidVolume, setInvalidVolume] = useState(false);
  const [submit, setSubmit] = useState<SubmitState>('idle');
  const intent = useRef<Intent | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listVersions(workspaceId, recipeId, controller.signal).then(
      (versions) => {
        if (controller.signal.aborted) return;
        const approved = versions.filter((version) => version.status === 'approved');
        setSelected(approved[0]?.id ?? '');
        setLoad({ kind: 'ready', versions: approved });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: accessError(error) ?? 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, recipeId, reload]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canWrite ||
      inFlight.current ||
      submit === 'created' ||
      submit === 'versionRejected' ||
      submit === 'workCommitted' ||
      submit === 'denied' ||
      submit === 'readOnly' ||
      load.kind !== 'ready' ||
      !load.versions.some((version) => version.id === selected)
    )
      return;
    const targetVolume = volume === '' ? undefined : Number(volume);
    if (targetVolume !== undefined && (!Number.isFinite(targetVolume) || targetVolume <= 0)) {
      setInvalidVolume(true);
      return;
    }
    inFlight.current = true;
    setSubmit('submitting');
    let batch: Batch;
    try {
      if (!intent.current) {
        intent.current = {
          key: crypto.randomUUID(),
          body: {
            recipe_version_id: selected,
            ...(name.trim() ? { name: name.trim() } : {}),
            ...(plannedDate ? { planned_date: plannedDate } : {}),
            ...(targetVolume !== undefined ? { target_volume_l: targetVolume } : {}),
          },
        };
      }
      batch = await createBatch(workspaceId, intent.current.body, intent.current.key);
    } catch (error) {
      if (mounted.current) {
        const access = accessError(error);
        const validation =
          error instanceof ApiError && error.status === 422 && error.code === 'validation_failed';
        if (validation) {
          intent.current = null;
        }
        const rejected =
          error instanceof ApiError &&
          error.status === 409 &&
          error.errors.some(
            (issue) =>
              issue.field === '/recipe_version_id' && issue.code === 'version_not_approved',
          );
        const workCommitted =
          error instanceof ApiError &&
          error.status === 409 &&
          error.errors.some(
            (issue) => issue.field === 'Idempotency-Key' && issue.code === 'work_already_committed',
          );
        setSubmit(
          access ??
            (validation
              ? 'validation'
              : workCommitted
                ? 'workCommitted'
                : rejected
                  ? 'versionRejected'
                  : error instanceof ApiError && error.status === 409
                    ? 'conflict'
                    : 'error'),
        );
      }
      inFlight.current = false;
      return;
    }
    if (mounted.current) {
      setSubmit('created');
      onCreated(batch);
    }
  }

  const locked = !canWrite || (submit !== 'idle' && submit !== 'validation');
  const access = !canWrite
    ? 'readOnly'
    : submit === 'denied' || submit === 'readOnly'
      ? submit
      : null;

  return (
    <section className="start-batch" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{labels.title}</h2>
      {access && <Callout tone="warning" title={labels[access]} />}
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <button
              type="button"
              onClick={() => {
                setLoad({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {labels.retry}
            </button>
          }
        />
      )}
      {(load.kind === 'denied' || load.kind === 'readOnly') && (
        <Callout tone="warning" title={labels[load.kind]} />
      )}
      {load.kind === 'ready' && load.versions.length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {load.kind === 'ready' && load.versions.length > 0 && (
        <form onSubmit={(event) => void handleSubmit(event)}>
          <fieldset disabled={locked}>
            <label htmlFor={`${id}-version`}>{labels.version}</label>
            <select
              id={`${id}-version`}
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              required
            >
              {load.versions.map((version) => (
                <option key={version.id} value={version.id}>
                  {labels.versionNumber(version.number)}
                </option>
              ))}
            </select>
            <label htmlFor={`${id}-name`}>{labels.name}</label>
            <input
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <label htmlFor={`${id}-date`}>{labels.plannedDate}</label>
            <input
              id={`${id}-date`}
              type="date"
              value={plannedDate}
              onChange={(event) => setPlannedDate(event.target.value)}
            />
            <label htmlFor={`${id}-volume`}>{labels.targetVolume}</label>
            <input
              id={`${id}-volume`}
              type="number"
              min="0"
              step="any"
              value={volume}
              aria-invalid={invalidVolume}
              aria-describedby={invalidVolume ? `${id}-volume-error` : undefined}
              onChange={(event) => {
                setVolume(event.target.value);
                setInvalidVolume(false);
              }}
            />
            {invalidVolume && <span id={`${id}-volume-error`}>{labels.invalidVolume}</span>}
          </fieldset>
          {(submit === 'error' || submit === 'validation' || submit === 'conflict') && (
            <Callout tone="error" title={submit === 'conflict' ? labels.conflict : labels.error} />
          )}
          {submit === 'versionRejected' && (
            <Callout
              tone="error"
              title={labels.conflict}
              action={
                <button
                  type="button"
                  onClick={() => {
                    intent.current = null;
                    setSubmit('idle');
                    setLoad({ kind: 'loading' });
                    setReload((value) => value + 1);
                  }}
                >
                  {labels.retry}
                </button>
              }
            />
          )}
          {submit === 'workCommitted' && <Callout tone="warning" title={labels.workCommitted} />}
          {submit === 'submitting' && <p role="status">{labels.submitting}</p>}
          {submit === 'created' && <p role="status">{labels.created}</p>}
          <button
            type="submit"
            disabled={
              !canWrite ||
              submit === 'submitting' ||
              submit === 'created' ||
              submit === 'versionRejected' ||
              submit === 'workCommitted' ||
              !!access
            }
          >
            {submit === 'error' || submit === 'validation' || submit === 'conflict'
              ? labels.retry
              : labels.create}
          </button>
        </form>
      )}
    </section>
  );
}

function accessError(error: unknown): 'denied' | 'readOnly' | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  return String(error.code) === 'module_read_only' ? 'readOnly' : 'denied';
}
