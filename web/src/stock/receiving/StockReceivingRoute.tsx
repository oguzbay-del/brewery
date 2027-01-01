import { useEffect, useState } from 'react';
import { stockReceivingLabels } from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import { listIngredients } from '../../inventory/api';
import { Button, StateView } from '../../kit';
import StockReceiving, { type StockIngredientOption } from './StockReceiving';

export interface StockReceivingRouteProps {
  workspaceId: string;
  canWrite: boolean;
  /** Permission `stock.move` with a writable stock module: shows the correction form. */
  canCorrect?: boolean;
  /** The lot that the correction form selects first. */
  correctionLotId?: string;
  onSaved: () => void;
}

/** Reads every ingredient page of the workspace for the receipt form. */
async function loadIngredientOptions(
  workspaceId: string,
  signal: AbortSignal,
): Promise<StockIngredientOption[]> {
  const options: StockIngredientOption[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await listIngredients(workspaceId, { limit: 200, cursor }, signal);
    options.push(...page.items.map((item) => ({ id: item.id, name: item.name })));
    const next = page.next_cursor ?? undefined;
    if (next !== undefined) {
      if (seenCursors.has(next)) throw new Error('Invalid ingredient cursor');
      seenCursors.add(next);
    }
    cursor = next;
  } while (cursor !== undefined);
  return options;
}

type Load =
  | { key: string; kind: 'ready'; ingredients: StockIngredientOption[] }
  | { key: string; kind: 'error' };

/** E31: loads the ingredient options, then shows the receipt and count forms. */
export default function StockReceivingRoute({
  workspaceId,
  canWrite,
  canCorrect,
  correctionLotId,
  onSaved,
}: StockReceivingRouteProps) {
  const translate = useTranslate();
  const labels = stockReceivingLabels(translate);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const key = JSON.stringify([workspaceId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    loadIngredientOptions(workspaceId, controller.signal).then(
      (ingredients) => {
        if (!controller.signal.aborted) setLoad({ key, kind: 'ready', ingredients });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ key, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, key]);

  const current = load?.key === key ? load : null;
  if (!current) return <StateView kind="loading" title={labels.loading} />;
  if (current.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={labels.loadError}
        action={
          <Button variant="secondary" onPress={() => setAttempt((value) => value + 1)}>
            {labels.retry}
          </Button>
        }
      />
    );
  }
  return (
    <StockReceiving
      workspaceId={workspaceId}
      canWrite={canWrite}
      canCorrect={canCorrect}
      correctionLotId={correctionLotId}
      ingredients={current.ingredients}
      labels={labels}
      onSaved={onSaved}
      // A stale workspace needs a new session read; a reload picks the workspace again.
      onWorkspaceStale={() => window.location.reload()}
    />
  );
}
