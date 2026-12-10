import { useState } from 'react';
import { Button, Callout, DataTable, StateView, StatusBadge, TextField } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import { PageHeader } from '../../kit/PageHeader/PageHeader';
import './E25Screen.css';

export interface YeastCultureRow {
  id: string;
  name: string;
  strain: string;
  generation: number;
  maxGeneration: number;
  harvestedAt: string;
  viabilityLabel: string;
  statusLabel: string;
  statusTone: StatusTone;
}

export interface E25Text {
  title: string;
  description: string;
  tableLabel: string;
  columnName: string;
  columnStrain: string;
  columnGeneration: string;
  columnHarvestedAt: string;
  columnViability: string;
  columnStatus: string;
  harvestAction: string;
  harvestNoteLabel: string;
  harvestNoteDescription: string;
  retryAction: string;
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  permissionTitle: string;
  permissionDescription: string;
  generationLimitTitle: string;
  generationLimitDescription: string;
  harvestErrorTitle?: string;
  harvestErrorDescription?: string;
}

export type E25State = 'ready' | 'loading' | 'error' | 'permission';

/**
 * One harvest from the screen.
 * The screen does not calculate a generation and does not calculate a viability.
 */
export interface E25HarvestInput {
  cultureId: string;
  note: string;
}

export interface E25ScreenProps {
  text: E25Text;
  state?: E25State;
  rows?: YeastCultureRow[];
  canHarvest?: boolean;
  onHarvest?: (cultureId: string, note: string) => void;
  /**
   * Records one harvest.
   * The caller sends the request with `createYeastHarvest` and returns the new row.
   * The screen shows the new row in the list.
   */
  createHarvest?: (input: E25HarvestInput) => Promise<YeastCultureRow>;
  onRetry?: () => void;
}

export function E25Screen({
  text,
  state = 'ready',
  rows = [],
  canHarvest = true,
  onHarvest,
  createHarvest,
  onRetry,
}: E25ScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [createdRows, setCreatedRows] = useState<YeastCultureRow[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitFailed, setSubmitFailed] = useState(false);

  const header = <PageHeader title={text.title} description={text.description} />;

  if (state === 'loading') {
    return (
      <div className="e25-screen">
        {header}
        <StateView kind="loading" title={text.loadingTitle} />
      </div>
    );
  }
  if (state === 'error') {
    return (
      <div className="e25-screen">
        {header}
        <StateView
          kind="error"
          title={text.errorTitle}
          description={text.errorDescription}
          action={
            onRetry ? (
              <Button variant="secondary" onPress={onRetry}>
                {text.retryAction}
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }
  if (state === 'permission') {
    return (
      <div className="e25-screen">
        {header}
        <Callout tone="warning" title={text.permissionTitle}>
          {text.permissionDescription}
        </Callout>
      </div>
    );
  }

  const knownIds = new Set(rows.map((row) => row.id));
  const visibleRows = [...createdRows.filter((row) => !knownIds.has(row.id)), ...rows];
  const selected = visibleRows.find((row) => row.id === selectedId) ?? null;
  const atLimit = selected !== null && selected.generation >= selected.maxGeneration;

  const submitHarvest = async () => {
    if (selected === null || atLimit || !canHarvest || isSubmitting) {
      return;
    }
    const trimmedNote = note.trim();
    setSubmitFailed(false);

    if (createHarvest === undefined) {
      onHarvest?.(selected.id, trimmedNote);
      setNote('');
      setSelectedId(null);
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createHarvest({ cultureId: selected.id, note: trimmedNote });
      setCreatedRows((previous) => [created, ...previous]);
      onHarvest?.(selected.id, trimmedNote);
      setNote('');
      setSelectedId(null);
    } catch {
      setSubmitFailed(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: DataTableColumn<YeastCultureRow>[] = [
    { id: 'name', header: text.columnName, isRowHeader: true, render: (row) => row.name },
    { id: 'strain', header: text.columnStrain, render: (row) => row.strain },
    {
      id: 'generation',
      header: text.columnGeneration,
      numeric: true,
      render: (row) => `${row.generation} / ${row.maxGeneration}`,
    },
    { id: 'harvestedAt', header: text.columnHarvestedAt, render: (row) => row.harvestedAt },
    {
      id: 'viability',
      header: text.columnViability,
      numeric: true,
      render: (row) => row.viabilityLabel,
    },
    {
      id: 'status',
      header: text.columnStatus,
      render: (row) => <StatusBadge tone={row.statusTone} label={row.statusLabel} />,
    },
    {
      id: 'action',
      header: text.harvestAction,
      render: (row) => (
        <Button
          size="sm"
          variant="secondary"
          aria-label={`${text.harvestAction}: ${row.name}`}
          onPress={() => setSelectedId(row.id)}
          isDisabled={!canHarvest}
        >
          {text.harvestAction}
        </Button>
      ),
    },
  ];

  return (
    <div className="e25-screen">
      {header}
      <DataTable
        aria-label={text.tableLabel}
        columns={columns}
        rows={visibleRows}
        emptyState={
          <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
        }
      />
      {selected && (
        <form
          className="e25-harvest"
          onSubmit={(event) => {
            event.preventDefault();
            submitHarvest();
          }}
        >
          {submitFailed && (
            <StateView
              kind="error"
              title={text.harvestErrorTitle ?? text.errorTitle}
              description={text.harvestErrorDescription ?? text.errorDescription}
            />
          )}
          {atLimit && (
            <Callout tone="warning" title={text.generationLimitTitle}>
              {text.generationLimitDescription}
            </Callout>
          )}
          <TextField
            label={text.harvestNoteLabel}
            description={text.harvestNoteDescription}
            value={note}
            onChange={setNote}
          />
          <Button type="submit" isDisabled={atLimit || !canHarvest || isSubmitting}>
            {`${text.harvestAction}: ${selected.name}`}
          </Button>
        </form>
      )}
    </div>
  );
}
