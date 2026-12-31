import { useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  Button,
  Callout,
  DataTable,
  RadioGroup,
  StateView,
  StatusBadge,
  TextField,
} from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import { newUuid } from '../../api/client';
import { createCipRun } from './api';
import { CipStepsField } from './CipStepsField';
import { stepValid, type CipStepRow } from './cipSteps';
import type { CipRun, CipRunBody } from './api';
import { unanswered } from './unanswered';
import './E22Screen.css';
import { DescList, Detail, Form, Heading, List, ListItem, Term } from '../../kit/Elements/Elements';

export interface E22CipStep {
  id: string;
  name: string;
  concentration: string;
  temperature: string;
  duration: string;
}

export interface E22PackageLine {
  id: string;
  format: string;
  count: string;
  volume: string;
}

export interface E22Fact {
  id: string;
  label: string;
  value: string;
  tone?: StatusTone;
}

export interface E22CipRecord {
  subtitle: string;
  steps: E22CipStep[];
  facts: E22Fact[];
}

export interface E22PackageRecord {
  subtitle: string;
  lines: E22PackageLine[];
  facts: E22Fact[];
  lotCode: string;
}

export interface E22Text {
  title: string;
  description: string;
  cipTitle: string;
  packageTitle: string;
  cipTableLabel: string;
  packageTableLabel: string;
  stepColumn: string;
  concentrationColumn: string;
  temperatureColumn: string;
  durationColumn: string;
  formatColumn: string;
  countColumn: string;
  volumeColumn: string;
  cipEmptyTitle: string;
  cipEmptyDescription: string;
  packageEmptyTitle: string;
  packageEmptyDescription: string;
  lotLabel: string;
  labelInfoAction: string;
  printAction: string;
  cleanTankTitle: string;
  cleanTankNote: string;
  loadingTitle: string;
  loadingDescription: string;
  errorTitle: string;
  errorDescription: string;
  retryAction: string;
  permissionTitle: string;
  permissionDescription: string;
  cipProgramLabel: string;
  cipResultLabel: string;
  cipResultPass: string;
  cipResultFail: string;
  cipStartedAtLabel: string;
  cipEndedAtLabel: string;
  cipSubmitAction: string;
  cipRequiredError: string;
  cipEndBeforeStartError: string;
}

export interface E22CipTarget {
  /** The vessel or container that the new CIP run targets. */
  kind: string;
  /** The identifier of that target. */
  id: string;
}

export interface E22ScreenProps {
  text: E22Text;
  state: 'ready' | 'loading' | 'error' | 'permission';
  cip?: E22CipRecord | null;
  packaging?: E22PackageRecord | null;
  onRetry?: () => void;
  onLotCodeChange?: (value: string) => void;
  onLabelInfo?: () => void;
  onPrint?: () => void;
  /** Workspace that receives the new CIP run. The CIP form shows when this is set. */
  workspaceId?: string;
  /** The vessel or container of the new CIP run. The CIP form shows when this is set. */
  cipTarget?: E22CipTarget;
  /** Called after the server stored a CIP run. */
  onCipRunCreated?: (run: CipRun) => void;
  /** The form of a new packaging run. It shows under the packaging record. */
  packagingForm?: ReactNode;
}

function parseNullableNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function Facts({ facts }: { facts: E22Fact[] }): ReactNode {
  return (
    <DescList className="e22-facts">
      {facts.map((fact) => (
        <div key={fact.id} className="e22-fact">
          <Term>{fact.label}</Term>
          <Detail>
            {fact.tone ? <StatusBadge tone={fact.tone} label={fact.value} /> : fact.value}
          </Detail>
        </div>
      ))}
    </DescList>
  );
}

