import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E50Screen, type E50ScreenProps } from './E50Screen';

afterEach(cleanup);

function props(overrides: Partial<E50ScreenProps> = {}): E50ScreenProps {
  return {
    title: 'Lot trace',
    lotSearchLabel: 'Lot',
    clearLabel: 'Clear',
    lotQuery: 'L-1',
    onLotQueryChange: vi.fn(),
    onLotSearch: vi.fn(),
    lotSummary: { label: 'Lot', value: 'L-1' },
    tableLabel: 'Trace',
    directionHeader: 'Direction',
    referenceHeader: 'Reference',
    quantityHeader: 'Qty',
    dateHeader: 'Date',
    emptyTitle: 'No trace',
    rows: [
      {
        id: '1',
        direction: { label: 'Source', tone: 'info' },
        reference: 'Hop lot H-9',
        quantity: '5 kg',
        date: '2026-12-01',
      },
    ],
    ...overrides,
  };
}

describe('E50Screen', () => {
  it('shows trace rows and the lot summary', () => {
    render(<E50Screen {...props()} />);
    expect(screen.getByText('Hop lot H-9')).toBeInTheDocument();
    expect(screen.getByText('Source')).toBeInTheDocument();
    expect(screen.getByText('L-1', { selector: '.kit-summary-value' })).toBeInTheDocument();
  });

  it('searches on submit', () => {
    const p = props();
    render(<E50Screen {...p} />);
    const input = screen.getByRole('searchbox', { name: 'Lot' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(p.onLotSearch).toHaveBeenCalledWith('L-1');
  });

  it('shows the empty table state when there are no rows', () => {
    render(<E50Screen {...props({ rows: [], lotSummary: undefined })} />);
    expect(screen.getByText('No trace')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E50Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('grid')).toBeNull();
  });
});
