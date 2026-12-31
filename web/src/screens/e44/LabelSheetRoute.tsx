import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { printTargetLabels, type PaperSize } from '../../containers/api';
import { useLocale } from '../../i18n/locale';
import { listLots } from '../../inventory/api';
import {
  Button,
  Callout,
  DataTable,
  SearchField,
  SegmentedControl,
  StateView,
  type Selection,
} from '../../kit';
import { Heading } from '../../kit/Elements/Elements';
import { listVessels } from '../e39/api';
import { defaultPaper, downloadBlob } from './E44Route';
import { labelSheetText } from './labelSheetText';
import './LabelSheetRoute.css';

/** The limit of one `label_print` request (`LABEL_MAX_TARGETS`). */
export const MAX_LABELS = 100;

type Kind = 'vessel' | 'lot';
interface Row {
  id: string;
  code: string;
  name: string;
}
interface Page {
  rows: Row[];
  cursor: string | null;
}

export interface LabelSheetRouteProps {
  workspaceId: string;
  /** Module access and the permission `container.manage`. */
  canPrint: boolean;
  /** The Stock module is on. Without it only tanks are offered. */
  canReadLots: boolean;
  /** The page size of the label sheet. The default follows the browser region. */
  paper?: PaperSize;
  /** Saves the label PDF. Tests replace it. */
  onDownload?: (blob: Blob, name: string) => void;
}

type Load =
  | { kind: 'loading' | 'error' | 'denied' }
  | ({ kind: 'ready'; more: 'idle' | 'busy' | 'error' } & Page);
type Print = 'idle' | 'printing' | 'done' | 'failed' | 'denied';

async function readPage(
  workspaceId: string,
  kind: Kind,
  query: string,
  cursor: string | undefined,
  signal: AbortSignal,
): Promise<Page> {
  if (kind === 'vessel') {
    const page = await listVessels(workspaceId, signal, cursor);
    return {
      rows: page.items.map((item) => ({
        id: item.id,
        code: item.code ?? item.name ?? item.id,
        name: item.name ?? '',
      })),
      cursor: page.next_cursor ?? null,
    };
  }
  const page = await listLots(workspaceId, { q: query, cursor }, signal);
  return {
    rows: page.items.map((item) => ({
      id: item.id,
      code: item.lot_code,
      name: item.ingredient_name,
    })),
    cursor: page.next_cursor ?? null,
  };
}

