import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { StateView } from '../kit';
import { searchTypes, searchWorkspace, type SearchHit, type SearchType } from './api';
import './search.css';

const SEARCH_DEBOUNCE_MS = 250;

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
  forbidden: string;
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
  | { key: string; kind: 'error'; forbidden: boolean };

export default function SearchScreen({ workspaceId, labels, onSelect }: SearchScreenProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const resultButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SearchType | 'all'>('all');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<SearchState | null>(null);
  const text = query.trim();
  const tooLong = Array.from(text).length > 200;
  const key = JSON.stringify([workspaceId, text, category, attempt]);
  const [previousKey, setPreviousKey] = useState(key);

  if (previousKey !== key) {
    setPreviousKey(key);
    setState(null);
  }

  useEffect(() => {
    if (!workspaceId || !text || tooLong) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchWorkspace(workspaceId, text, category, controller.signal).then(
        ({ items }) => {
          if (!controller.signal.aborted) setState({ key, kind: 'ready', items });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setState({
              key,
              kind: 'error',
              forbidden: error instanceof ApiError && error.status === 403,
            });
          }
        },
      );
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [category, key, text, tooLong, workspaceId]);

  const current = previousKey === key && state?.key === key ? state : null;
  const items =
    current?.kind === 'ready'
      ? searchTypes.flatMap((type) => current.items.filter((item) => item.type === type))
      : [];
  const resultId = `${id}-results`;

  function focusResult(index: number) {
    if (items.length === 0) return;
    const next = (index + items.length) % items.length;
    resultButtons.current[next]?.focus();
  }

  function retry() {
    input.current?.focus();
    setAttempt((value) => value + 1);
  }

  return (
    <section className="workspace-search" aria-labelledby={`${id}-title`}>
      <h1 id={`${id}-title`}>{labels.title}</h1>
      <div className="workspace-search__controls">
        <label htmlFor={`${id}-query`}>{labels.query}</label>
        <input
          ref={input}
          id={`${id}-query`}
          type="search"
          value={query}
          aria-invalid={tooLong}
          aria-describedby={tooLong ? `${id}-query-error` : undefined}
          aria-controls={items.length > 0 ? resultId : undefined}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' && items.length > 0) {
              event.preventDefault();
              focusResult(0);
            } else if (event.key === 'ArrowUp' && items.length > 0) {
              event.preventDefault();
              focusResult(items.length - 1);
            }
          }}
        />
        {tooLong && (
          <p id={`${id}-query-error`} role="alert">
            {labels.queryTooLong}
          </p>
        )}
        <label htmlFor={`${id}-category`}>{labels.category}</label>
        <select
          id={`${id}-category`}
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
      {text && tooLong === false && workspaceId && (
        <>
          <div role="status" aria-live="polite">
            {current?.kind === 'ready' && items.length > 0
              ? `${labels.results}: ${items.length}`
              : null}
          </div>
          {!current && <StateView kind="loading" title={labels.loading} />}
          {current?.kind === 'error' && (
            <StateView
              kind="error"
              title={current.forbidden ? labels.forbidden : labels.error}
              action={
                current.forbidden ? undefined : (
                  <button type="button" onClick={retry}>
                    {labels.retry}
                  </button>
                )
              }
            />
          )}
          {current?.kind === 'ready' &&
            (items.length === 0 ? (
              <StateView kind="empty" title={labels.empty} />
            ) : (
              <div id={resultId} className="workspace-search__groups">
                {searchTypes.map((type) => {
                  const groupedItems = items.filter((item) => item.type === type);
                  return groupedItems.length ? (
                    <section key={type} aria-label={labels.categories[type]}>
                      <h2>{labels.categories[type]}</h2>
                      <ul>
                        {groupedItems.map((item) => {
                          const index = items.indexOf(item);
                          return (
                            <li key={`${item.type}-${item.id}`}>
                              <button
                                ref={(node) => {
                                  resultButtons.current[index] = node;
                                }}
                                type="button"
                                onClick={() => onSelect(item)}
                                onKeyDown={(event) => {
                                  if (event.key === 'ArrowDown') {
                                    event.preventDefault();
                                    focusResult(index + 1);
                                  } else if (event.key === 'ArrowUp') {
                                    event.preventDefault();
                                    if (index === 0) input.current?.focus();
                                    else focusResult(index - 1);
                                  } else if (event.key === 'Escape') {
                                    event.preventDefault();
                                    input.current?.focus();
                                  } else if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    onSelect(item);
                                  }
                                }}
                              >
                                <span>{item.title}</span>
                                {item.subtitle && (
                                  <>
                                    {' '}
                                    <span>{item.subtitle}</span>
                                  </>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null;
                })}
              </div>
            ))}
        </>
      )}
    </section>
  );
}
