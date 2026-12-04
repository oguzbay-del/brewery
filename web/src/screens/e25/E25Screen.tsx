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
}

export type E25State = 'ready' | 'loading' | 'error' | 'permission';

export interface E25ScreenProps {
  text: E25Text;
  state?: E25State;
  rows?: YeastCultureRow[];
  canHarvest?: boolean;
  onHarvest?: (cultureId: string, note: string) => void;
  onRetry?: () => void;
}

export function E25Screen({
  text,
  state = 'ready',
  rows = [],
  canHarvest = true,
  onHarvest,
  onRetry,
}: E25ScreenProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');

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

  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const atLimit = selected !== null && selected.generation >= selected.maxGeneration;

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
        rows={rows}
        emptyState={
          <StateView kind="empty" title={text.emptyTitle} description={text.emptyDescription} />
        }
      />
      {selected && (
        <form
          className="e25-harvest"
          onSubmit={(event) => {
            event.preventDefault();
            if (atLimit || !canHarvest) return;
            onHarvest?.(selected.id, note.trim());
            setNote('');
            setSelectedId(null);
          }}
        >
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
          <Button type="submit" isDisabled={atLimit || !canHarvest}>
            {`${text.harvestAction}: ${selected.name}`}
          </Button>
        </form>
      )}
    </div>
  );
}