function isDenied(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

/** E44 / E24: QR labels for tanks and stock lots (`label_print`). Kegs have their own list. */
export function LabelSheetRoute({
  workspaceId,
  canPrint,
  canReadLots,
  paper = defaultPaper(globalThis.navigator?.language),
  onDownload = downloadBlob,
}: LabelSheetRouteProps) {
  const text = labelSheetText(useLocale());
  const titleId = useId();
  const [kind, setKind] = useState<Kind>('vessel');
  const [query, setQuery] = useState('');
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Selection>(new Set());
  const [print, setPrint] = useState<Print>('idle');
  const moreRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    readPage(workspaceId, kind, query, undefined, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', more: 'idle', ...page });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: isDenied(error) ? 'denied' : 'error' });
      },
    );
    return () => {
      controller.abort();
      moreRequest.current?.abort();
    };
  }, [workspaceId, kind, query, attempt]);

  function restart(): void {
    setLoad({ kind: 'loading' });
    setSelected(new Set());
    setPrint('idle');
    // Also for the same query: the effect must run again after `loading`.
    setAttempt((value) => value + 1);
  }

  function loadMore(): void {
    if (load.kind !== 'ready' || !load.cursor) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    // "All" means the rows on the page at the time of the choice.
    setSelected(new Set(targetIds));
    setLoad({ ...load, more: 'busy' });
    readPage(workspaceId, kind, query, load.cursor, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setLoad({
          kind: 'ready',
          more: 'idle',
          rows: [...load.rows, ...page.rows],
          cursor: page.cursor,
        });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ ...load, more: 'error' });
      },
    );
  }

  const rows = load.kind === 'ready' ? load.rows : [];
  const targetIds = rows
    .filter((row) => selected === 'all' || selected.has(row.id))
    .map((row) => row.id);

  // Printing issues new codes on the server, so it runs only when the user presses the button.
  function onPrint(): void {
    if (print === 'printing') return;
    setPrint('printing');
    printTargetLabels(
      workspaceId,
      targetIds.map((id) => ({ kind, id })),
      paper,
    ).then(
      (blob) => {
        onDownload(blob, kind === 'vessel' ? 'labels-tanks.pdf' : 'labels-lots.pdf');
        setPrint('done');
      },
      (error: unknown) => setPrint(isDenied(error) ? 'denied' : 'failed'),
    );
  }

  return (
    <section className="label-sheet" aria-labelledby={titleId}>
      <Heading level={1} id={titleId}>
        {text.title}
      </Heading>
      <p>{text.description}</p>
      {canReadLots && (
        <SegmentedControl
          label={text.kind}
          value={kind}
          options={[
            { value: 'vessel', label: text.vessels },
            { value: 'lot', label: text.lots },
          ]}
          isDisabled={print === 'printing'}
          onChange={(value) => {
            setKind(value as Kind);
            setQuery('');
            restart();
          }}
        />
      )}
      {kind === 'lot' && (
        <SearchField
          label={text.lotSearch}
          clearLabel={text.clearSearch}
          isDisabled={print === 'printing'}
          onSubmit={(value) => {
            setQuery(value.trim());
            restart();
          }}
          onClear={() => {
            setQuery('');
            restart();
          }}
        />
      )}
      {load.kind === 'loading' && <StateView kind="loading" title={text.loading} />}
      {load.kind === 'denied' && <StateView kind="error" title={text.denied} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={text.error}
          action={
            <Button variant="secondary" onPress={restart}>
              {text.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'ready' && rows.length === 0 && (
        <StateView kind="empty" title={kind === 'vessel' ? text.noVessels : text.noLots} />
      )}
      {rows.length > 0 && (
        <DataTable
          aria-label={kind === 'vessel' ? text.vessels : text.lots}
          columns={[
            { id: 'code', header: text.code, render: (row) => row.code, isRowHeader: true },
            {
              id: 'name',
              header: kind === 'vessel' ? text.name : text.ingredient,
              render: (row) => row.name,
            },
          ]}
          rows={rows}
          selectionMode="multiple"
          selectAllLabel={text.selectAll}
          selectRowLabel={(row) => text.selectRow.replace('{code}', row.code)}
          selectedKeys={selected}
          onSelectionChange={(keys) => {
            // The codes of the running request belong to the current choice.
            if (print === 'printing') return;
            setSelected(keys);
            setPrint('idle');
          }}
        />
      )}
      {load.kind === 'ready' && load.more === 'error' && <p role="alert">{text.error}</p>}
      {load.kind === 'ready' && load.cursor && (
        <Button
          variant="secondary"
          isDisabled={load.more === 'busy' || print === 'printing'}
          onPress={loadMore}
        >
          {text.more}
        </Button>
      )}
      {!canPrint && <Callout tone="warning" title={text.noPermission} />}
      {canPrint && rows.length > 0 && (
        <>
          <p role="status">
            {text.selected
              .replace('{count}', String(targetIds.length))
              .replace('{max}', String(MAX_LABELS))}
          </p>
          <p>{text.notice}</p>
          <Button
            isDisabled={
              targetIds.length === 0 || targetIds.length > MAX_LABELS || print === 'printing'
            }
            onPress={onPrint}
          >
            {print === 'printing' ? text.printing : text.print}
          </Button>
        </>
      )}
      {print === 'done' && <Callout tone="success" title={text.printDone} />}
      {print === 'failed' && <Callout tone="error" title={text.printError} />}
      {print === 'denied' && <Callout tone="error" title={text.noPermission} />}
    </section>
  );
}
