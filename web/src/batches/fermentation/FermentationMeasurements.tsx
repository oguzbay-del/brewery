import {
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { ApiError } from '../../api/errors';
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
import {
  Form,
  HeaderCell,
  Heading,
  Input,
  Label,
  Option,
  PlainTable,
  SelectBox,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableRow,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type MeasurementCursors = Record<MeasurementKind, string | null>;
type MeasurementCursorState = {
  cursors: MeasurementCursors;
  seenCursors: Record<MeasurementKind, string[]>;
};
type FermentationState =
  | { kind: 'loading'; requestKey: string }
  | { kind: 'error'; requestKey: string }
  | {
      kind: 'ready';
      requestKey: string;
      items: Measurement[];
      pagination: MeasurementCursorState;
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
  hostWritePermission: 'granted' | 'denied' | 'unknown';
  labels: FermentationLabels;
  locale: string;
  /** Draws a chart of the loaded measurements above the table (T3.19). */
  renderChart?: (items: Measurement[]) => ReactNode;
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
  pagination: MeasurementCursorState | null,
  signal: AbortSignal,
): Promise<{ items: Measurement[]; pagination: MeasurementCursorState }> {
  const requestedKinds = pagination
    ? kinds.filter((kind) => pagination.cursors[kind] !== null)
    : kinds;
  const pages = await Promise.all(
    requestedKinds.map((kind) =>
      listMeasurements(
        workspaceId,
        batchId,
        { kind, cursor: pagination?.cursors[kind] ?? undefined },
        signal,
      ),
    ),
  );
  const nextPagination: MeasurementCursorState = {
    cursors: { ...(pagination?.cursors ?? emptyCursors()) },
    seenCursors: {
      sg: [...(pagination?.seenCursors.sg ?? [])],
      temp_c: [...(pagination?.seenCursors.temp_c ?? [])],
      ph: [...(pagination?.seenCursors.ph ?? [])],
    },
  };
  requestedKinds.forEach((kind, index) => {
    const page = pages[index];
    if (!page) return;
    const requestedCursor = pagination?.cursors[kind] ?? null;
    const seenCursors = nextPagination.seenCursors[kind];
    if (requestedCursor && !seenCursors.includes(requestedCursor)) {
      seenCursors.push(requestedCursor);
    }
    const nextCursor = page.next_cursor ?? null;
    nextPagination.cursors[kind] =
      nextCursor && seenCursors.includes(nextCursor) ? null : nextCursor;
  });
  const items = [
    ...new Map(pages.flatMap((page) => page.items).map((item) => [item.id, item])).values(),
  ];
  return { items, pagination: nextPagination };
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

/** A gravity keeps three decimals (1.040, not 1.04). */
function formatValue(kind: string, value: number, locale: string | undefined): string {
  const digits =
    kind === 'sg'
      ? { minimumFractionDigits: 3, maximumFractionDigits: 4 }
      : { maximumFractionDigits: 3 };
  return new Intl.NumberFormat(locale, digits).format(value);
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
  hostWritePermission,
  labels,
  locale,
  renderChart,
}: FermentationMeasurementsProps) {
  const key = JSON.stringify([workspaceId, batchId]);
  return (
    <FermentationMeasurementScope
      key={key}
      workspaceId={workspaceId}
      batchId={batchId}
      moduleAccess={moduleAccess}
      hostWritePermission={hostWritePermission}
      labels={labels}
      locale={locale}
      renderChart={renderChart}
    />
  );
}

function FermentationMeasurementScope({
  workspaceId,
  batchId,
  moduleAccess,
  hostWritePermission,
  labels,
  locale,
  renderChart,
}: FermentationMeasurementsProps) {
  const [pending, setPending] = useState<NewMeasurement | null>(null);
  const permissionKey = JSON.stringify([moduleAccess, hostWritePermission]);
  return (
    <FermentationMeasurementView
      key={permissionKey}
      workspaceId={workspaceId}
      batchId={batchId}
      moduleAccess={moduleAccess}
      hostWritePermission={hostWritePermission}
      pending={pending}
      setPending={setPending}
      labels={labels}
      locale={locale}
      renderChart={renderChart}
    />
  );
}

function FermentationMeasurementView({
  workspaceId,
  batchId,
  moduleAccess,
  hostWritePermission,
  pending,
  setPending,
  labels,
  locale,
  renderChart,
}: FermentationMeasurementsProps & {
  pending: NewMeasurement | null;
  setPending: Dispatch<SetStateAction<NewMeasurement | null>>;
}) {
  const scope = JSON.stringify([workspaceId, batchId]);
  const [reload, setReload] = useState(0);
  const requestKey = JSON.stringify([scope, reload, moduleAccess, hostWritePermission]);
  const formId = useId();
  const [state, setState] = useState<FermentationState>({ kind: 'loading', requestKey });
  const [kind, setKind] = useState<MeasurementKind>('sg');
  const [value, setValue] = useState('');
  const [measuredAt, setMeasuredAt] = useState(localDateTimeValue);
  const [source, setSource] = useState<'manual' | 'paper'>('manual');
  const [submitting, setSubmitting] = useState(false);
  const [serverWriteDenied, setServerWriteDenied] = useState(false);
  const loadMoreController = useRef<AbortController | null>(null);
  const submitController = useRef<AbortController | null>(null);
  const serverWriteDeniedRef = useRef(false);
  const canWrite = moduleAccess === 'on' && hostWritePermission === 'granted' && !serverWriteDenied;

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
            pagination: result.pagination,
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
    };
  }, [workspaceId, batchId, requestKey, moduleAccess]);

  const currentState: FermentationState =
    state.requestKey === requestKey ? state : { kind: 'loading', requestKey };

  function submit(measurement: NewMeasurement) {
    if (!canWrite || serverWriteDeniedRef.current || submitController.current) return;
    const controller = new AbortController();
    submitController.current = controller;
    controller.signal.addEventListener(
      'abort',
      () => {
        if (submitController.current !== controller) return;
        submitController.current = null;
        setSubmitting(false);
      },
      { once: true },
    );
    setSubmitting(true);
    setPending(measurement);
    void createMeasurement(workspaceId, batchId, measurement, controller.signal)
      .then(() => {
        if (controller.signal.aborted) return;
        setPending(null);
        setValue('');
        setReload((count) => count + 1);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 403) {
          serverWriteDeniedRef.current = true;
          setServerWriteDenied(true);
        }
      })
      .finally(() => {
        if (submitController.current !== controller) return;
        submitController.current = null;
        setSubmitting(false);
      });
  }

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canWrite ||
      serverWriteDeniedRef.current ||
      submitController.current ||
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
    const pagination = currentState.kind === 'ready' ? currentState.pagination : null;
    if (
      currentState.kind !== 'ready' ||
      !pagination ||
      !Object.values(pagination.cursors).some(Boolean) ||
      currentState.loadingMore ||
      loadMoreController.current
    ) {
      return;
    }
    const controller = new AbortController();
    loadMoreController.current = controller;
    const cursors = pagination;
    setState({ ...currentState, loadingMore: true, moreError: false });
    try {
      const result = await loadMeasurements(workspaceId, batchId, cursors, controller.signal);
      if (controller.signal.aborted) return;
      setState((previous) => {
        if (previous.kind !== 'ready' || previous.requestKey !== requestKey) return previous;
        return {
          ...previous,
          items: mergeById(previous.items, result.items),
          pagination: result.pagination,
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

  return (
    <section className="fermentation" aria-labelledby={`${formId}-title`}>
      <Heading level={1} id={`${formId}-title`}>
        {labels.title}
      </Heading>
      {moduleAccess === 'off' && (
        <p role="status" className="fermentation__notice">
          {labels.moduleDisabled}
        </p>
      )}
      {(moduleAccess === 'loading' ||
        moduleAccess === 'unknown' ||
        hostWritePermission === 'unknown') && (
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
              <Button
                variant="secondary"
                type="button"
                onClick={() => setReload((count) => count + 1)}
              >
                {labels.retry}
              </Button>
            }
          />
        ) : (
          <>
            {currentState.items.length > 0 && renderChart?.(currentState.items)}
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
                <PlainTable className="fermentation__table">
                  <TableCaption>{labels.title}</TableCaption>
                  <TableHead>
                    <TableRow>
                      <HeaderCell scope="col">{labels.date}</HeaderCell>
                      <HeaderCell scope="col">{labels.measurement}</HeaderCell>
                      <HeaderCell className="fermentation__value" scope="col">
                        {labels.value}
                      </HeaderCell>
                      <HeaderCell scope="col">{labels.source}</HeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {currentState.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <time dateTime={item.measured_at}>
                            {new Date(item.measured_at).toLocaleString(locale)}
                          </time>
                        </TableCell>
                        <TableCell>
                          {isMeasurementKind(item.kind) ? labels.kinds[item.kind] : ''}
                        </TableCell>
                        <TableCell className="fermentation__value">
                          {formatValue(item.kind, item.value, locale)}
                        </TableCell>
                        <TableCell>
                          {isMeasurementSource(item.source) ? labels.sources[item.source] : ''}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </PlainTable>
              </div>
            )}
            {Object.values(currentState.pagination.cursors).some(Boolean) && (
              <div className="fermentation__more">
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void loadMore()}
                  isDisabled={currentState.loadingMore}
                >
                  {labels.loadMore}
                </Button>
                {currentState.moreError && <p role="alert">{labels.error}</p>}
              </div>
            )}
            {pending ? (
              <div role="alert" className="fermentation__submit-error">
                <span>{labels.submitError}</span>
                {canWrite && (
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => submit(pending)}
                    isDisabled={submitting}
                  >
                    {labels.retry}
                  </Button>
                )}
              </div>
            ) : !canWrite ? (
              <p className="fermentation__notice">{labels.readOnly}</p>
            ) : (
              <Form
                className="fermentation__form"
                aria-labelledby={`${formId}-title`}
                onSubmit={submitForm}
              >
                <div>
                  <Label htmlFor={`${formId}-kind`}>{labels.typeLabel}</Label>
                  <SelectBox
                    id={`${formId}-kind`}
                    value={kind}
                    disabled={submitting}
                    onChange={(event) => setKind(event.target.value as MeasurementKind)}
                  >
                    {kinds.map((measurementKind) => (
                      <Option key={measurementKind} value={measurementKind}>
                        {labels.kinds[measurementKind]}
                      </Option>
                    ))}
                  </SelectBox>
                </div>
                <div>
                  <Label htmlFor={`${formId}-value`}>{labels.valueLabel}</Label>
                  <Input
                    id={`${formId}-value`}
                    type="number"
                    step="any"
                    required
                    value={value}
                    disabled={submitting}
                    onChange={(event) => setValue(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor={`${formId}-date`}>{labels.dateLabel}</Label>
                  <Input
                    id={`${formId}-date`}
                    type="datetime-local"
                    required
                    value={measuredAt}
                    disabled={submitting}
                    onChange={(event) => setMeasuredAt(event.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor={`${formId}-source`}>{labels.sourceLabel}</Label>
                  <SelectBox
                    id={`${formId}-source`}
                    value={source}
                    disabled={submitting}
                    onChange={(event) => setSource(event.target.value as 'manual' | 'paper')}
                  >
                    <Option value="manual">{labels.sources.manual}</Option>
                    <Option value="paper">{labels.sources.paper}</Option>
                  </SelectBox>
                </div>
                <Button variant="primary" type="submit" isDisabled={submitting || !value}>
                  {labels.submit}
                </Button>
              </Form>
            )}
          </>
        ))}
    </section>
  );
}
