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
  error: string;
  retry: string;
  queryTooLong: string;
}

export interface SearchScreenProps {
  workspaceId: string;
  labels: SearchLabels;
  onSelect: (hit: SearchHit) => void;
}

type SearchState =
  | { key: string; kind: 'ready'; items: SearchHit[] }
  | { key: string; kind: 'error' };

export default function SearchScreen({ workspaceId, labels, onSelect }: SearchScreenProps) {
  const queryId = useId();
  const categoryId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchType | 'all'>('all');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SearchState | null>(null);
  const text = query.trim();
  const tooLong = Array.from(text).length > 200;
  const key = JSON.stringify([workspaceId, text, category, attempt]);

  useEffect(() => {
    if (!workspaceId || !text || tooLong) return;
    const controller = new AbortController();
    searchWorkspace(workspaceId, text, category, controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setState({ key, kind: 'ready', items });
      },
      () => {
        if (!controller.signal.aborted) setState({ key, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, text, tooLong, category, key]);

  const current = state?.key === key ? state : null;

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
      {text && !tooLong && workspaceId && !current && (
        <StateView kind="loading" title={labels.loading} />
      )}
      {text && !tooLong && workspaceId && current?.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <button type="button" onClick={() => setAttempt((value) => value + 1)}>
              {labels.retry}
            </button>
          }
        />
      )}
      {text && !tooLong && workspaceId && current?.kind === 'ready' &&
        (current.items.length === 0 ? (
          <StateView kind="empty" title={labels.empty} />
        ) : (
          <div className="workspace-search__groups">
            {searchTypes.map((type) => {
              const items = current.items.filter((item) => item.type === type);
              return items.length ? (
                <section key={type} aria-label={labels.categories[type]}>
                  <h2>{labels.categories[type]}</h2>
                  <ul>
                    {items.map((item) => (
                      <li key={item.id}>
                        <button type="button" onClick={() => onSelect(item)}>
                          <span>{item.title}</span>
                          {item.subtitle && <span>{item.subtitle}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null;
            })}
          </div>
        ))}
    </section>
  );
}
