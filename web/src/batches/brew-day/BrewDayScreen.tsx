import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError, StaleVersionError } from '../../api/errors';
import { Callout, StateView, StatusBadge } from '../../kit';
import { batchStepName } from '../stepNames';
import {
  getBrewDayPackage,
  listBrewDaySteps,
  updateBrewDayStep,
  type BrewDayPackage,
  type BrewDayStep,
  type StepInputSource,
  type StepStatus,
} from './api';
import { StepEditor } from './StepEditor';
import { stepEditText } from './stepEditText';
import './brew-day.css';
import { DescList, Detail, Heading, List, ListItem, Term } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface BrewDayLabels {
  title: string;
  activeStep: string;
  steps: string;
  loading: string;
  loadError: string;
  retry: string;
  empty: string;
  statuses: Record<StepStatus, string>;
  unknownStatus: string;
  start: string;
  finish: string;
  readOnly: string;
  actionError: string;
  staleAction: string;
  packageCreated: (version: number) => string;
  packageError: string;
  actualStart: string;
  actualEnd: string;
}

export interface BrewDayScreenCallbacks {
  listSteps: typeof listBrewDaySteps;
  getPackage: typeof getBrewDayPackage;
  updateStep: typeof updateBrewDayStep;
}

export interface BrewDayScreenProps {
  workspaceId: string;
  batchId: string;
  canRecord: boolean;
  inputSource: StepInputSource;
  labels: BrewDayLabels;
  locale?: string;
  callbacks?: BrewDayScreenCallbacks;
  /** Extra content under the active step, for an action that belongs to that step. */
  stepExtra?: (step: BrewDayStep) => ReactNode;
  /** Tells the host that a step is being added or moved. */
  onEditBusy?: (busy: boolean) => void;
}

type ReadyPage = {
  key: string;
  kind: 'ready';
  steps: BrewDayStep[];
  package: BrewDayPackage | null;
  packageError: boolean;
};

type PageState = { key: string; kind: 'loading' | 'error' } | ReadyPage;

type StepAction = 'start' | 'finish';
type ActionNotice = {
  key: string;
  kind: 'error' | 'stale';
  action?: StepAction;
  step?: BrewDayStep;
};

type PendingAction = {
  generation: number;
  token: number;
  stepId: string;
};

function orderedSteps(steps: BrewDayStep[]): BrewDayStep[] {
  return [...steps].sort((left, right) => left.position - right.position);
}

function activeStep(steps: BrewDayStep[]): BrewDayStep | null {
  return (
    steps.find((step) => step.status === 'running') ??
    steps.find((step) => step.status === 'pending') ??
    null
  );
}

function statusTone(status: string): 'neutral' | 'info' | 'success' | 'warning' {
  if (status === 'running') return 'info';
  if (status === 'done') return 'success';
  if (status === 'skipped') return 'warning';
  return 'neutral';
}

function formatTime(value: string | null | undefined, locale?: string): string | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    timestamp,
  );
}

function actualTime(label: string, value: string | null | undefined, locale?: string): ReactNode {
  const formatted = value ? formatTime(value, locale) : null;
  if (!formatted || !value) return null;
  return (
    <div>
      <Term>{label}</Term>
      <Detail>
        <time dateTime={value}>{formatted}</time>
      </Detail>
    </div>
  );
}

function actionFor(step: BrewDayStep): StepAction | null {
  if (step.status === 'pending') return 'start';
  if (step.status === 'running') return 'finish';
  return null;
}

