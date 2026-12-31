import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DeletedNotice, RecordDelete } from '../components/record/RecordDelete';
import { useText } from '../i18n/useText';
import { navGateAllows } from '../shell/navigation';
import { useNavigationProfile } from '../shell/NavigationProfile';
import {
  batchDeviationsHash,
  brewSheetHash,
  fermentationHash,
  paperTransferHash,
  qualityHash,
} from '../shell/screenLinks';
import {
  deleteBatch,
  getBatch,
  getBatchSummary,
  listBatches,
  type Batch,
  type BatchSummaryData,
} from './api';
import ActualAmounts from './ActualAmounts';
import BatchStageAction from './BatchStageAction';
import BatchSummary from './BatchSummary';
import TankPlacement from './TankPlacement';
import BrewDayHost from './BrewDayHost';
import { batchSortText, batchText, stageActionText } from './text';
import './batches.css';
import { ExportAction } from '../exports/ExportAction';
import {
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  TextLink,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';
import { Callout } from '../kit/Callout/Callout';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import { StateView } from '../kit/StateView/StateView';

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: Batch[]; nextCursor: string | null };

type SortOrder = 'id' | '-id';

export interface BatchListScreenProps {
  workspaceId: string;
  workspaceCanRecord?: boolean;
  /** Permission `stock.move`: shows the stock deduction. */
  workspaceCanMoveStock?: boolean;
  /** Permission `batch.plan`: shows the batch deletion. */
  workspaceCanDelete?: boolean;
}

export default function BatchListScreen({
  workspaceId,
  workspaceCanRecord = false,
  workspaceCanMoveStock = false,
  workspaceCanDelete = false,
}: BatchListScreenProps) {
  return (
    <BatchListForWorkspace
      key={workspaceId}
      workspaceId={workspaceId}
      workspaceCanRecord={workspaceCanRecord}
      workspaceCanMoveStock={workspaceCanMoveStock}
      workspaceCanDelete={workspaceCanDelete}
    />
  );
}

