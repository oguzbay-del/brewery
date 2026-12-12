import type { BatchSummaryData } from './api';
import { batchSummaryLabels, type BatchSummaryBaseLabels } from './text';

interface Props {
  summary: BatchSummaryData;
  strings: BatchSummaryBaseLabels;
  onClose: () => void;
}

function numberValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '–';
}

function cellValue(value: number | null, fallback: string): string {
  return value === null ? fallback : String(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function toBatchStepActuals(summary: BatchSummaryData) {
  return (summary.steps?.items ?? []).map((step, index) => ({
    id: typeof step.id === 'string' && step.id.length > 0 ? step.id : String(index),
    name: typeof step.name === 'string' && step.name.length > 0 ? step.name : `#${index + 1}`,
    planned: finiteNumber(step.planned_seconds),
    actual: finiteNumber(step.actual_seconds),
  }));
}

export default function BatchSummary({ summary, strings, onClose }: Props) {
  const labels = batchSummaryLabels(strings);
  const steps = toBatchStepActuals(summary);

  return (
    <aside className="batches__summary" aria-label={labels.summary}>
      <div className="batches__summary-header">
        <h2>{labels.summary}</h2>
        <button type="button" onClick={onClose}>
          {labels.close}
        </button>
      </div>
      <dl>
        <dt>{labels.plannedVolume}</dt>
        <dd>{numberValue(summary.plan?.volume_l)}</dd>
        <dt>{labels.actualVolume}</dt>
        <dd>{numberValue(summary.actual?.volume_l)}</dd>
        <dt>{labels.stepsDone}</dt>
        <dd>{summary.steps ? `${summary.steps.done} / ${summary.steps.total}` : '0 / 0'}</dd>
      </dl>
      <table className="batches__summary-table">
        <caption>{labels.planVersusActual}</caption>
        <thead>
          <tr>
            <th scope="col">{labels.stepColumn}</th>
            <th scope="col">{labels.plannedColumn}</th>
            <th scope="col">{labels.actualColumn}</th>
          </tr>
        </thead>
        <tbody>
          {steps.length === 0 ? (
            <tr>
              <td colSpan={3}>{labels.noStepData}</td>
            </tr>
          ) : (
            steps.map((step) => (
              <tr key={step.id}>
                <th scope="row">{step.name}</th>
                <td>{cellValue(step.planned, '–')}</td>
                <td>{cellValue(step.actual, labels.notRecorded)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </aside>
  );
}