export function BrewDayScreen({
  workspaceId,
  batchId,
  canRecord,
  inputSource,
  labels,
  locale,
  callbacks,
  stepExtra,
  onEditBusy,
}: BrewDayScreenProps) {
  const listSteps = callbacks?.listSteps ?? listBrewDaySteps;
  const getPackage = callbacks?.getPackage ?? getBrewDayPackage;
  const updateStep = callbacks?.updateStep ?? updateBrewDayStep;
  const titleId = useId();
  const activeTitleId = useId();
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState<PageState>({ key: '', kind: 'loading' });
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [deniedBatches, setDeniedBatches] = useState<ReadonlySet<string>>(() => new Set());
  const pendingRef = useRef<PendingAction | null>(null);
  const nextActionTokenRef = useRef(0);
  const screenGenerationRef = useRef(0);
  const [screenGeneration, setScreenGeneration] = useState(0);
  const pageKey = `${workspaceId}|${batchId}|${reload}`;
  const screenKey = `${workspaceId}|${batchId}`;
  const screenKeyRef = useRef(screenKey);
  const pageKeyRef = useRef(pageKey);
  const previousCanRecordRef = useRef(canRecord);

  useLayoutEffect(() => {
    if (screenKeyRef.current !== screenKey) {
      screenKeyRef.current = screenKey;
      const generation = screenGenerationRef.current + 1;
      screenGenerationRef.current = generation;
      setScreenGeneration(generation);
    }
    pageKeyRef.current = pageKey;
  }, [screenKey, pageKey]);

  useEffect(() => {
    if (previousCanRecordRef.current === canRecord) return;
    previousCanRecordRef.current = canRecord;
    setDeniedBatches(new Set());
  }, [canRecord]);

  useEffect(() => {
    const controller = new AbortController();
    const stepsRequest = listSteps(workspaceId, batchId, controller.signal);
    const packageRequest = getPackage(workspaceId, batchId, controller.signal).then(
      (data) => ({ data, failed: false }),
      (error: unknown) => ({
        data: null,
        failed: !(error instanceof ApiError && error.status === 404),
      }),
    );

    Promise.all([stepsRequest, packageRequest]).then(
      ([result, packageResult]) => {
        if (controller.signal.aborted) return;
        setPage({
          key: pageKey,
          kind: 'ready',
          steps: orderedSteps(result.items),
          package: packageResult.data,
          packageError: packageResult.failed,
        });
      },
      () => {
        if (!controller.signal.aborted) setPage({ key: pageKey, kind: 'error' });
      },
    );

    return () => controller.abort();
  }, [workspaceId, batchId, pageKey, listSteps, getPackage]);

  const currentPage = page.key === pageKey ? page : null;
  const readyPage = currentPage?.kind === 'ready' ? currentPage : null;
  const focusedStep = readyPage ? activeStep(readyPage.steps) : null;
  const focusedAction = focusedStep ? actionFor(focusedStep) : null;
  const actionDenied = deniedBatches.has(screenKey);
  const canWrite = canRecord && !actionDenied;

  const writeStep = async (step: BrewDayStep, action: StepAction): Promise<void> => {
    const generation = screenGenerationRef.current;
    if (!canWrite || pendingRef.current?.generation === generation) return;
    const operation: PendingAction = {
      generation,
      token: ++nextActionTokenRef.current,
      stepId: step.id,
    };
    pendingRef.current = operation;
    setPendingAction(operation);
    setNotice(null);

    try {
      const updated = await updateStep(workspaceId, batchId, step, {
        status: action === 'start' ? 'running' : 'done',
        input_source: inputSource,
      });
      if (screenGenerationRef.current !== generation || pageKeyRef.current !== pageKey) return;
      setPage((current) =>
        current.key === pageKey && current.kind === 'ready'
          ? {
              ...current,
              steps: orderedSteps(
                current.steps.map((item) => (item.id === updated.id ? updated : item)),
              ),
            }
          : current,
      );
    } catch (error) {
      if (screenGenerationRef.current !== generation || pageKeyRef.current !== pageKey) return;
      if (error instanceof ApiError && error.status === 403) {
        setDeniedBatches((current) => new Set(current).add(screenKey));
      } else if (error instanceof StaleVersionError) {
        setNotice({ key: screenKey, kind: 'stale' });
        setReload((value) => value + 1);
      } else {
        setNotice({ key: screenKey, kind: 'error', action, step });
      }
    } finally {
      if (pendingRef.current === operation) pendingRef.current = null;
      if (screenGenerationRef.current === generation) {
        setPendingAction((current) => (current === operation ? null : current));
      }
    }
  };

  const retryLoad = (): void => {
    setNotice(null);
    setReload((value) => value + 1);
  };

  const retryButton = (onClick: () => void) => (
    <Button variant="secondary" type="button" onClick={onClick}>
      {labels.retry}
    </Button>
  );

  const setSteps = (steps: BrewDayStep[]): void =>
    setPage((current) =>
      current.key === pageKey && current.kind === 'ready'
        ? { ...current, steps: orderedSteps(steps) }
        : current,
    );

  const stepList = (steps: BrewDayStep[], moves?: (step: BrewDayStep) => ReactNode) => (
    <List ordered>
      {steps.map((step) => {
        return (
          <ListItem
            key={step.id}
            data-status={step.status}
            aria-current={step.id === focusedStep?.id ? 'step' : undefined}
          >
            <div className="brew-day__step">
              <div className="brew-day__step-copy">
                <span className="brew-day__step-name">{batchStepName(step)}</span>
                {step.plan_position === null && (
                  <StatusBadge tone="neutral" label={stepEditText().added} />
                )}
                <StatusBadge
                  tone={statusTone(step.status)}
                  label={labels.statuses[step.status as StepStatus] ?? labels.unknownStatus}
                />
              </div>
              <DescList className="brew-day__times">
                {actualTime(labels.actualStart, step.actual_start_at, locale)}
                {actualTime(labels.actualEnd, step.actual_end_at, locale)}
              </DescList>
              {moves?.(step)}
            </div>
          </ListItem>
        );
      })}
    </List>
  );

  return (
    <section className="brew-day" aria-labelledby={titleId}>
      <header className="brew-day__header">
        <Heading level={1} id={titleId}>
          {labels.title}
        </Heading>
      </header>

      {!currentPage && <StateView kind="loading" title={labels.loading} />}
      {currentPage?.kind === 'error' && (
        <StateView kind="error" title={labels.loadError} action={retryButton(retryLoad)} />
      )}

      {readyPage && (
        <>
          {actionDenied && <Callout tone="warning" title={labels.readOnly} />}
          {notice?.key === screenKey && notice.kind === 'stale' && (
            <Callout tone="warning" title={labels.staleAction} action={retryButton(retryLoad)} />
          )}
          {notice?.key === screenKey && notice.kind === 'error' && (
            <Callout
              tone="error"
              title={labels.actionError}
              action={
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    if (!notice.step || !notice.action) return;
                    void writeStep(notice.step, notice.action);
                  }}
                >
                  {labels.retry}
                </Button>
              }
            />
          )}
          {!canRecord && <p className="brew-day__readonly">{labels.readOnly}</p>}
          {readyPage.package && (
            <p className="brew-day__package">
              {labels.packageCreated(readyPage.package.content_version)}{' '}
              <time dateTime={readyPage.package.created_at}>
                {formatTime(readyPage.package.created_at, locale)}
              </time>
            </p>
          )}
          {readyPage.packageError && (
            <Callout tone="error" title={labels.packageError} action={retryButton(retryLoad)} />
          )}

          {readyPage.steps.length === 0 ? (
            <StateView kind="empty" title={labels.empty} />
          ) : (
            <div className="brew-day__content">
              <section className="brew-day__active" aria-labelledby={activeTitleId}>
                <Heading level={2} id={activeTitleId}>
                  {labels.activeStep}
                </Heading>
                {focusedStep && (
                  <>
                    <Heading level={3}>{batchStepName(focusedStep)}</Heading>
                    <StatusBadge
                      tone={statusTone(focusedStep.status)}
                      label={
                        labels.statuses[focusedStep.status as StepStatus] ?? labels.unknownStatus
                      }
                    />
                    <DescList className="brew-day__times">
                      {actualTime(labels.actualStart, focusedStep.actual_start_at, locale)}
                      {actualTime(labels.actualEnd, focusedStep.actual_end_at, locale)}
                    </DescList>
                    {focusedAction && canWrite && (
                      <Button
                        variant="primary"
                        type="button"
                        isDisabled={pendingAction?.generation === screenGeneration}
                        aria-busy={
                          pendingAction?.generation === screenGeneration &&
                          pendingAction.stepId === focusedStep.id
                        }
                        onClick={() => void writeStep(focusedStep, focusedAction)}
                      >
                        {focusedAction === 'start' ? labels.start : labels.finish}
                      </Button>
                    )}
                    {canWrite && stepExtra?.(focusedStep)}
                  </>
                )}
              </section>

              <section className="brew-day__step-list" aria-label={labels.steps}>
                {canWrite ? (
                  <StepEditor
                    workspaceId={workspaceId}
                    batchId={batchId}
                    steps={readyPage.steps}
                    activeStepId={focusedStep?.id}
                    onSteps={setSteps}
                    onBusy={onEditBusy}
                  >
                    {(moves) => stepList(readyPage.steps, moves)}
                  </StepEditor>
                ) : (
                  stepList(readyPage.steps)
                )}
              </section>
            </div>
          )}
        </>
      )}
    </section>
  );
}