function BatchSummaryRequest({
  workspaceId,
  batchId,
  revision,
  stage,
  canRecord,
  strings,
  onClose,
  onOpenBrewDay,
  onVersionChanged,
}: {
  workspaceId: string;
  batchId: string;
  /** The batch version of the list. A new value reads the summary again. */
  revision?: number;
  stage: Batch['stage'];
  canRecord: boolean;
  strings: ReturnType<typeof batchText>;
  onClose: () => void;
  onOpenBrewDay: () => void;
  onVersionChanged: (version: number) => void;
}) {
  const [state, setState] = useState<
    { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; summary: BatchSummaryData }
  >({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const fermentationTitle = useText('ui.fermentation.title');
  const qualityTitle = useText('ui.batch_links.quality');
  const paperTitle = useText('ui.batch_links.paper');
  const deviationsTitle = useText('ui.batch_links.deviations');
  const sheetTitle = useText('ui.brew_sheet.open');
  // Quality and release (E21) is a Business mode screen in the concept.
  const showQuality = navGateAllows({ mode: 'business' }, useNavigationProfile());

  useEffect(() => {
    const controller = new AbortController();
    getBatchSummary(workspaceId, batchId, controller.signal).then(
      (summary) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', summary });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, reload, revision]);

  // A layout effect moves focus before the browser paints the new summary, so focus
  // never stays on the page body between the render and a later passive effect.
  useLayoutEffect(() => {
    summaryRef.current
      ?.querySelector<HTMLButtonElement>('.batches__summary-header button')
      ?.focus();
  }, [workspaceId, batchId, state.kind]);

  if (state.kind === 'ready') {
    return (
      <div ref={summaryRef} className="batches__summary-flow">
        <BatchSummary
          summary={state.summary}
          strings={strings}
          onClose={onClose}
          workspaceId={workspaceId}
          batchId={batchId}
          onVersionChanged={onVersionChanged}
          canRecord={canRecord}
        />
        <TankPlacement
          workspaceId={workspaceId}
          batchId={batchId}
          stage={stage}
          canRecord={canRecord}
        />
        <ExportAction workspaceId={workspaceId} scope="batch" scopeId={batchId} />
        <Button
          variant="secondary"
          className="batches__open-brew-day"
          type="button"
          onClick={onOpenBrewDay}
        >
          {strings.openBrewDay}
        </Button>
        <TextLink href={fermentationHash(batchId)}>{fermentationTitle}</TextLink>
        {showQuality && <TextLink href={qualityHash(batchId)}>{qualityTitle}</TextLink>}
        <TextLink href={paperTransferHash(batchId)}>{paperTitle}</TextLink>
        <TextLink href={brewSheetHash(batchId)}>{sheetTitle}</TextLink>
        <TextLink href={batchDeviationsHash(batchId)}>{deviationsTitle}</TextLink>
      </div>
    );
  }

  return (
    <div ref={summaryRef} className="batches__summary-flow">
      <aside className="batches__summary" aria-label={strings.summary}>
        <div className="batches__summary-header">
          <Heading level={2}>{strings.summary}</Heading>
          <Button variant="secondary" type="button" onClick={onClose}>
            {strings.close}
          </Button>
        </div>
        {state.kind === 'loading' ? (
          <p role="status">{strings.loading}</p>
        ) : (
          <div role="alert">
            <p>{strings.error}</p>
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setState({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {strings.retry}
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}

function BatchListForWorkspace({
  workspaceId,
  workspaceCanRecord = false,
  workspaceCanMoveStock = false,
  workspaceCanDelete = false,
}: BatchListScreenProps) {
  // A saved tasting note raises the batch version. The list keeps the old record, so the open
  // summary does not load again; the stage action uses this newer version.
  const [noteVersion, setNoteVersion] = useState<{ batchId: string; version: number } | null>(null);
  const strings = batchText();
  const sortText = batchSortText();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [stage, setStage] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>('-id');
  const [selected, setSelected] = useState<Batch | null>(null);
  const [selectedView, setSelectedView] = useState<'summary' | 'brew-day'>('summary');
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const [deletedName, setDeletedName] = useState<string | null>(null);
  const deleteBody = useText('ui.record.body_batch');

  useEffect(() => {
    const controller = new AbortController();
    listBatches(
      workspaceId,
      {
        stage: stage || undefined,
        q: query || undefined,
        // The server default is `-id` (newest first).
        ...(sort === 'id' ? { sort } : {}),
        ...(cursor ? { cursor } : {}),
      },
      controller.signal,
    ).then(
      (result) => {
        if (controller.signal.aborted) return;
        setState((previous) => {
          const items = cursor && previous.kind === 'ready' ? previous.items : [];
          const unique = new Map(items.map((item) => [item.id, item]));
          for (const item of result.items) unique.set(item.id, item);
          return {
            kind: 'ready',
            items: [...unique.values()],
            nextCursor: result.next_cursor === cursor ? null : result.next_cursor,
          };
        });
        setMore('idle');
      },
      () => {
        if (controller.signal.aborted) return;
        if (cursor) setMore('error');
        else setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload, stage, query, sort, cursor]);

  function resetPages() {
    setCursor(null);
    setMore('idle');
    setState({ kind: 'loading' });
    setSelected(null);
    setSelectedView('summary');
  }

  function loadMore(nextCursor: string) {
    setMore('loading');
    setCursor(nextCursor);
    setReload((value) => value + 1);
  }

  function replaceBatch(updated: Batch) {
    setSelected((current) => (current?.id === updated.id ? updated : current));
    setState((previous) =>
      previous.kind === 'ready'
        ? {
            ...previous,
            items: previous.items.map((item) => (item.id === updated.id ? updated : item)),
          }
        : previous,
    );
  }

  function removeBatch(batch: Batch) {
    setSelected(null);
    setDeletedName(batch.name);
    setState((previous) =>
      previous.kind === 'ready'
        ? { ...previous, items: previous.items.filter((item) => item.id !== batch.id) }
        : previous,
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

  const stageBatch =
    selected && noteVersion?.batchId === selected.id && noteVersion.version > selected.version
      ? { ...selected, version: noteVersion.version }
      : selected;

  if (selected && selectedView === 'brew-day') {
    return (
      <BrewDayHost
        workspaceId={workspaceId}
        batchId={selected.id}
        batchName={selected.name}
        batchStage={selected.stage}
        onBatchChanged={replaceBatch}
        workspaceCanRecord={workspaceCanRecord}
        onBack={() => {
          setSelectedView('summary');
        }}
      />
    );
  }

  return (
    <section className="batches" data-testid="batch-list-screen" data-state={state.kind}>
      <PageHeader title={strings.title} />
      <div className="batches__header" role="search">
        <div className="batches__filter">
          <Label htmlFor="batch-search">{strings.search}</Label>
          <Input
            id="batch-search"
            value={query}
            onChange={(event) => {
              resetPages();
              setQuery(event.target.value);
            }}
          />
        </div>
        <div className="batches__filter">
          <Label htmlFor="batch-stage">{strings.stage}</Label>
          <SelectBox
            id="batch-stage"
            value={stage}
            onChange={(event) => {
              resetPages();
              setStage(event.target.value);
            }}
          >
            <Option value="">{strings.allStages}</Option>
            {Object.keys(stageLabel).map((value) => (
              <Option key={value} value={value}>
                {stageLabel[value]}
              </Option>
            ))}
          </SelectBox>
        </div>
        <div className="batches__filter">
          <Label htmlFor="batch-sort">{sortText.label}</Label>
          <SelectBox
            id="batch-sort"
            value={sort}
            onChange={(event) => {
              resetPages();
              setSort(event.target.value === 'id' ? 'id' : '-id');
            }}
          >
            <Option value="-id">{sortText.newest}</Option>
            <Option value="id">{sortText.oldest}</Option>
          </SelectBox>
        </div>
      </div>
      {deletedName !== null && <DeletedNotice name={deletedName} />}
      {state.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
      {state.kind === 'error' && (
        <Callout
          tone="error"
          role="alert"
          title={strings.error}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setState({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {strings.retry}
            </Button>
          }
        />
      )}
      {state.kind === 'ready' &&
        (state.items.length === 0 ? (
          <StateView kind="empty" title={strings.empty} />
        ) : (
          <List className="batches__list">
            {state.items.map((batch) => (
              <ListItem key={batch.id}>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    setSelected(batch);
                    setDeletedName(null);
                    setSelectedView('summary');
                  }}
                >
                  <strong>{batch.name}</strong>
                  <span className="batches__code">{batch.code}</span>
                  <span className="batches__stage">
                    {stageLabel[batch.stage] ?? batch.stage}
                    {batch.on_hold ? ` · ${stageActionText().onHold}` : ''}
                  </span>
                </Button>
              </ListItem>
            ))}
          </List>
        ))}
      {state.kind === 'ready' && state.nextCursor && (
        <div>
          {more === 'loading' && <p role="status">{strings.loading}</p>}
          {more === 'error' && <p role="alert">{strings.error}</p>}
          <Button
            variant="secondary"
            type="button"
            isDisabled={more === 'loading'}
            onClick={() => {
              if (state.nextCursor) loadMore(state.nextCursor);
            }}
          >
            {more === 'error' ? strings.retry : strings.loadMore}
          </Button>
        </div>
      )}
      {selected && (
        <BatchSummaryRequest
          key={selected.id}
          workspaceId={workspaceId}
          batchId={selected.id}
          revision={selected.version}
          stage={selected.stage}
          canRecord={workspaceCanRecord}
          strings={strings}
          onClose={() => setSelected(null)}
          onOpenBrewDay={() => setSelectedView('brew-day')}
          onVersionChanged={(version) => setNoteVersion({ batchId: selected.id, version })}
        />
      )}
      {selected && (
        <BatchStageAction
          key={`stage-${selected.id}`}
          workspaceId={workspaceId}
          batch={stageBatch ?? selected}
          stageName={stageLabel[selected.stage] ?? selected.stage}
          canRecord={workspaceCanRecord}
          onChanged={replaceBatch}
        />
      )}
      {selected && (
        <ActualAmounts
          key={`actuals-${selected.id}-${selected.stage}`}
          workspaceId={workspaceId}
          batchId={selected.id}
          canRecord={workspaceCanRecord}
          canMoveStock={workspaceCanMoveStock}
        />
      )}
      {selected && workspaceCanDelete && (
        <RecordDelete
          key={`delete-${selected.id}`}
          moduleId="core"
          name={selected.name}
          body={deleteBody}
          remove={() => deleteBatch(workspaceId, selected.id, (stageBatch ?? selected).version)}
          onDeleted={() => removeBatch(selected)}
          onStale={() => {
            // If this read fails, the message stays and the next try gets the same answer.
            getBatch(workspaceId, selected.id).then(replaceBatch, () => undefined);
          }}
        />
      )}
    </section>
  );
}
