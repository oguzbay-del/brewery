import { toBatchStepActuals, type BatchSummaryData } from './api';
import type { BatchSummaryLabels } from './text';

interface Props {
  summary: BatchSummaryData;
  strings: BatchSummaryLabels;
  onClose: () => void;
}

function numberValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '–';
}

function cellValue(value: number | null, fallback: string): string {
  return value === null ? fallback : String(value);
}

export default function BatchSummary({ summary, strings, onClose }: Props) {
  const steps = toBatchStepActuals(summary);

  return (
    <aside className="batches__summary" aria-label={strings.summary}>
      <div className="batches__summary-header">
        <h2>{strings.summary}</h2>
        <button type="button" onClick={onClose}>
          {strings.close}
        </button>
      </div>
      <dl>
        <dt>{strings.plannedVolume}</dt>
        <dd>{numberValue(summary.plan?.volume_l)}</dd>
        <dt>{strings.actualVolume}</dt>
        <dd>{numberValue(summary.actual?.volume_l)}</dd>
        <dt>{strings.stepsDone}</dt>
        <dd>{summary.steps ? `${summary.steps.done} / ${summary.steps.total}` : '0 / 0'}</dd>
      </dl>
      <table className="batches__summary-table">
        <caption>{strings.planVersusActual}</caption>
        <thead>
          <tr>
            <th scope="col">{strings.stepColumn}</th>
            <th scope="col">{strings.plannedColumn}</th>
            <th scope="col">{strings.actualColumn}</th>
          </tr>
        </thead>
        <tbody>
          {steps.length === 0 ? (
            <tr>
              <td colSpan={3}>{strings.noStepData}</td>
            </tr>
          ) : (
            steps.map((step) => (
              <tr key={step.id}>
                <th scope="row">{step.name}</th>
                <td>{cellValue(step.planned, '–')}</td>
                <td>{cellValue(step.actual, strings.notRecorded)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </aside>
  );
}