export function E22Screen(props: E22ScreenProps) {
  const {
    text,
    state,
    cip,
    packaging,
    onRetry,
    onLotCodeChange,
    onLabelInfo,
    onPrint,
    workspaceId,
    cipTarget,
    onCipRunCreated,
    packagingForm,
  } = props;

  const [program, setProgram] = useState('');
  const [result, setResult] = useState('');
  const [startedAt, setStartedAt] = useState('');
  const [endedAt, setEndedAt] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [concentration, setConcentration] = useState('');
  const [temperature, setTemperature] = useState('');
  const [stepRows, setStepRows] = useState<CipStepRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);
  const [createdRuns, setCreatedRuns] = useState<CipRun[]>([]);
  // The CIP request that has no final answer yet, with its idempotency key.
  const pending = useRef<{ payload: string; key: string } | null>(null);

  const header = <PageHeader title={text.title} description={text.description} />;

  if (state === 'loading') {
    return (
      <div className="e22-screen">
        {header}
        <StateView kind="loading" title={text.loadingTitle} description={text.loadingDescription} />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="e22-screen">
        {header}
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={onRetry ? <Button onPress={onRetry}>{text.retryAction}</Button> : undefined}
        />
      </div>
    );
  }
  if (state === 'permission') {
    return (
      <div className="e22-screen">
        {header}
        <Callout tone="warning" title={text.permissionTitle}>
          {text.permissionDescription}
        </Callout>
      </div>
    );
  }

  const programMissing = program.trim() === '';
  const resultMissing = result !== 'pass' && result !== 'fail';
  const startMissing = startedAt === '' || Number.isNaN(new Date(startedAt).getTime());
  const endMissing = endedAt === '' || Number.isNaN(new Date(endedAt).getTime());
  const endBeforeStart =
    !startMissing && !endMissing && new Date(endedAt).getTime() < new Date(startedAt).getTime();
  const cipFormValid =
    !programMissing &&
    !resultMissing &&
    !startMissing &&
    !endMissing &&
    !endBeforeStart &&
    stepRows.every((row) => stepValid(row, startedAt, endedAt));

  async function handleRecordCip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceId || !cipTarget || submitting) {
      return;
    }
    if (!cipFormValid) {
      setShowErrors(true);
      return;
    }
    setSubmitFailed(false);
    setSubmitting(true);
    try {
      const body: CipRunBody = {
        program: program.trim(),
        concentration: parseNullableNumber(concentration),
        temperature: parseNullableNumber(temperature),
        target_kind: cipTarget.kind,
        target_ids: [cipTarget.id],
        started_at: new Date(startedAt).toISOString(),
        ended_at: new Date(endedAt).toISOString(),
        result,
        ...(stepRows.length > 0
          ? {
              steps: stepRows.map((row) => ({
                kind: row.kind,
                started_at: new Date(row.startedAt).toISOString(),
                ended_at: new Date(row.endedAt).toISOString(),
                temperature: parseNullableNumber(row.temperature),
                concentration: parseNullableNumber(row.concentration),
              })),
            }
          : {}),
      };
      const payload = JSON.stringify(body);
      if (pending.current?.payload !== payload) pending.current = { payload, key: newUuid() };
      const run = await createCipRun(workspaceId, body, { idempotencyKey: pending.current.key });
      pending.current = null;
      setCreatedRuns((previous) => [run, ...previous]);
      setProgram('');
      setResult('');
      setStartedAt('');
      setEndedAt('');
      setShowErrors(false);
      setConcentration('');
      setTemperature('');
      setStepRows([]);
      onCipRunCreated?.(run);
    } catch (error) {
      if (!unanswered(error)) pending.current = null;
      setSubmitFailed(true);
    } finally {
      setSubmitting(false);
    }
  }

  const showCipForm = Boolean(workspaceId && cipTarget);

  const cipColumns: DataTableColumn<E22CipStep>[] = [
    { id: 'name', header: text.stepColumn, isRowHeader: true, render: (r) => r.name },
    { id: 'conc', header: text.concentrationColumn, numeric: true, render: (r) => r.concentration },
    { id: 'temp', header: text.temperatureColumn, numeric: true, render: (r) => r.temperature },
    { id: 'dur', header: text.durationColumn, numeric: true, render: (r) => r.duration },
  ];
  const packageColumns: DataTableColumn<E22PackageLine>[] = [
    { id: 'format', header: text.formatColumn, isRowHeader: true, render: (r) => r.format },
    { id: 'count', header: text.countColumn, numeric: true, render: (r) => r.count },
    { id: 'volume', header: text.volumeColumn, numeric: true, render: (r) => r.volume },
  ];

  return (
    <div className="e22-screen">
      {header}
      <div className="e22-grid">
        <section className="e22-panel" aria-labelledby="e22-cip-title">
          {cip?.subtitle && <p className="e22-subtitle">{cip.subtitle}</p>}
          <Heading level={2} id="e22-cip-title" className="e22-panel-title">
            {text.cipTitle}
          </Heading>
          <DataTable
            aria-label={text.cipTableLabel}
            columns={cipColumns}
            rows={cip?.steps ?? []}
            emptyState={
              <StateView
                kind="empty"
                title={text.cipEmptyTitle}
                description={text.cipEmptyDescription}
              />
            }
          />
          {cip && cip.steps.length > 0 && <Facts facts={cip.facts} />}
          {showCipForm ? (
            <Form className="e22-cip-form" onSubmit={handleRecordCip}>
              <Heading level={3} className="e22-panel-title">
                {text.cleanTankTitle}
              </Heading>
              <TextField
                label={text.cipProgramLabel}
                value={program}
                onChange={(value) => setProgram(value)}
                isInvalid={showErrors && programMissing}
                errorMessage={text.cipRequiredError}
              />
              <RadioGroup
                label={text.cipResultLabel}
                value={result}
                onChange={(value) => setResult(value)}
                isInvalid={showErrors && resultMissing}
                errorMessage={text.cipRequiredError}
                options={[
                  { label: text.cipResultPass, value: 'pass' },
                  { label: text.cipResultFail, value: 'fail' },
                ]}
              />
              <TextField
                label={text.cipStartedAtLabel}
                type="datetime-local"
                value={startedAt}
                onChange={(value) => setStartedAt(value)}
                isInvalid={showErrors && startMissing}
                errorMessage={text.cipRequiredError}
              />
              <TextField
                label={text.cipEndedAtLabel}
                type="datetime-local"
                value={endedAt}
                onChange={(value) => setEndedAt(value)}
                isInvalid={showErrors && (endMissing || endBeforeStart)}
                errorMessage={endMissing ? text.cipRequiredError : text.cipEndBeforeStartError}
              />
              <TextField
                label={text.concentrationColumn}
                value={concentration}
                onChange={(value) => setConcentration(value)}
              />
              <TextField
                label={text.temperatureColumn}
                value={temperature}
                onChange={(value) => setTemperature(value)}
              />
              <CipStepsField
                rows={stepRows}
                onChange={setStepRows}
                showErrors={showErrors}
                runStart={startedAt}
                runEnd={endedAt}
              />
              <Button type="submit" isDisabled={submitting}>
                {text.cipSubmitAction}
              </Button>
            </Form>
          ) : (
            <Callout tone="info" title={text.cleanTankTitle}>
              {text.cleanTankNote}
            </Callout>
          )}
          {submitFailed && (
            <Callout tone="warning" title={text.errorTitle}>
              {text.errorDescription}
            </Callout>
          )}
          {createdRuns.length > 0 && (
            <List className="e22-cip-runs">
              {createdRuns.map((run) => (
                <ListItem key={run.id} className="e22-cip-run">
                  <span>{run.program}</span>
                  <StatusBadge
                    tone={run.result === 'pass' ? 'success' : 'error'}
                    label={run.result === 'pass' ? text.cipResultPass : text.cipResultFail}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </section>
        <section className="e22-panel" aria-labelledby="e22-package-title">
          {packaging?.subtitle && <p className="e22-subtitle">{packaging.subtitle}</p>}
          <Heading level={2} id="e22-package-title" className="e22-panel-title">
            {text.packageTitle}
          </Heading>
          <DataTable
            aria-label={text.packageTableLabel}
            columns={packageColumns}
            rows={packaging?.lines ?? []}
            emptyState={
              <StateView
                kind="empty"
                title={text.packageEmptyTitle}
                description={text.packageEmptyDescription}
              />
            }
          />
          {packaging && packaging.lines.length > 0 && (
            <>
              {(packaging.lotCode !== '' || onLotCodeChange) && (
                <TextField
                  label={text.lotLabel}
                  value={packaging.lotCode}
                  onChange={onLotCodeChange}
                  isReadOnly={!onLotCodeChange}
                />
              )}
              <Facts facts={packaging.facts} />
              {(onLabelInfo || onPrint) && (
                <div className="e22-actions">
                  <Button variant="secondary" size="sm" onPress={onLabelInfo}>
                    {text.labelInfoAction}
                  </Button>
                  <Button variant="secondary" size="sm" onPress={onPrint}>
                    {text.printAction}
                  </Button>
                </div>
              )}
            </>
          )}
          {packagingForm}
        </section>
      </div>
    </div>
  );
}
