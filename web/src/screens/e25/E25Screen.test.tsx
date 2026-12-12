import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E25Screen } from './E25Screen';
import type { E25Text, YeastCultureRow } from './E25Screen';

const text: E25Text = {
  title: 'T-title',
  description: 'T-desc',
  tableLabel: 'T-table',
  columnName: 'Name',
  columnStrain: 'Strain',
  columnGeneration: 'Generation',
  columnHarvestedAt: 'Harvested',
  columnViability: 'Viability',
  columnStatus: 'Status',
  harvestAction: 'Harvest',
  harvestNoteLabel: 'Note',
  harvestNoteDescription: 'Note help',
  retryAction: 'Retry',
  loadingTitle: 'Loading',
  emptyTitle: 'Empty',
  emptyDescription: 'Empty desc',
  errorTitle: 'Error',
  errorDescription: 'Error desc',
  permissionTitle: 'Denied',
  permissionDescription: 'Denied desc',
  generationLimitTitle: 'Limit',
  generationLimitDescription: 'Limit desc',
};

const rows: YeastCultureRow[] = [
  {
    id: 'a',
    name: 'Ale A',
    strain: 'US-05',
    generation: 2,
    maxGeneration: 6,
    harvestedAt: '2026-11-01',
    viabilityLabel: '94%',
    statusLabel: 'Ready',
    statusTone: 'success',
  },
  {
    id: 'b',
    name: 'Lager B',
    strain: 'W-34',
    generation: 6,
    maxGeneration: 6,
    harvestedAt: '2026-10-01',
    viabilityLabel: '70%',
    statusLabel: 'Retire',
    statusTone: 'warning',
  },
];

const createdRow: YeastCultureRow = {
  id: 'c',
  name: 'Ale C',
  strain: 'US-05',
  generation: 3,
  maxGeneration: 6,
  harvestedAt: '2026-11-05',
  viabilityLabel: '90%',
  statusLabel: 'Ready',
  statusTone: 'success',
};

afterEach(cleanup);

describe('E25Screen', () => {
  it('renders rows', () => {
    render(<E25Screen text={text} rows={rows} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByText('Ale A')).toBeTruthy();
    expect(screen.getByText('2 / 6')).toBeTruthy();
  });

  it('shows loading, empty, error and permission states', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<E25Screen text={text} state="loading" />);
    expect(screen.getByText('Loading')).toBeTruthy();
    rerender(<E25Screen text={text} rows={[]} />);
    expect(screen.getByText('Empty')).toBeTruthy();
    rerender(<E25Screen text={text} state="error" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
    rerender(<E25Screen text={text} state="permission" />);
    expect(screen.getByText('Denied')).toBeTruthy();
  });

  it('submits a harvest with a note', () => {
    const onHarvest = vi.fn();
    render(<E25Screen text={text} rows={rows} onHarvest={onHarvest} />);
    fireEvent.click(screen.getByRole('button', { name: 'Harvest: Ale A' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: ' ok ' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Harvest: Ale A' }).at(-1)!);
    expect(onHarvest).toHaveBeenCalledWith('a', 'ok');
  });

  it('blocks harvest at the generation limit', () => {
    const onHarvest = vi.fn();
    render(<E25Screen text={text} rows={rows} onHarvest={onHarvest} />);
    fireEvent.click(screen.getByRole('button', { name: 'Harvest: Lager B' }));
    expect(screen.getByText('Limit')).toBeTruthy();
    const submit = screen.getAllByRole('button', { name: 'Harvest: Lager B' }).at(-1)!;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(onHarvest).not.toHaveBeenCalled();
  });

  it('disables harvest without permission to write', () => {
    render(<E25Screen text={text} rows={rows} canHarvest={false} />);
    const button = screen.getByRole('button', { name: 'Harvest: Ale A' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('creates a harvest and shows the new row in the list', async () => {
    const createHarvest = vi.fn(async () => createdRow);
    render(<E25Screen text={text} rows={rows} createHarvest={createHarvest} />);

    fireEvent.click(screen.getByRole('button', { name: 'Harvest: Ale A' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: ' ok ' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Harvest: Ale A' }).at(-1)!);

    expect(await screen.findByText('Ale C')).toBeTruthy();
    expect(createHarvest).toHaveBeenCalledWith({ cultureId: 'a', note: 'ok' });
    expect(screen.queryByLabelText('Note')).toBeNull();
  });

  it('shows an error and keeps the form when the create fails', async () => {
    const createHarvest = vi.fn(() => Promise.reject(new Error('HTTP 422 (validation_failed)')));
    render(
      <E25Screen
        text={{ ...text, harvestErrorTitle: 'E-title', harvestErrorDescription: 'E-desc' }}
        rows={rows}
        createHarvest={createHarvest}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Harvest: Ale A' }));
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'ok' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Harvest: Ale A' }).at(-1)!);

    expect(await screen.findByText('E-title')).toBeTruthy();
    expect(screen.getByText('E-desc')).toBeTruthy();
    expect(screen.getByLabelText('Note')).toBeTruthy();
    expect(screen.queryByText('Ale C')).toBeNull();
  });

  it('does not create a harvest at the generation limit', () => {
    const createHarvest = vi.fn(async () => createdRow);
    render(<E25Screen text={text} rows={rows} createHarvest={createHarvest} />);
    fireEvent.click(screen.getByRole('button', { name: 'Harvest: Lager B' }));
    const submit = screen.getAllByRole('button', { name: 'Harvest: Lager B' }).at(-1)!;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(submit);
    expect(createHarvest).not.toHaveBeenCalled();
  });
});
