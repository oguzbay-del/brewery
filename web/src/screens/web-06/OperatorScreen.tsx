import { useEffect, useState } from 'react';
import { formatDay } from '../../i18n/dates';
import { resolveLocale } from '../../i18n/catalog';
import { listBatches, type Batch } from './api';
import { ApiState } from './ApiState';
import { formatLitres, web06Text } from './text';
import './web06.css';
import { Heading, List, ListItem } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: Batch[]; cursor: string | null };

const activeStages = ['brewing', 'fermenting', 'conditioning', 'packaging', 'planned'] as const;

export interface OperatorScreenProps {
  workspaceId: string;
  onOpenBatch?: (batchId: string) => void;
}

export function OperatorScreen({ workspaceId, onOpenBatch }: OperatorScreenProps) {
  const strings = web06Text();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listBatches(workspaceId, null, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setState({ kind: 'ready', items: page.items, cursor: page.next_cursor ?? null });
      },
      () => !controller.signal.aborted && setState({ kind: 'error' }),
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  const loadMore = async (): Promise<void> => {
    if (state.kind !== 'ready' || !state.cursor) return;
    setLoadingMore(true);
    try {
      const page = await listBatches(workspaceId, state.cursor);
      const unique = new Map([...state.items, ...page.items].map((item) => [item.id, item]));
      setState({
        kind: 'ready',
        items: [...unique.values()],
        cursor: page.next_cursor === state.cursor ? null : (page.next_cursor ?? null),
      });
    } catch {
      setState({ kind: 'error' });
    } finally {
      setLoadingMore(false);
    }
  };

  const stageLabels: Record<string, string> = {
    planned: strings.planned,
    brewing: strings.brewing,
    fermenting: strings.fermentation,
    conditioning: strings.conditioning,
    packaging: strings.packaging,
    completed: strings.completed,
    cancelled: strings.cancelled,
  };
  const active =
    state.kind === 'ready'
      ? state.items
          .filter((item) => activeStages.includes(item.stage as (typeof activeStages)[number]))
          .sort((left, right) => {
            const leftStage = activeStages.indexOf(left.stage as (typeof activeStages)[number]);
            const rightStage = activeStages.indexOf(right.stage as (typeof activeStages)[number]);
            return leftStage - rightStage || left.code.localeCompare(right.code);
          })
      : [];

  return (
    <section className="web06-screen" aria-labelledby="operator-heading">
      <header className="web06-screen__header">
        <Heading level={1} id="operator-heading">
          {strings.operator}
        </Heading>
        <p>{strings.operatorBody}</p>
      </header>
      {state.kind !== 'ready' ? (
        <ApiState kind={state.kind} onRetry={() => setReload((value) => value + 1)} />
      ) : (
        <>
          {active.length === 0 ? (
            <ApiState kind="empty" />
          ) : (
            <List className="web06-grid web06-list">
              {active.map((batch) => (
                <ListItem key={batch.id}>
                  <div className="web06-meta">
                    <span>{stageLabels[batch.stage] ?? batch.stage}</span>
                    <span>{batch.code}</span>
                    {batch.planned_date && (
                      <span>{formatDay(batch.planned_date, resolveLocale())}</span>
                    )}
                  </div>
                  <strong>{batch.name}</strong>
                  {typeof batch.target_volume_l === 'number' && (
                    <span>{formatLitres(batch.target_volume_l)}</span>
                  )}
                  {onOpenBatch && (
                    <Button variant="secondary" type="button" onClick={() => onOpenBatch(batch.id)}>
                      {strings.openBatch}
                    </Button>
                  )}
                </ListItem>
              ))}
            </List>
          )}
          {state.cursor && (
            <Button
              variant="secondary"
              type="button"
              isDisabled={loadingMore}
              onClick={() => void loadMore()}
            >
              {strings.loadMore}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
