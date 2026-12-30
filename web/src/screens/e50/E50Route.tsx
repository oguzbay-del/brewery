import { useCallback, useMemo, useRef, useState } from 'react';
import { formatDay } from '../../i18n/dates';
import { formatNumber, withUnit } from '../../i18n/numbers';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E50Screen, type E50ScreenState, type E50TraceRow } from './E50Screen';
import { findStockLots, getLotTrace, type RecallContainer, type StockLot } from './api';
import { e50Locale, e50Text, type E50Text } from './text';

export interface E50RouteProps {
  workspaceId: string;
}

type Load =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'notFound' }
  | { kind: 'ready'; lot: StockLot; containers: RecallContainer[] }
  | { kind: 'failed'; status: number | null };

function toRow(text: E50Text, container: RecallContainer): E50TraceRow {
  const isOut = container.status === 'out';
  return {
    id: container.id,
    direction: isOut
      ? { label: text.statusOut, tone: 'success' }
      : { label: text.statusFilled, tone: 'info' },
    reference: `${container.serial_number} · ${container.package_type_name}`,
    quantity: withUnit(formatNumber(container.volume_l), text.volumeUnit),
    date: container.filled_at ? formatDay(container.filled_at, e50Locale()) : '',
  };
}

export function E50Route({ workspaceId }: E50RouteProps) {
  const text = e50Text();
  const [query, setQuery] = useState('');
  const [load, setLoad] = useState<Load>({ kind: 'idle' });
  const lastQuery = useRef('');
  const requestId = useRef(0);

  const resetToIdle = useCallback(() => {
    requestId.current += 1;
    lastQuery.current = '';
    setLoad({ kind: 'idle' });
  }, []);

  const onQueryChange = useCallback(
    (value: string) => {
      setQuery(value);
      if (!value.trim()) {
        resetToIdle();
      }
    },
    [resetToIdle],
  );

  const search = useCallback(
    (value: string) => {
      const code = value.trim();
      if (!code) {
        resetToIdle();
        return;
      }
      lastQuery.current = code;
      requestId.current += 1;
      const current = requestId.current;
      setLoad({ kind: 'loading' });
      findStockLots(workspaceId, code)
        .then(async (lots) => {
          if (current !== requestId.current) return null;
          const lot = lots.items.find((item) => item.lot_code === code);
          if (!lot) return { kind: 'notFound' } as const;
          const trace = await getLotTrace(workspaceId, lot.id);
          return { kind: 'ready', lot, containers: trace.containers.items } as const;
        })
        .then((next) => {
          if (next && current === requestId.current) setLoad(next);
        })
        .catch((error: unknown) => {
          if (current !== requestId.current) return;
          setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
        });
    },
    [workspaceId, resetToIdle],
  );

  const rows = useMemo(
    () => (load.kind === 'ready' ? load.containers.map((c) => toRow(text, c)) : []),
    [load, text],
  );

  let state: E50ScreenState | undefined;
  if (load.kind === 'idle') state = { kind: 'empty', title: text.promptTitle };
  else if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'notFound') state = { kind: 'empty', title: text.notFoundTitle };
  else if (load.kind === 'failed') {
    state =
      load.status === 403
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: <Button onPress={() => search(lastQuery.current)}>{text.retry}</Button>,
          };
  }

  return (
    <E50Screen
      title={text.title}
      description={text.description}
      state={state}
      lotSearchLabel={text.search}
      clearLabel={text.clear}
      lotQuery={query}
      onLotQueryChange={onQueryChange}
      onLotSearch={search}
      lotSummary={
        load.kind === 'ready'
          ? {
              label: text.summaryLabel,
              value: load.lot.lot_code,
              description: load.lot.ingredient_name,
            }
          : undefined
      }
      tableLabel={text.table}
      directionHeader={text.direction}
      referenceHeader={text.reference}
      quantityHeader={text.quantity}
      dateHeader={text.date}
      rows={rows}
      emptyTitle={text.emptyTitle}
    />
  );
}
