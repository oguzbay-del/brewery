import { useEffect, useState } from 'react';
import { ApiError } from '../api/errors';
import { listShoppingItems, type ShoppingPage } from './shoppingListApi';

export interface ShoppingListLabels {
  title: string;
  unavailable: string;
  loading: string;
  empty: string;
  error: string;
  denied: string;
  retry: string;
  next: string;
  previous: string;
  checked: string;
  unchecked: string;
}

type Result = { key: string; page: ShoppingPage } | { key: string; error: 'error' | 'denied' };

function ShoppingListContent({
  workspaceId,
  labels,
}: {
  workspaceId: string;
  labels: ShoppingListLabels;
}) {
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const key = JSON.stringify([workspaceId, cursor, attempt]);
  useEffect(() => {
    const controller = new AbortController();
    listShoppingItems(workspaceId, cursor, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setResult({ key, page });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            error: error instanceof ApiError && error.status === 403 ? 'denied' : 'error',
          });
      },
    );
    return () => controller.abort();
  }, [workspaceId, cursor, key]);
  const current = result?.key === key ? result : null;
  const next = current && 'page' in current ? current.page.next_cursor : null;
  const safeNext = next && next !== cursor && !history.includes(next) ? next : null;
  return (
    <section aria-label={labels.title}>
      <h2>{labels.title}</h2>
      {!current ? (
        <p role="status">{labels.loading}</p>
      ) : 'error' in current ? (
        <div role="alert">
          {labels[current.error]}{' '}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {labels.retry}
          </button>
        </div>
      ) : (
        <>
          {current.page.items.length === 0 ? (
            <p>{labels.empty}</p>
          ) : (
            <ul>
              {current.page.items.map((item) => (
                <li key={item.id}>
                  {item.ingredient_name}: {item.quantity} {item.unit} —{' '}
                  {item.checked ? labels.checked : labels.unchecked}
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            disabled={history.length === 0}
            onClick={() => {
              setCursor(history[history.length - 1]);
              setHistory(history.slice(0, -1));
            }}
          >
            {labels.previous}
          </button>
          <button
            type="button"
            disabled={!safeNext}
            onClick={() => {
              if (safeNext) {
                setHistory([...history, cursor]);
                setCursor(safeNext);
              }
            }}
          >
            {labels.next}
          </button>
        </>
      )}
    </section>
  );
}

export function ShoppingList({
  workspaceId,
  canRead,
  labels,
}: {
  workspaceId: string | null;
  canRead: boolean;
  labels: ShoppingListLabels;
}) {
  if (!workspaceId || !canRead) return <p>{labels.unavailable}</p>;
  return <ShoppingListContent key={workspaceId} workspaceId={workspaceId} labels={labels} />;
}
