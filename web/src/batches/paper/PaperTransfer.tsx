import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, StaleVersionError } from '../../api/errors';
import { StoredFiles, type StoredFilesCallbacks } from '../../files/StoredFiles';
import { useTranslate } from '../../i18n/useText';
import { brewSheetHash } from '../../shell/screenLinks';
import { batchStepName } from '../stepNames';
import { Button, Callout, StateView } from '../../kit';
import { listPaperSteps, updatePaperStep, type PaperStep } from './api';
import { ScanUpload, type ScanCallbacks } from './ScanUpload';
import './paperTransfer.css';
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
  TableCell,
  TableHead,
  TableRow,
  TextLink,
} from '../../kit/Elements/Elements';

const STEP_STATUSES = ['pending', 'running', 'done', 'skipped'] as const;
type StepStatus = (typeof STEP_STATUSES)[number];

export interface PaperTransferLabels {
  title: string;
  loading: string;
  error: string;
  denied: string;
  empty: string;
  retry: string;
  step: string;
  planned: string;
  started: string;
  ended: string;
  status: string;
  save: string;
  readOnly: string;
  actionError: string;
  stale: string;
  invalidRange: string;
  reason: string;
  reasonRequired: string;
  unknownStatus: string;
  statuses: Record<StepStatus, string>;
}

export interface PaperTransferProps {
  workspaceId: string;
  batchId: string;
  canRecord: boolean;
  labels: PaperTransferLabels;
  locale?: string;
  callbacks?: {
    listSteps: typeof listPaperSteps;
    updateStep: typeof updatePaperStep;
  };
  scanCallbacks?: ScanCallbacks;
  fileCallbacks?: StoredFilesCallbacks;
}

type Edit = {
  actualStart: string;
  actualEnd: string;
  status: string;
};
type LoadState =
  | { key: string; status: 'loading' | 'error' | 'denied' }
  | { key: string; status: 'ready'; steps: PaperStep[]; edits: Record<string, Edit> };

