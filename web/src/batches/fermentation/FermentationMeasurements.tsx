import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ModuleAccess } from '../../modules/ModulesProvider';
import { StateView } from '../../kit/StateView/StateView';
import {
  createMeasurement,
  listMeasurements,
  type Measurement,
  type MeasurementKind,
  type NewMeasurement,
} from './api';
import './fermentation.css';

type MeasurementCursors = Record<MeasurementKind, string | null>;
type FermentationState =
  | { kind: 'loading'; requestKey: string }
  | { kind: 'error'; requestKey: string }
  | {
      kind: 'ready';
      requestKey: string;
      items: Measurement[];
      cursors: MeasurementCursors;
      loadingMore: boolean;
      moreError: boolean;
    };

export interface FermentationLabels {
  title: string;
  loading: string;
  error: string;
  empty: string;
  retry: string;
  date: string;
  measurement: string;
  value: string;
  source: string;
  tableRegionLabel: string;
  loadMore: string;
  typeLabel: string;
  valueLabel: string;
  dateLabel: string;
  sourceLabel: string;
  submit: string;
  submitError: string;
  readOnly: string;
  moduleDisabled: string;
  moduleLoading: string;
  kinds: Record<MeasurementKind, string>;
  sources: Record<'manual' | 'paper' | 'device', string>;
}

export interface FermentationMeasurementsProps {
  workspaceId: string;
  batchId: string;
  moduleAccess: ModuleAccess;
  labels: FermentationLabels;
  locale: string;
}

const kinds: MeasurementKind[] = ['sg', 'temp_c', 'ph'];

function isMeasurementKind(value: string): value is MeasurementKind {
  return kinds.includes(value as MeasurementKind);
}

function isMeasurementSource(value: string): value is keyof FermentationLabels['sources'] {
  return value === 'manual' || value === 'paper' || value === 'device';
}

function emptyCursors(): MeasurementCursors {
  return { sg: null, temp_c: null, ph: null };
}

async function loadMeasurements(
  workspaceId: string,
  batchId: string,
  cursors: MeasurementCursors | null,
  signal: AbortSignal,
): Promise<{ items: Measurement[]; cursors: MeasurementCursors }> {
  const requestedKinds = cursors ? kinds.filter((kind) => cursors[kind]) : kinds;
  const pages = await Promise.all(
    requestedKinds.map((kind) =>
      listMeasurements(
        workspaceId,
        batchId,
        { kind, cursor: cursors?.[kind] ?? undefined },
        signal,
      ),
    ),
  );
  const nextCursors = { ...(cursors ?? emptyCursors()) };
  requestedKinds.forEach((kind, index) => {
    const page = pages[index];
    if (page) nextCursors[kind] = page.next_cursor ?? null;
  });
  const items = [
    ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
  ];
  return { items, cursors: nextCursors };
}

function orderByTime(items: Measurement[]): Measurement[] {
  return [...items].sort(
    (left, right) =>
      Date.parse(left.measured_at) - Date.parse(right.measured_at) ||
      left.id.localeCompare(right.id),
  );
}

function mergeById(current: Measurement[], next: Measurement[]): Measurement[] {
  return orderByTime([...new Map([...current, ...next].map((item) => [item.id, item])).values()]);
}

