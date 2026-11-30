import { useEffect, useRef, useState } from 'react';
import { listBatches, type Batch, type BatchPage } from './api';
import BatchSummary from './BatchSummary';
import { batchText, type BatchText } from './text';
import './batches.css';

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; page: BatchPage };

export interface BatchListScreenProps {
  workspaceId: string;
}

function BatchResults({
  workspaceId,
  stage,
  query,
  strings,
}: {
  workspaceId: string;
  stage: string;
  query: string;
  strings: BatchText;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState<Batch | null>(null);
  const [moreLoading, setMoreLoading] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const moreRequest = useRef<AbortController | null>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const focusIndex = useRef<number | null>(null);

  useEffect(() => {
    if (focusIndex.current !== null) {
      const buttons = results.current?.querySelectorAll<HTMLButtonElement>('.batches__list button');
      (buttons?.[focusIndex.current] ?? results.current)?.focus();
      focusIndex.current = null;
    }
  }, [state]);

  useEffect(() => {
    const controller = new AbortController();
    listBatches(
      workspaceId,
      { stage: stage || undefined, q: query || undefined },
      controller.signal,
    ).then(
      (page) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', page });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => {
      controller.abort();
      moreRequest.current?.abort();
    };
  }, [workspaceId, stage, query, reload]);

  function loadMore() {
    if (state.kind !== 'ready' || !state.page.next_cursor || moreRequest.current) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setMoreLoading(true);
    setMoreError(false);
    listBatches(
      workspaceId,
      { stage: stage || undefined, q: query || undefined, cursor: state.page.next_cursor },
      controller.signal,
    ).then(
      (page) => {
        if (controller.signal.aborted) return;
        if (document.activeElement === moreButton.current) {
          focusIndex.current = state.page.items.length;
        }
        setState((current) =>
          current.kind === 'ready'
            ? { kind: 'ready', page: { ...page, items: [...current.page.items, ...page.items] } }
            : current,
        );
        moreRequest.current = null;
        setMoreLoading(false);
      },
      () => {
        if (controller.signal.aborted) return;
        moreRequest.current = null;
        setMoreLoading(false);
        setMoreError(true);
      },
    );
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
    <div data-state={state.kind} ref={results} tabIndex={-1}>
      {state.kind === 'loading' && <p role="status">{strings.loading}</p>}
      {state.kind === 'error' && (
        <div role="alert">
          <p>{strings.error}</p>
          <button
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              setReload((value) => value + 1);
            }}
          >
            {strings.retry}
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          {state.page.items.length === 0 ? (
            <p>{strings.empty}</p>
          ) : (
            <ul className="batches__list">
              {state.page.items.map((batch) => (
                <li key={batch.id}>
                  <button
                    type="button"
                    onClick={(event) => {
                      selectedButton.current = event.currentTarget;
                      setSelected(batch);
                    }}
                  >
                    <strong>{batch.name}</strong>
                    <span>{batch.code}</span>
                    <span>{stageLabel[batch.stage] ?? batch.stage}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {moreError && <p role="alert">{strings.moreError}</p>}
          {state.page.next_cursor && (
            <button type="button" ref={moreButton} aria-disabled={moreLoading} onClick={loadMore}>
              {moreLoading ? strings.moreLoading : strings.loadMore}
            </button>
          )}
        </>
      )}
      {selected && (
        <BatchSummary
          key={selected.id}
          workspaceId={workspaceId}
          batch={selected}
          strings={strings}
          onClose={() => {
            setSelected(null);
            selectedButton.current?.focus();
          }}
        />
      )}
    </div>
  );
}

export default function BatchListScreen({ workspaceId }: BatchListScreenProps) {
  const strings = batchText();
  const [stage, setStage] = useState('');
  const [query, setQuery] = useState('');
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
    <section className="batches" data-testid="batch-list-screen">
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
      <BatchResults
        key={JSON.stringify([workspaceId, stage, query])}
        workspaceId={workspaceId}
        stage={stage}
        query={query}
        strings={strings}
      />
    </section>
  );
}
