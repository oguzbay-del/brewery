import type { BatchSummaryData } from './api';
import type { BatchText } from './text';

interface Props {
  summary: BatchSummaryData;
  strings: BatchText;
  onClose: () => void;
}

function numberValue(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '–';
}

export default function BatchSummary({ summary, strings, onClose }: Props) {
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
    </aside>
  );
}
