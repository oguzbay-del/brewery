import { useEffect, useId, useState } from 'react';
import { StateView } from '../kit';
import { searchTypes, searchWorkspace, type SearchHit, type SearchType } from './api';
import './search.css';

export interface SearchLabels {
  title: string;
  query: string;
  category: string;
  all: string;
  categories: Record<SearchType, string>;
  initial: string;
  loading: string;
  empty: string;
  results: string;
  error: string;
  retry: string;
  queryTooLong: string;
}

export interface SearchScreenProps {
  workspaceId: string;
  labels: SearchLabels;
  onSelect: (hit: SearchHit) => void;
}

type SearchState = { kind: 'ready'; items: SearchHit[] } | { kind: 'error' };

export default function SearchScreen({ workspaceId, labels, onSelect }: SearchScreenProps) {
  const queryId = useId();
  const categoryId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchType | 'all'>('all');
  const [attempt, setAttempt] = useState(0);
  const text = query.trim();
  const tooLong = Array.from(text).length > 200;
  const key = JSON.stringify([workspaceId, text, category, attempt]);

  return (
    <section className="workspace-search" aria-labelledby={`${queryId}-title`}>
      <h1 id={`${queryId}-title`}>{labels.title}</h1>
      <div className="workspace-search__controls">
        <label htmlFor={queryId}>{labels.query}</label>
        <input
          id={queryId}
          type="search"
          value={query}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? `${queryId}-error` : undefined}
          onChange={(event) => setQuery(event.target.value)}
        />
        {tooLong && (
          <p id={`${queryId}-error`} role="alert">
            {labels.queryTooLong}
          </p>
        )}
        <label htmlFor={categoryId}>{labels.category}</label>
        <select
          id={categoryId}
          value={category}
          onChange={(event) => setCategory(event.target.value as SearchType | 'all')}
        >
          <option value="all">{labels.all}</option>
          {searchTypes.map((type) => (
            <option key={type} value={type}>
              {labels.categories[type]}
            </option>
          ))}
        </select>
      </div>
      {!text && <StateView kind="empty" title={labels.initial} />}
      {text && !tooLong && workspaceId && (
        <SearchResults
          key={key}
          workspaceId={workspaceId}
          query={text}
          category={category}
          labels={labels}
          onSelect={onSelect}
          onRetry={() => setAttempt((value) => value + 1)}
        />
      )}
    </section>
  );
}

interface SearchResultsProps extends SearchScreenProps {
  query: string;
  category: SearchType | 'all';
  onRetry: () => void;
}

function SearchResults({
  workspaceId,
  query,
  category,
  labels,
  onSelect,
  onRetry,
}: SearchResultsProps) {
  const [state, setState] = useState<SearchState | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    searchWorkspace(workspaceId, query, category, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, query, category]);

  return (
    <>
      <div role="status" aria-live="polite">
        {state?.kind === 'ready' &&
          state.items.length > 0 &&
          `${labels.results}: ${state.items.length}`}
      </div>
      {!state && <StateView kind="loading" title={labels.loading} />}
      {state?.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <button type="button" onClick={onRetry}>
              {labels.retry}
            </button>
          }
        />
      )}
      {state?.kind === 'ready' &&
        (state.items.length === 0 ? (
          <StateView kind="empty" title={labels.empty} />
        ) : (
          <div className="workspace-search__groups">
            {searchTypes.map((type) => {
              const items = state.items.filter((item) => item.type === type);
              return items.length ? (
                <section key={type} aria-label={labels.categories[type]}>
                  <h2>{labels.categories[type]}</h2>
                  <ul>
                    {items.map((item) => (
                      <li key={item.id}>
                        <button type="button" onClick={() => onSelect(item)}>
                          <span>{item.title}</span>
                          {item.subtitle && (
                            <>
                              {' '}
                              <span>{item.subtitle}</span>
                            </>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            })}
          </div>
        ))}
    </>
  );
}