function dateInput(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function parseInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function formatPlanned(value: string | null | undefined, locale?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function status(value: string, labels: PaperTransferLabels): string {
  const match = STEP_STATUSES.find((candidate) => candidate === value);
  return match ? labels.statuses[match] : labels.unknownStatus;
}

export function PaperTransfer({
  workspaceId,
  batchId,
  canRecord,
  labels,
  locale,
  callbacks,
  scanCallbacks,
  fileCallbacks,
}: PaperTransferProps) {
  const translate = useTranslate();
  const listSteps = callbacks?.listSteps ?? listPaperSteps;
  const updateStep = callbacks?.updateStep ?? updatePaperStep;
  const titleId = useId();
  const [attempt, setAttempt] = useState(0);
  const [scanCount, setScanCount] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const [pendingStep, setPendingStep] = useState<string | null>(null);
  const [notice, setNotice] = useState<'error' | 'stale' | 'reason' | null>(null);
  // Set when the server says that the batch is completed and the correction needs a reason.
  const [reason, setReason] = useState<{ key: string; text: string } | null>(null);
  const [invalidStep, setInvalidStep] = useState<string | null>(null);
  const key = JSON.stringify([workspaceId, batchId, attempt]);
  const latestKey = useRef(key);

  useLayoutEffect(() => {
    latestKey.current = key;
  }, [key]);

  useEffect(() => {
    const controller = new AbortController();
    listSteps(workspaceId, batchId, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setNotice(null);
        setInvalidStep(null);
        setPendingStep(null);
        const steps = [...page.items].sort((left, right) => left.position - right.position);
        setState({
          key,
          status: 'ready',
          steps,
          edits: Object.fromEntries(
            steps.map((step) => [
              step.id,
              {
                actualStart: dateInput(step.actual_start_at),
                actualEnd: dateInput(step.actual_end_at),
                status: step.status,
              },
            ]),
          ),
        });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setNotice(null);
        setInvalidStep(null);
        setPendingStep(null);
        setState({
          key,
          status: error instanceof ApiError && error.status === 403 ? 'denied' : 'error',
        });
      },
    );
    return () => controller.abort();
  }, [batchId, key, listSteps, workspaceId]);

  const current = state?.key === key ? state : null;
  const ready = current?.status === 'ready' ? current : null;
  const retry = (
    <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
      {labels.retry}
    </Button>
  );

  function updateEdit(stepId: string, field: keyof Edit, value: string): void {
    setInvalidStep(null);
    setState((valueState) =>
      valueState?.key === key && valueState.status === 'ready'
        ? {
            ...valueState,
            edits: {
              ...valueState.edits,
              [stepId]: { ...valueState.edits[stepId]!, [field]: value },
            },
          }
        : valueState,
    );
  }

  async function save(event: FormEvent<HTMLFormElement>, step: PaperStep): Promise<void> {
    event.preventDefault();
    if (!canRecord || !ready || pendingStep) return;
    const edit = ready.edits[step.id];
    if (!edit) return;
    const actualStart = parseInput(edit.actualStart);
    const actualEnd = parseInput(edit.actualEnd);
    if (
      (edit.actualStart && !actualStart) ||
      (edit.actualEnd && !actualEnd) ||
      (actualStart && actualEnd && Date.parse(actualEnd) < Date.parse(actualStart))
    ) {
      setInvalidStep(step.id);
      return;
    }
    setPendingStep(step.id);
    setNotice(null);
    const requestKey = key;
    try {
      const updated = await updateStep(workspaceId, batchId, step, {
        actual_start_at: actualStart,
        actual_end_at: actualEnd,
        status: edit.status,
        ...(reason?.key === ready.key && reason.text.trim() ? { reason: reason.text.trim() } : {}),
      });
      setState((valueState) =>
        valueState?.key === requestKey && valueState.status === 'ready'
          ? {
              ...valueState,
              steps: valueState.steps.map((item) => (item.id === updated.id ? updated : item)),
              edits: {
                ...valueState.edits,
                [updated.id]: {
                  actualStart: dateInput(updated.actual_start_at),
                  actualEnd: dateInput(updated.actual_end_at),
                  status: updated.status,
                },
              },
            }
          : valueState,
      );
    } catch (error) {
      if (latestKey.current !== requestKey) return;
      if (error instanceof ApiError && error.errors.some((issue) => issue.field === '/reason')) {
        setReason((value) => (value?.key === requestKey ? value : { key: requestKey, text: '' }));
        setNotice('reason');
      } else {
        setNotice(error instanceof StaleVersionError ? 'stale' : 'error');
      }
    } finally {
      if (latestKey.current === requestKey) setPendingStep(null);
    }
  }

  return (
    <section className="paper-transfer" aria-labelledby={titleId} data-state={current?.status}>
      <Heading level={1} id={titleId}>
        {labels.title}
      </Heading>
      <TextLink className="paper-transfer__sheet-link" href={brewSheetHash(batchId)}>
        {translate('ui.brew_sheet.open')}
      </TextLink>
      {!current && <StateView kind="loading" title={labels.loading} />}
      {current?.status === 'error' && (
        <StateView kind="error" title={labels.error} action={retry} />
      )}
      {current?.status === 'denied' && <StateView kind="error" title={labels.denied} />}
      {ready && (
        <>
          {!canRecord && <Callout tone="warning" title={labels.readOnly} />}
          {notice === 'error' && <Callout tone="error" title={labels.actionError} />}
          {notice === 'stale' && <Callout tone="warning" title={labels.stale} action={retry} />}
          {notice === 'reason' && <Callout tone="warning" title={labels.reasonRequired} />}
          {reason?.key === ready.key && (
            <Label>
              {labels.reason}{' '}
              <Input
                type="text"
                maxLength={500}
                value={reason.text}
                onChange={(event) => setReason({ key: reason.key, text: event.target.value })}
              />
            </Label>
          )}
        </>
      )}
      {/* Not in the ready block: a new read of the steps must not remove the upload preview. */}
      {canRecord && current?.status !== 'denied' && (
        <ScanUpload
          key={batchId}
          workspaceId={workspaceId}
          batchId={batchId}
          onSaved={() => setScanCount((count) => count + 1)}
          callbacks={scanCallbacks}
        />
      )}
      {current?.status !== 'denied' && (
        <StoredFiles
          // The list starts again after each new scan.
          key={`${batchId}|${scanCount}`}
          workspaceId={workspaceId}
          batchId={batchId}
          source="scanned-documents"
          headingLevel={2}
          callbacks={fileCallbacks}
        />
      )}
      {ready && (
        <>
          {ready.steps.length === 0 ? (
            <StateView kind="empty" title={labels.empty} />
          ) : (
            <div className="paper-transfer__table-region" data-scroll-region>
              <PlainTable>
                <TableHead>
                  <TableRow>
                    <HeaderCell scope="col">{labels.step}</HeaderCell>
                    <HeaderCell scope="col">{labels.planned}</HeaderCell>
                    <HeaderCell scope="col">{labels.started}</HeaderCell>
                    <HeaderCell scope="col">{labels.ended}</HeaderCell>
                    <HeaderCell scope="col">{labels.status}</HeaderCell>
                    <HeaderCell scope="col">
                      <span className="paper-transfer__visually-hidden">{labels.save}</span>
                    </HeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {ready.steps.map((step) => {
                    const edit = ready.edits[step.id]!;
                    const stepName = batchStepName(step);
                    const rangeInvalid = invalidStep === step.id;
                    const errorId = `${titleId}-${step.id}-error`;
                    return (
                      <TableRow key={step.id}>
                        <HeaderCell scope="row">
                          {step.position + 1}. {stepName}
                        </HeaderCell>
                        <TableCell>
                          {formatPlanned(step.planned_start_at ?? step.planned_end_at, locale)}
                        </TableCell>
                        <TableCell>
                          <Input
                            type="datetime-local"
                            aria-label={`${labels.started}: ${stepName}`}
                            aria-invalid={rangeInvalid}
                            aria-describedby={rangeInvalid ? errorId : undefined}
                            value={edit.actualStart}
                            disabled={!canRecord || pendingStep !== null}
                            onChange={(event) =>
                              updateEdit(step.id, 'actualStart', event.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="datetime-local"
                            aria-label={`${labels.ended}: ${stepName}`}
                            aria-invalid={rangeInvalid}
                            aria-describedby={rangeInvalid ? errorId : undefined}
                            value={edit.actualEnd}
                            disabled={!canRecord || pendingStep !== null}
                            onChange={(event) =>
                              updateEdit(step.id, 'actualEnd', event.target.value)
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <SelectBox
                            aria-label={`${labels.status}: ${stepName}`}
                            value={edit.status}
                            disabled={!canRecord || pendingStep !== null}
                            onChange={(event) => updateEdit(step.id, 'status', event.target.value)}
                          >
                            {STEP_STATUSES.map((candidate) => (
                              <Option key={candidate} value={candidate}>
                                {status(candidate, labels)}
                              </Option>
                            ))}
                          </SelectBox>
                        </TableCell>
                        <TableCell>
                          <Form onSubmit={(event) => void save(event, step)}>
                            <Button
                              variant="secondary"
                              type="submit"
                              aria-label={`${labels.save}: ${stepName}`}
                              isDisabled={!canRecord || pendingStep !== null}
                              aria-busy={pendingStep === step.id}
                            >
                              {labels.save}
                            </Button>
                          </Form>
                          {rangeInvalid && (
                            <p className="paper-transfer__field-error" id={errorId} role="alert">
                              {labels.invalidRange}
                            </p>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </PlainTable>
            </div>
          )}
        </>
      )}
    </section>
  );
}
