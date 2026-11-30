import { useEffect, useRef, useState } from 'react';
import { getBatchSummary, type Batch, type BatchSummaryData } from './api';
import type { BatchText } from './text';

interface Props {
  workspaceId: string;
  batch: Batch;
  strings: BatchText;
  onClose: () => void;
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; summary: BatchSummaryData };

function value(value: number | null | undefined): string {
  return value == null ? '–' : String(value);
}

export default function BatchSummary({ workspaceId, batch, strings, onClose }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getBatchSummary(workspaceId, batch.id, controller.signal).then(
      (summary) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', summary });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batch.id, reload]);

  return (
    <aside className="batches__summary" aria-label={strings.summary}>
      <div className="batches__summary-header">
        <h2 ref={heading} tabIndex={-1}>
          {strings.summary}: {batch.name}
        </h2>
        <button type="button" onClick={onClose}>
          {strings.close}
        </button>
      </div>
      {state.kind === 'loading' && <p role="status">{strings.summaryLoading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.summaryError}</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              setReload((v) => v + 1);
            }}
          >
            {strings.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          <div className="batches__table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{strings.metric}</th>
                  <th scope="col">{strings.plan}</th>
                  <th scope="col">{strings.actual}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['volume_l', strings.volume],
                    ['og_sg', strings.og],
                    ['fg_sg', strings.fg],
                    ['abv_pct', strings.abv],
                    ['ibu', strings.ibu],
                    ['color_srm', strings.color],
                  ] as const
                ).map(([field, label]) => (
                  <tr key={field}>
                    <th scope="row">{label}</th>
                    <td>{value(state.summary.plan[field])}</td>
                    <td>
                      {value(
                        field === 'ibu' || field === 'color_srm'
                          ? null
                          : state.summary.actual[field],
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            {strings.stepsDone}: {state.summary.steps.done} / {state.summary.steps.total}
          </p>
        </>
      )}
    </aside>
  );
}