function localDateTimeValue(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export default function FermentationMeasurements({
  workspaceId,
  batchId,
  moduleAccess,
  labels,
  locale,
}: FermentationMeasurementsProps) {
  const key = JSON.stringify([workspaceId, batchId]);
  return (
    <FermentationMeasurementView
      key={key}
      workspaceId={workspaceId}
      batchId={batchId}
      moduleAccess={moduleAccess}
      labels={labels}
      locale={locale}
    />
  );
}

function FermentationMeasurementView({
  workspaceId,
  batchId,
  moduleAccess,
  labels,
  locale,
}: FermentationMeasurementsProps) {
  const scope = JSON.stringify([workspaceId, batchId]);
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([scope, reload, moduleAccess]);
  const formId = useId();
  const [state, setState] = useState<FermentationState>({ kind: 'loading', requestKey });
  const [kind, setKind] = useState<MeasurementKind>('sg');
  const [value, setValue] = useState('');
  const [measuredAt, setMeasuredAt] = useState(localDateTimeValue);
  const [source, setSource] = useState<'manual' | 'paper'>('manual');
  const [pending, setPending] = useState<NewMeasurement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(false);
  const loadMoreController = useRef<AbortController | null>(null);
  const submitController = useRef<AbortController | null>(null);

  useEffect(() => {
    if (moduleAccess === 'off') return;
    if (moduleAccess === 'loading') return;

    const controller = new AbortController();
    loadMeasurements(workspaceId, batchId, null, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setState({
            kind: 'ready',
            requestKey,
            items: orderByTime(result.items),
            cursors: result.cursors,
            loadingMore: false,
            moreError: false,
          });
        }
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error', requestKey });
      },
    );
    return () => {
      controller.abort();
      loadMoreController.current?.abort();
      loadMoreController.current = null;
      submitController.current?.abort();
      submitController.current = null;
    };
  }, [workspaceId, batchId, requestKey, moduleAccess]);

  const currentState: FermentationState =
    state.requestKey === requestKey ? state : { kind: 'loading', requestKey };

  async function submit(measurement: NewMeasurement) {
    submitController.current?.abort();
    const controller = new AbortController();
    submitController.current = controller;
    setSubmitting(true);
    setSubmitError(false);
    try {
      await createMeasurement(workspaceId, batchId, measurement, controller.signal);
      if (controller.signal.aborted) return;
      setPending(null);
      setValue('');
      setReload((count) => count + 1);
    } catch {
      if (!controller.signal.aborted) setSubmitError(true);
    } finally {
      if (submitController.current === controller) submitController.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      (moduleAccess !== 'on' && moduleAccess !== 'unknown') ||
      submitting ||
      !value.trim() ||
      !Number.isFinite(Number(value))
    ) {
      return;
    }
    const measuredAtDate = new Date(measuredAt);
    if (!Number.isFinite(measuredAtDate.getTime())) return;
    const measurement =
      pending ??
      ({
        id: crypto.randomUUID(),
        kind,
        value: Number(value),
        measured_at: measuredAtDate.toISOString(),
        source,
      } satisfies NewMeasurement);
    setPending(measurement);
    void submit(measurement);
  }

  async function loadMore() {
    if (
      currentState.kind !== 'ready' ||
      !Object.values(currentState.cursors).some(Boolean) ||
      currentState.loadingMore ||
      loadMoreController.current
    ) {
      return;
    }
    const controller = new AbortController();
    loadMoreController.current = controller;
    const cursors = currentState.cursors;
    setState({ ...currentState, loadingMore: true, moreError: false });
    try {
      const result = await loadMeasurements(workspaceId, batchId, cursors, controller.signal);
      if (controller.signal.aborted) return;
      setState((previous) => {
        if (previous.kind !== 'ready' || previous.requestKey !== requestKey) return previous;
        return {
          ...previous,
          items: mergeById(previous.items, result.items),
          cursors: result.cursors,
          loadingMore: false,
          moreError: false,
        };
      });
    } catch {
      if (controller.signal.aborted) return;
      setState((previous) =>
        previous.kind === 'ready' && previous.requestKey === requestKey
          ? { ...previous, loadingMore: false, moreError: true }
          : previous,
      );
    } finally {
      if (loadMoreController.current === controller) loadMoreController.current = null;
    }
  }

  const clearPending = () => {
    setPending(null);
    setSubmitError(false);
  };

  return (
    <section className="fermentation" aria-labelledby={`${formId}-title`}>
      <h1 id={`${formId}-title`}>{labels.title}</h1>
      {moduleAccess === 'off' && (
        <p role="status" className="fermentation__notice">
          {labels.moduleDisabled}
        </p>
      )}
      {moduleAccess === 'loading' && (
        <p role="status" className="fermentation__notice">
          {labels.moduleLoading}
        </p>
      )}
      {moduleAccess !== 'off' &&
        moduleAccess !== 'loading' &&
        (currentState.kind === 'loading' ? (
          <StateView kind="loading" title={labels.loading} />
        ) : currentState.kind === 'error' ? (
          <StateView
            kind="error"
            title={labels.error}
            action={
              <button type="button" onClick={() => setReload((count) => count + 1)}>
                {labels.retry}
              </button>
            }
          />
        ) : (
          <>
            {currentState.items.length === 0 ? (
              <StateView kind="empty" title={labels.empty} />
            ) : (
              <div
                className="fermentation__table-wrap"
                role="region"
                aria-label={labels.tableRegionLabel}
                data-scroll-region
                tabIndex={0}
              >
                <table className="fermentation__table">
                  <caption>{labels.title}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{labels.date}</th>
                      <th scope="col">{labels.measurement}</th>
                      <th className="fermentation__value" scope="col">
                        {labels.value}
                      </th>
                      <th scope="col">{labels.source}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentState.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <time dateTime={item.measured_at}>
                            {new Date(item.measured_at).toLocaleString(locale)}
                          </time>
                        </td>
                        <td>{isMeasurementKind(item.kind) ? labels.kinds[item.kind] : ''}</td>
                        <td className="fermentation__value">{String(item.value)}</td>
                        <td>
                          {isMeasurementSource(item.source) ? labels.sources[item.source] : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {Object.values(currentState.cursors).some(Boolean) && (
                  <div className="fermentation__more">
                    <button
                      type="button"
                      onClick={() => void loadMore()}
                      disabled={currentState.loadingMore}
                    >
                      {labels.loadMore}
                    </button>
                    {currentState.moreError && <p role="alert">{labels.error}</p>}
                  </div>
                )}
              </div>
            )}
            {moduleAccess === 'read_only' ? (
              <p className="fermentation__notice">{labels.readOnly}</p>
            ) : (
              <form
                className="fermentation__form"
                aria-labelledby={`${formId}-title`}
                onSubmit={submitForm}
              >
                <div>
                  <label htmlFor={`${formId}-kind`}>{labels.typeLabel}</label>
                  <select
                    id={`${formId}-kind`}
                    value={kind}
                    disabled={submitting}
                    onChange={(event) => {
                      setKind(event.target.value as MeasurementKind);
                      clearPending();
                    }}
                  >
                    {kinds.map((measurementKind) => (
                      <option key={measurementKind} value={measurementKind}>
                        {labels.kinds[measurementKind]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${formId}-value`}>{labels.valueLabel}</label>
                  <input
                    id={`${formId}-value`}
                    type="number"
                    step="any"
                    required
                    value={value}
                    disabled={submitting}
                    onChange={(event) => {
                      setValue(event.target.value);
                      clearPending();
                    }}
                  />
                </div>
                <div>
                  <label htmlFor={`${formId}-date`}>{labels.dateLabel}</label>
                  <input
                    id={`${formId}-date`}
                    type="datetime-local"
                    required
                    value={measuredAt}
                    disabled={submitting}
                    onChange={(event) => {
                      setMeasuredAt(event.target.value);
                      clearPending();
                    }}
                  />
                </div>
                <div>
                  <label htmlFor={`${formId}-source`}>{labels.sourceLabel}</label>
                  <select
                    id={`${formId}-source`}
                    value={source}
                    disabled={submitting}
                    onChange={(event) => {
                      setSource(event.target.value as 'manual' | 'paper');
                      clearPending();
                    }}
                  >
                    <option value="manual">{labels.sources.manual}</option>
                    <option value="paper">{labels.sources.paper}</option>
                  </select>
                </div>
                <button type="submit" disabled={submitting || !value}>
                  {labels.submit}
                </button>
                {submitError && pending && (
                  <div role="alert" className="fermentation__submit-error">
                    <span>{labels.submitError}</span>
                    <button
                      type="button"
                      onClick={() => void submit(pending)}
                      disabled={submitting}
                    >
                      {labels.retry}
                    </button>
                  </div>
                )}
              </form>
            )}
          </>
        ))}
    </section>
  );
}
