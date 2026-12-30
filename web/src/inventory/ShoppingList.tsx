import { useEffect, useRef, useState } from 'react';
import { formatNumber, withUnit } from '../i18n/numbers';
import { ApiError } from '../api/errors';
import { StatusBadge } from '../kit/StatusBadge/StatusBadge';
import { listShoppingItems, updateShoppingItem, type ShoppingPage } from './shoppingListApi';
import './shoppingList.css';
import { Heading, List, ListItem } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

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
  toggleChecked?: string;
  toggleUnchecked?: string;
  updateError?: string;
}

type Result = { key: string; page: ShoppingPage } | { key: string; error: 'error' | 'denied' };

function ShoppingListContent({
  workspaceId,
  labels,
  canEdit,
}: {
  workspaceId: string;
  labels: ShoppingListLabels;
  canEdit: boolean;
}) {
  const [history, setHistory] = useState<(string | undefined)[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const pendingRef = useRef(new Set<string>());
  const [updateErrorKey, setUpdateErrorKey] = useState<string | null>(null);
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
  async function toggleChecked(itemId: string, checked: boolean, version: number): Promise<void> {
    if (pendingRef.current.has(itemId)) return;
    pendingRef.current.add(itemId);
    setPendingIds((ids) => new Set(ids).add(itemId));
    setUpdateErrorKey(null);
    try {
      const updated = await updateShoppingItem(workspaceId, itemId, checked, version);
      setResult((previous) => {
        if (!previous || previous.key !== key || !('page' in previous)) return previous;
        return {
          ...previous,
          page: {
            ...previous.page,
            items: previous.page.items.map((item) => (item.id === itemId ? updated : item)),
          },
        };
      });
    } catch {
      setUpdateErrorKey(key);
    } finally {
      pendingRef.current.delete(itemId);
      setPendingIds((ids) => {
        const nextIds = new Set(ids);
        nextIds.delete(itemId);
        return nextIds;
      });
    }
  }
  return (
    <section className="shopping-list" aria-label={labels.title}>
      <Heading level={2}>{labels.title}</Heading>
      {!current ? (
        <p role="status">{labels.loading}</p>
      ) : 'error' in current ? (
        <div role="alert">
          {labels[current.error]}{' '}
          <Button
            variant="secondary"
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {labels.retry}
          </Button>
        </div>
      ) : (
        <>
          {updateErrorKey === key && <p role="alert">{labels.updateError ?? labels.error}</p>}
          {current.page.items.length === 0 ? (
            <p>{labels.empty}</p>
          ) : (
            <List>
              {current.page.items.map((item) => (
                <ListItem key={item.id} data-checked={item.checked || undefined}>
                  <span className="shopping-list__item">
                    {item.ingredient_name}: {withUnit(formatNumber(item.quantity), item.unit)}
                  </span>
                  <StatusBadge
                    tone={item.checked ? 'success' : 'neutral'}
                    label={item.checked ? labels.checked : labels.unchecked}
                  />
                  {canEdit && labels.toggleChecked && labels.toggleUnchecked && (
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={pendingIds.has(item.id)}
                      aria-label={`${item.ingredient_name}: ${item.checked ? labels.toggleUnchecked : labels.toggleChecked}`}
                      onClick={() => void toggleChecked(item.id, !item.checked, item.version)}
                    >
                      {item.checked ? labels.toggleUnchecked : labels.toggleChecked}
                    </Button>
                  )}
                </ListItem>
              ))}
            </List>
          )}
          {(history.length > 0 || safeNext) && (
            <div className="shopping-list__pages">
              <Button
                variant="secondary"
                type="button"
                isDisabled={history.length === 0}
                onClick={() => {
                  setCursor(history[history.length - 1]);
                  setHistory(history.slice(0, -1));
                }}
              >
                {labels.previous}
              </Button>
              <Button
                variant="secondary"
                type="button"
                isDisabled={!safeNext}
                onClick={() => {
                  if (safeNext) {
                    setHistory([...history, cursor]);
                    setCursor(safeNext);
                  }
                }}
              >
                {labels.next}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function ShoppingList({
  workspaceId,
  canRead,
  canEdit = false,
  labels,
}: {
  workspaceId: string | null;
  canRead: boolean;
  canEdit?: boolean;
  labels: ShoppingListLabels;
}) {
  if (!workspaceId || !canRead) return <p>{labels.unavailable}</p>;
  return (
    <ShoppingListContent
      key={workspaceId}
      workspaceId={workspaceId}
      labels={labels}
      canEdit={canEdit}
    />
  );
}
