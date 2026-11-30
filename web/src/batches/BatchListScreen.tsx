import { useEffect, useState } from 'react';
import { getBatchSummary, listBatches, type Batch, type BatchSummaryData } from './api';
import BatchSummary from './BatchSummary';
import { batchText } from './text';
import './batches.css';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: Batch[] };

export interface BatchListScreenProps {
  workspaceId: string;
}

export default function BatchListScreen({ workspaceId }: BatchListScreenProps) {
  const strings = batchText();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [stage, setStage] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<{ batch: Batch; summary: BatchSummaryData } | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    listBatches(
      workspaceId,
      { stage: stage || undefined, q: query || undefined },
      controller.signal,
    ).then(
      (result) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items: result.items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload, stage, query]);

  async function openSummary(batch: Batch) {
    const summary = await getBatchSummary(workspaceId, batch.id);
    setSelected({ batch, summary });
  }

  const stageLabel: Record<string, string> = {
    planned: strings.planned,
    brewing: strings.brewing,
    fermenting: strings.fermenting,
    conditioning: strings.conditioning,
    packaging: strings.packaging,
    completed: strings.completed,
    cancelled: strings.cancelled,
  };

  return (
    <section className="batches" data-testid="batch-list-screen" data-state={state.kind}>
      <header className="batches__header">
        <h1>{strings.title}</h1>
        <label htmlFor="batch-search">{strings.search}</label>
        <input id="batch-search" value={query} onChange={(event) => setQuery(event.target.value)} />
        <label htmlFor="batch-stage">{strings.stage}</label>
        <select id="batch-stage" value={stage} onChange={(event) => setStage(event.target.value)}>
          <option value="">{strings.allStages}</option>
          {Object.keys(stageLabel).map((value) => (
            <option key={value} value={value}>
              {stageLabel[value]}
            </option>
          ))}
        </select>
      </header>
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            {strings.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' &&
        (state.items.length === 0 ? (
          <p>{strings.empty}</p>
        ) : (
          <ul className="batches__list">
            {state.items.map((batch) => (
              <li key={batch.id}>
                <button type="button" onClick={() => void openSummary(batch)}>
                  <strong>{batch.name}</strong>
                  <span>{batch.code}</span>
                  <span>{stageLabel[batch.stage] ?? batch.stage}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      {selected && (
        <BatchSummary
          summary={selected.summary}
          strings={strings}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
